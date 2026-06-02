import { Injectable, inject } from '@angular/core';
import {
  AIMessage,
  BaseMessage,
  HumanMessage,
  SystemMessage,
  ToolMessage,
} from '@langchain/core/messages';
import { Log } from '../../../core/log';
import { DateService } from '../../../core/date/date.service';
import {
  createTaskAgentLangChainTools,
  TASK_AGENT_MAX_TURNS,
} from './task-agent-tool-defs';
import { TaskAgentExecutorService } from './task-agent-executor.service';
import { TaskAgentSessionService } from './task-agent-session.service';
import { TaskAgentService } from './task-agent.service';
import { TaskAgentToolsService } from './task-agent-tools.service';
import {
  filterPendingActionForConfirm,
  TaskAgentConfirmSelection,
} from './task-agent-pending-filter.util';
import {
  extractToolCallsFromAssistant,
  finalizePendingToolInteraction,
  repairLlmMessageHistory,
  resolveToolCallId,
  TaskAgentToolCallRef,
} from './task-agent-llm-history.util';
import {
  isArchiveConfirmIntent,
  isDeleteConfirmIntent,
  isPendingCancelIntent,
  isPendingConfirmIntent,
} from './task-agent-intent.util';
import { TaskAgentPendingAction } from './task-agent.model';

const buildAgentSystemPrompt = (todayStr: string, dayName: string): string =>
  `You are Super Productivity's task assistant. Help users manage tasks via tools.

Rules:
1. Before delete/archive proposals, call query_tasks to find the exact scope.
2. Never invent task IDs — only use IDs returned by query_tasks.
3. Permanent removal: propose_delete_tasks with useLastQuery:true after query_tasks.
   Move to archive: propose_archive_tasks with useLastQuery:true.
   Both need user confirmation in UI — never claim deletion is done before user confirms.
4. Single task: propose_create_task. Multi-task plans (reading schedule, weekly breakdown): propose_create_tasks (max 50).
5. Analyze completion: call get_day_summary(day) first, then explain in Chinese.
6. Reply in Chinese, concise and helpful.
7. When unsure (delete vs archive, scope), ask a clarifying question instead of proposing.

Today (logical date): ${todayStr}, ${dayName}.`;

@Injectable({ providedIn: 'root' })
export class TaskAgentOrchestratorService {
  private readonly _taskAgentService = inject(TaskAgentService);
  private readonly _toolsService = inject(TaskAgentToolsService);
  private readonly _session = inject(TaskAgentSessionService);
  private readonly _executor = inject(TaskAgentExecutorService);
  private readonly _dateService = inject(DateService);

  private _llmMessages: BaseMessage[] = [];

  async sendUserMessage(input: string): Promise<void> {
    const trimmed = input.trim();
    if (!trimmed) {
      return;
    }
    if (!this._taskAgentService.isConfigured()) {
      throw new Error('请先在设置中配置 AI API Key');
    }

    this._session.isProcessing.set(true);
    let userMessageAdded = false;
    try {
      const pending = this._session.pendingAction();
      if (pending) {
        this._session.addUserMessage(trimmed);
        userMessageAdded = true;
        if (isPendingCancelIntent(trimmed)) {
          this.cancelPendingAction();
          return;
        }
        if (isPendingConfirmIntent(trimmed)) {
          await this._confirmPendingWithIntent(pending, trimmed);
          return;
        }
        if (isDeleteConfirmIntent(trimmed)) {
          await this._handleDeleteChoiceWhilePending(pending);
          return;
        }
        if (isArchiveConfirmIntent(trimmed)) {
          await this._handleArchiveChoiceWhilePending(pending);
          return;
        }
        this._session.clearPendingAction();
        this._finalizePendingToolInteraction(
          '用户改以自然语言继续对话，已跳过待确认操作。',
          'superseded',
        );
      }

      if (!this._session.pendingAction()) {
        const autoPending = await this._tryBuildPendingFromUserIntent(trimmed);
        if (autoPending) {
          if (!userMessageAdded) {
            this._session.addUserMessage(trimmed);
          }
          this._session.setPendingAction(autoPending.action);
          this._session.addAssistantMessage(autoPending.message);
          return;
        }
      }

      if (!userMessageAdded) {
        this._session.addUserMessage(trimmed);
      }
      this._llmMessages.push(new HumanMessage(trimmed));
      await this._runAgentLoop();
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      Log.err('TaskAgent orchestrator failed', { message });
      throw err;
    } finally {
      this._session.isProcessing.set(false);
    }
  }

