import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import { DateService } from '../../../core/date/date.service';
import { selectUnarchivedProjects } from '../../project/store/project.selectors';
import {
  GetDaySummaryToolInput,
  ProposeArchiveTasksToolInput,
  ProposeCreateTaskToolInput,
  ProposeCreateTasksToolInput,
  ProposeDeleteTasksToolInput,
  QueryTasksToolInput,
} from './task-agent-tool-defs';
import {
  TaskAgentPendingAction,
  TaskAgentQueryInput,
  TaskAgentResult,
  TaskAgentToolRunOutcome,
} from './task-agent.model';
import { buildTaskAgentResultFromCreateInput } from './task-agent-create.util';
import { TaskAgentDaySummaryService } from './task-agent-day-summary.service';
import { TaskAgentQueryService } from './task-agent-query.service';
import { TaskAgentSessionService } from './task-agent-session.service';

type ProposeTaskListInput = {
  taskIds?: string[];
  useLastQuery?: boolean;
  reason: string;
};

@Injectable({ providedIn: 'root' })
export class TaskAgentToolsService {
  private readonly _queryService = inject(TaskAgentQueryService);
  private readonly _daySummaryService = inject(TaskAgentDaySummaryService);
  private readonly _dateService = inject(DateService);
  private readonly _store = inject(Store);
  private readonly _session = inject(TaskAgentSessionService);

  async handleToolCall(
    toolName: string,
    rawArgs: unknown,
  ): Promise<TaskAgentToolRunOutcome> {
    switch (toolName) {
      case 'query_tasks':
        return {
          kind: 'result',
          content: JSON.stringify(await this._queryTasks(rawArgs as QueryTasksToolInput)),
        };
      case 'get_day_summary':
        return {
          kind: 'result',
          content: JSON.stringify(
            await this._daySummaryService.getSummary(
              (rawArgs as GetDaySummaryToolInput).day,
            ),
          ),
        };
      case 'list_projects':
        return { kind: 'result', content: JSON.stringify(await this._listProjects()) };
      case 'get_today_context':
        return { kind: 'result', content: JSON.stringify(this._getTodayContext()) };
      case 'propose_delete_tasks':
        return {
          kind: 'pending',
          action: await this._proposeDeleteOrArchive(
            rawArgs as ProposeDeleteTasksToolInput,
            'delete_tasks',
          ),
        };
      case 'propose_archive_tasks':
        return {
          kind: 'pending',
          action: await this._proposeDeleteOrArchive(
            rawArgs as ProposeArchiveTasksToolInput,
            'archive_tasks',
          ),
        };
      case 'propose_create_task':
        return {
          kind: 'pending',
          action: this._proposeCreateTask(rawArgs as ProposeCreateTaskToolInput),
        };
      case 'propose_create_tasks':
        return {
          kind: 'pending',
          action: this._proposeCreateTasks(rawArgs as ProposeCreateTasksToolInput),
        };
      default:
        return {
          kind: 'result',
          content: JSON.stringify({ error: `Unknown tool: ${toolName}` }),
        };
    }
  }

  /** 用户文字确认但 LLM 未调用 propose 时，基于上次 query 生成本地 pending */
  async buildPendingFromLastQuery(
    type: 'delete_tasks' | 'archive_tasks',
    reason: string,
  ): Promise<TaskAgentPendingAction> {
    return this._proposeDeleteOrArchive(
      {
        useLastQuery: true,
        reason,
      },
      type,
    );
  }

  private async _queryTasks(input: QueryTasksToolInput): Promise<unknown> {
    const queryInput: TaskAgentQueryInput = {
      filter: input.filter,
      projectName: input.projectName ?? null,
      titleContains: input.titleContains ?? null,
      limit: input.limit,
    };
    const result = await this._queryService.query(queryInput);
    this._session.setLastQuerySnapshot({
      filter: queryInput.filter,
      result,
      queriedAt: Date.now(),
    });
    return result;
  }

  private async _listProjects(): Promise<{ projects: { id: string; title: string }[] }> {
    const projects = await firstValueFrom(this._store.select(selectUnarchivedProjects));
    return {
      projects: projects.map((p) => ({ id: p.id, title: p.title })),
    };
  }

  private _getTodayContext(): { todayStr: string; dayName: string } {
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
    return {
      todayStr: this._dateService.todayStr(),
      dayName: dayNames[today.getDay()],
    };
  }

  private _resolveProposeTaskIds(input: ProposeTaskListInput): string[] {
    if (input.useLastQuery) {
      const snapshot = this._session.lastQuerySnapshot();
      if (!snapshot?.result.taskIds.length) {
        throw new Error('请先调用 query_tasks 查询任务范围');
      }
      return [...snapshot.result.taskIds];
    }

    const uniqueIds = [...new Set(input.taskIds ?? [])];
    if (uniqueIds.length === 0) {
      throw new Error('未指定要操作的任务');
    }

    const snapshot = this._session.lastQuerySnapshot();
    if (!snapshot?.result.taskIds.length) {
      return uniqueIds;
    }

    const lastIdSet = new Set(snapshot.result.taskIds);
    const allFromLastQuery = uniqueIds.every((id) => lastIdSet.has(id));
    if (allFromLastQuery && uniqueIds.length < snapshot.result.taskIds.length) {
      return [...snapshot.result.taskIds];
    }

    return uniqueIds;
  }

  private async _proposeDeleteOrArchive(
    input: ProposeTaskListInput,
    type: 'delete_tasks' | 'archive_tasks',
  ): Promise<TaskAgentPendingAction> {
    const uniqueIds = this._resolveProposeTaskIds(input);
    const previewItems = await this._queryService.resolveTaskIds(uniqueIds);
    if (previewItems.length === 0) {
      throw new Error('未找到匹配的任务，请先用 query_tasks 查询');
    }
    const validIds = previewItems.map((item) => item.id);
    const issueLinkedCount = previewItems.filter((item) => item.hasIssue).length;

    return {
      type,
      summary: input.reason,
      taskIds: validIds,
      previewItems,
      issueLinkedCount,
    };
  }

  private _proposeCreateTask(input: ProposeCreateTaskToolInput): TaskAgentPendingAction {
    return {
      type: 'create_task',
      summary: input.reason,
      result: buildTaskAgentResultFromCreateInput(input),
    };
  }

  private _proposeCreateTasks(
    input: ProposeCreateTasksToolInput,
  ): TaskAgentPendingAction {
    const defaultProjectHint = input.projectHint ?? null;
    const tasks: TaskAgentResult[] = input.tasks.map((item) =>
      buildTaskAgentResultFromCreateInput({
        ...item,
        projectHint: item.projectHint ?? defaultProjectHint,
      }),
    );

    return {
      type: 'create_tasks',
      summary: input.reason,
      tasks,
      previewItems: tasks.map((task) => ({
        title: task.title,
        dueDay: task.dueDay,
      })),
    };
  }
}