  async confirmPendingAction(selection: TaskAgentConfirmSelection = {}): Promise<void> {
    const pending = this._session.pendingAction();
    if (!pending) {
      return;
    }

    this._session.isProcessing.set(true);
    try {
      const filtered = filterPendingActionForConfirm(pending, selection);
      const { message } = await this._executor.execute(filtered);
      this._session.clearPendingAction();
      this._session.addAssistantMessage(message);
      this._finalizePendingToolInteraction(message, 'confirmed');
    } finally {
      this._session.isProcessing.set(false);
    }
  }

  cancelPendingAction(): void {
    this._session.clearPendingAction();
    const message = '已取消该操作。';
    this._session.addAssistantMessage(message);
    this._finalizePendingToolInteraction(message, 'cancelled');
  }

  resetSession(): void {
    this._session.resetConversation();
    this._llmMessages = [];
  }

  private async _confirmPendingWithIntent(
    pending: TaskAgentPendingAction,
    trimmed: string,
  ): Promise<void> {
    if (pending.type !== 'delete_tasks' && pending.type !== 'archive_tasks') {
      await this.confirmPendingAction({});
      return;
    }

    if (pending.type === 'archive_tasks' && isDeleteConfirmIntent(trimmed)) {
      this._session.setPendingAction({ ...pending, type: 'delete_tasks' });
    } else if (pending.type === 'delete_tasks' && isArchiveConfirmIntent(trimmed)) {
      this._session.setPendingAction({ ...pending, type: 'archive_tasks' });
    }

    await this.confirmPendingAction({});
  }

  private async _handleDeleteChoiceWhilePending(
    pending: TaskAgentPendingAction,
  ): Promise<void> {
    if (pending.type === 'archive_tasks') {
      const deletePending: TaskAgentPendingAction = { ...pending, type: 'delete_tasks' };
      this._session.setPendingAction(deletePending);
      pending = deletePending;
    }
    this._session.addAssistantMessage(
      `请在下方确认卡片中勾选任务，然后点击「确认删除」。共 ${this._getPendingTaskCount(pending)} 项。`,
    );
  }

  private async _handleArchiveChoiceWhilePending(
    pending: TaskAgentPendingAction,
  ): Promise<void> {
    if (pending.type === 'delete_tasks') {
      const archivePending: TaskAgentPendingAction = {
        ...pending,
        type: 'archive_tasks',
      };
      this._session.setPendingAction(archivePending);
      pending = archivePending;
    }
    this._session.addAssistantMessage(
      `请在下方确认卡片中勾选任务，然后点击「确认归档」。共 ${this._getPendingTaskCount(pending)} 项。`,
    );
  }

  private _getPendingTaskCount(pending: TaskAgentPendingAction): number {
    if (pending.type === 'delete_tasks' || pending.type === 'archive_tasks') {
      return pending.taskIds.length;
    }
    return 0;
  }

  private async _tryBuildPendingFromUserIntent(
    trimmed: string,
  ): Promise<{ action: TaskAgentPendingAction; message: string } | null> {
    const snapshot = this._session.lastQuerySnapshot();
    if (!snapshot?.result.taskIds.length) {
      return null;
    }

    if (isDeleteConfirmIntent(trimmed)) {
      const action = await this._toolsService.buildPendingFromLastQuery(
        'delete_tasks',
        '用户选择永久删除上次查询范围内的任务',
      );
      const count =
        action.type === 'delete_tasks' || action.type === 'archive_tasks'
          ? action.taskIds.length
          : 0;
      return {
        action,
        message: `请确认是否永久删除 ${count} 个任务。`,
      };
    }

    if (isArchiveConfirmIntent(trimmed)) {
      const action = await this._toolsService.buildPendingFromLastQuery(
        'archive_tasks',
        '用户选择归档上次查询范围内的任务',
      );
      const count =
        action.type === 'delete_tasks' || action.type === 'archive_tasks'
          ? action.taskIds.length
          : 0;
      return {
        action,
        message: `请确认是否归档 ${count} 个任务。`,
      };
    }

    return null;
  }

  private async _runAgentLoop(): Promise<void> {
    this._llmMessages = repairLlmMessageHistory(this._llmMessages);

    const model = this._taskAgentService.getChatModel();
    const tools = createTaskAgentLangChainTools();
    const modelWithTools = model.bindTools(tools);

    if (this._llmMessages.length === 1) {
      const todayStr = this._dateService.todayStr();
      const today = this._dateService.getLogicalTodayDate();
      const dayNames = [
        'Sunday',
        'Monday',
        'Tuesday',
        'Wednesday',
        'Thursday',
        'Friday',
        'Saturday',
      ];
      this._llmMessages.unshift(
        new SystemMessage(buildAgentSystemPrompt(todayStr, dayNames[today.getDay()])),
      );
    }

    for (let turn = 0; turn < TASK_AGENT_MAX_TURNS; turn++) {
      const historyBeforeTurn = this._llmMessages.length;

      let response: AIMessage;
      try {
        response = await modelWithTools.invoke(this._llmMessages);
      } catch (err: unknown) {
        this._llmMessages.length = historyBeforeTurn;
        throw err;
      }

      const toolCalls = this._extractToolCalls(response);
      if (toolCalls.length === 0) {
        this._llmMessages.push(response);
        const text = this._extractTextContent(response);
        if (text) {
          this._session.addAssistantMessage(text);
        }
        return;
      }

      for (let toolIndex = 0; toolIndex < toolCalls.length; toolIndex++) {
        this._resolveToolCallId(toolCalls[toolIndex], toolIndex);
      }

      this._llmMessages.push(response);

      try {
        for (let toolIndex = 0; toolIndex < toolCalls.length; toolIndex++) {
          const toolCall = toolCalls[toolIndex];
          const args = this._parseToolArgs(toolCall.args);
          const outcome = await this._toolsService.handleToolCall(toolCall.name, args);

          if (outcome.kind === 'pending') {
            this._session.setPendingAction(outcome.action);
            const text = this._extractTextContent(response) || outcome.action.summary;

            this._llmMessages.push(
              new ToolMessage({
                content: JSON.stringify({ status: 'awaiting_user_confirmation' }),
                tool_call_id: this._resolveToolCallId(toolCall, toolIndex),
              }),
            );
            this._appendSkippedToolMessages(toolCalls, toolIndex + 1);

            if (text) {
              this._session.addAssistantMessage(text);
              this._llmMessages.push(new AIMessage(text));
            }
            return;
          }

          this._llmMessages.push(
            new ToolMessage({
              content: outcome.content,
              tool_call_id: this._resolveToolCallId(toolCall, toolIndex),
            }),
          );
        }
      } catch (err: unknown) {
        this._llmMessages.length = historyBeforeTurn;
        throw err;
      }
    }

    this._session.addAssistantMessage('操作步骤过多，请简化需求后重试。');
  }

  private _finalizePendingToolInteraction(
    assistantText: string,
    status: 'confirmed' | 'cancelled' | 'superseded',
  ): void {
    this._llmMessages = finalizePendingToolInteraction(
      this._llmMessages,
      assistantText,
      status,
    );
    this._llmMessages = repairLlmMessageHistory(this._llmMessages);
  }

  private _resolveToolCallId(toolCall: TaskAgentToolCallRef, index: number): string {
    const id = resolveToolCallId(toolCall, index);
    toolCall.id = id;
    return id;
  }

  /** 同批剩余 tool call 仍需占位回复，否则 API 会报 insufficient tool messages */
  private _appendSkippedToolMessages(
    toolCalls: TaskAgentToolCallRef[],
    fromIndex: number,
  ): void {
    for (let index = fromIndex; index < toolCalls.length; index++) {
      this._llmMessages.push(
        new ToolMessage({
          content: JSON.stringify({
            status: 'skipped',
            reason: 'awaiting_user_confirmation',
          }),
          tool_call_id: this._resolveToolCallId(toolCalls[index], index),
        }),
      );
    }
  }

  private _extractToolCalls(message: AIMessage): TaskAgentToolCallRef[] {
    return extractToolCallsFromAssistant(message);
  }

  private _extractTextContent(message: AIMessage): string {
    const content = message.content;
    if (typeof content === 'string') {
      return content.trim();
    }
    if (Array.isArray(content)) {
      return content
        .map((block) => {
          if (block && typeof block === 'object' && 'text' in block) {
            return String((block as { text: unknown }).text);
          }
          return '';
        })
        .filter(Boolean)
        .join('')
        .trim();
    }
    return '';
  }

  private _parseToolArgs(args: unknown): unknown {
    if (typeof args === 'string') {
      try {
        return JSON.parse(args);
      } catch {
        return args;
      }
    }
    return args;
  }
}
