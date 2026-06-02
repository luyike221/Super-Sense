import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostBinding,
  HostListener,
  computed,
  effect,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import { FormsModule } from '@angular/forms';
import { MatIcon } from '@angular/material/icon';
import { MatProgressSpinner } from '@angular/material/progress-spinner';
import { MatTooltip } from '@angular/material/tooltip';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { Log } from '../../../core/log';
import { T } from '../../../t.const';
import { TaskAgentOrchestratorService } from './task-agent-orchestrator.service';
import { TaskAgentSessionService } from './task-agent-session.service';
import { TaskAgentPendingAction, TaskAgentResult } from './task-agent.model';
import { TaskAgentService } from './task-agent.service';
import { TaskAgentUiService } from './task-agent-ui.service';
import { taskAgentFloatPanelAnimation } from './task-agent-float-panel.ani';

interface TaskAgentCreatePreviewVm {
  title: string;
  startTime: string | null;
  estimateLabel: string | null;
  repeatLabel: string | null;
  priorityLabel: string | null;
  projectId: string | null;
  dueDay: string | null;
}

const PREVIEW_LIST_LIMIT = 20;

const QUICK_PROMPT_KEYS = [
  'F.TASK.TASK_AGENT.QUICK_DAY_SUMMARY',
  'F.TASK.TASK_AGENT.QUICK_DELETE_DONE',
  'F.TASK.TASK_AGENT.QUICK_PLAN_READING',
] as const;

@Component({
  selector: 'task-agent-float',
  standalone: true,
  imports: [FormsModule, MatIcon, MatTooltip, MatProgressSpinner, TranslatePipe],
  templateUrl: './task-agent-float.component.html',
  styleUrl: './task-agent-float.component.scss',
  changeDetection: ChangeDetectionStrategy.OnPush,
  animations: taskAgentFloatPanelAnimation,
})
export class TaskAgentFloatComponent {
  private readonly _taskAgentService = inject(TaskAgentService);
  private readonly _taskAgentUi = inject(TaskAgentUiService);
  private readonly _session = inject(TaskAgentSessionService);
  private readonly _orchestrator = inject(TaskAgentOrchestratorService);
  private readonly _translateService = inject(TranslateService);

  readonly hasMobileBottomNav = input(false);

  @HostBinding('class.is-open')
  get hostIsOpen(): boolean {
    return this.isPanelOpen();
  }

  @HostBinding('class.has-mobile-bottom-nav')
  get hostHasMobileBottomNav(): boolean {
    return this.hasMobileBottomNav();
  }

  T = T;
  readonly previewListLimit = PREVIEW_LIST_LIMIT;
  readonly quickPromptKeys = QUICK_PROMPT_KEYS;

  isPanelOpen = this._taskAgentUi.isPanelOpen;
  messages = this._session.messages;
  pendingAction = this._session.pendingAction;
  isProcessing = this._session.isProcessing;

  agentInput = signal('');
  error = signal('');
  /** 删除/归档：已勾选的任务 id */
  includedTaskIds = signal<Set<string>>(new Set());
  /** 批量创建：已勾选的任务下标 */
  includedBulkIndices = signal<Set<number>>(new Set());

  createPreview = computed(() => {
    const pending = this.pendingAction();
    if (!pending || pending.type !== 'create_task') {
      return null;
    }
    return this._toCreatePreviewVm(pending.result);
  });

  taskListPreview = computed(() => {
    const pending = this.pendingAction();
    if (
      !pending ||
      (pending.type !== 'delete_tasks' && pending.type !== 'archive_tasks')
    ) {
      return null;
    }
    return pending;
  });

  bulkCreatePreview = computed(() => {
    const pending = this.pendingAction();
    if (!pending || pending.type !== 'create_tasks') {
      return null;
    }
    return pending;
  });

  hasSelectablePending = computed(() => {
    const pending = this.pendingAction();
    return (
      !!pending &&
      (pending.type === 'delete_tasks' ||
        pending.type === 'archive_tasks' ||
        pending.type === 'create_tasks')
    );
  });

  includedSelectionCount = computed(() => {
    const pending = this.pendingAction();
    if (!pending) {
      return 0;
    }
    if (pending.type === 'delete_tasks' || pending.type === 'archive_tasks') {
      return this.includedTaskIds().size;
    }
    if (pending.type === 'create_tasks') {
      return this.includedBulkIndices().size;
    }
    if (pending.type === 'create_task') {
      return 1;
    }
    return 0;
  });

  canConfirmPending = computed(() => {
    if (this.isProcessing()) {
      return false;
    }
    return this.includedSelectionCount() > 0;
  });

  inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');
  chatScrollEl = viewChild<ElementRef<HTMLElement>>('chatScrollEl');

  constructor() {
    effect(() => {
      const pending = this.pendingAction();
      if (!pending) {
        this.includedTaskIds.set(new Set());
        this.includedBulkIndices.set(new Set());
        return;
      }
      if (pending.type === 'delete_tasks' || pending.type === 'archive_tasks') {
        this.includedTaskIds.set(new Set(pending.taskIds));
        this.includedBulkIndices.set(new Set());
        return;
      }
      if (pending.type === 'create_tasks') {
        this.includedBulkIndices.set(new Set(pending.tasks.map((_, index) => index)));
        this.includedTaskIds.set(new Set());
      }
    });

    effect(() => {
      this.messages();
      this.pendingAction();
      queueMicrotask(() => this._scrollChatToBottom());
    });
  }

  private _scrollChatToBottom(): void {
    const el = this.chatScrollEl()?.nativeElement;
    if (!el) {
      return;
    }
    el.scrollTop = el.scrollHeight;
  }

  @HostListener('document:keydown.escape', ['$event'])
  onEscape(event: KeyboardEvent): void {
    if (event.defaultPrevented || !this.isPanelOpen()) {
      return;
    }
    this.closePanel();
  }

  togglePanel(): void {
    if (this.isPanelOpen()) {
      this.closePanel();
      return;
    }
    this._taskAgentUi.openPanel();
    this.error.set('');
    if (!this._taskAgentService.isConfigured()) {
      this.error.set(this._translateService.instant(T.F.TASK.TASK_AGENT.NOT_CONFIGURED));
    }
    queueMicrotask(() => this.inputEl()?.nativeElement.focus());
  }

  closePanel(): void {
    this._taskAgentUi.closePanel();
    this.agentInput.set('');
    this.error.set('');
  }

  clearConversation(): void {
    this._orchestrator.resetSession();
    this.agentInput.set('');
    this.error.set('');
  }

  onInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.closePanel();
      return;
    }
    if (event.key === 'Enter' && !event.shiftKey && !event.isComposing) {
      event.preventDefault();
      void this.sendMessage();
    }
  }

  async sendQuickPrompt(promptKey: string): Promise<void> {
    const text = this._translateService.instant(promptKey);
    this.agentInput.set(text);
    await this.sendMessage();
  }

  async sendMessage(): Promise<void> {
    const userInput = this.agentInput().trim();
    if (!userInput) {
      return;
    }

    if (!this._taskAgentService.isConfigured()) {
      this.error.set(this._translateService.instant(T.F.TASK.TASK_AGENT.NOT_CONFIGURED));
      return;
    }

    this.error.set('');
    this.agentInput.set('');

    try {
      await this._orchestrator.sendUserMessage(userInput);
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : this._translateService.instant(T.F.TASK.TASK_AGENT.ERR_PARSE);
      this.error.set(msg);
      Log.err('TaskAgent send failed', { message: msg });
    }
  }

  async confirmPending(): Promise<void> {
    const pending = this.pendingAction();
    if (!pending) {
      return;
    }
    if (!this.canConfirmPending()) {
      this.error.set(
        this._translateService.instant(T.F.TASK.TASK_AGENT.ERR_NONE_SELECTED),
      );
      return;
    }

    try {
      await this._orchestrator.confirmPendingAction({
        includedTaskIds:
          pending.type === 'delete_tasks' || pending.type === 'archive_tasks'
            ? [...this.includedTaskIds()]
            : undefined,
        includedBulkIndices:
          pending.type === 'create_tasks' ? [...this.includedBulkIndices()] : undefined,
      });
      this.error.set('');
    } catch (err: unknown) {
      const msg = err instanceof Error ? err.message : String(err);
      this.error.set(msg);
      Log.err('TaskAgent confirm failed', { message: msg });
    }
  }

  cancelPending(): void {
    this._orchestrator.cancelPendingAction();
    this.error.set('');
  }

  applyCreateToAddTaskBar(): void {
    const pending = this.pendingAction();
    if (!pending || pending.type !== 'create_task') {
      return;
    }
    this._taskAgentUi.applyToAddTaskBar(pending.result, false);
    this._session.clearPendingAction();
    this.agentInput.set('');
    this.error.set('');
  }

  isTaskIncluded(taskId: string): boolean {
    return this.includedTaskIds().has(taskId);
  }

  toggleTaskIncluded(taskId: string, checked: boolean): void {
    this.includedTaskIds.update((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(taskId);
      } else {
        next.delete(taskId);
      }
      return next;
    });
  }

  isBulkItemIncluded(index: number): boolean {
    return this.includedBulkIndices().has(index);
  }

  toggleBulkIncluded(index: number, checked: boolean): void {
    this.includedBulkIndices.update((current) => {
      const next = new Set(current);
      if (checked) {
        next.add(index);
      } else {
        next.delete(index);
      }
      return next;
    });
  }

  selectAllPendingItems(): void {
    const pending = this.pendingAction();
    if (!pending) {
      return;
    }
    if (pending.type === 'delete_tasks' || pending.type === 'archive_tasks') {
      this.includedTaskIds.set(new Set(pending.taskIds));
      return;
    }
    if (pending.type === 'create_tasks') {
      this.includedBulkIndices.set(new Set(pending.tasks.map((_, index) => index)));
    }
  }

  deselectAllPendingItems(): void {
    this.includedTaskIds.set(new Set());
    this.includedBulkIndices.set(new Set());
  }

  pendingActionLabel(pending: TaskAgentPendingAction): string {
    const count = this.includedSelectionCount() || this._getPendingTotalCount(pending);
    switch (pending.type) {
      case 'delete_tasks':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.PENDING_DELETE_TITLE, {
          count,
        });
      case 'archive_tasks':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.PENDING_ARCHIVE_TITLE, {
          count,
        });
      case 'create_tasks':
        return this._translateService.instant(
          T.F.TASK.TASK_AGENT.PENDING_CREATE_BULK_TITLE,
          { count },
        );
      case 'create_task':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.PENDING_CREATE_TITLE);
      default: {
        const _exhaustive: never = pending;
        return String(_exhaustive);
      }
    }
  }

  confirmPendingLabel(pending: TaskAgentPendingAction): string {
    const count = this.includedSelectionCount() || this._getPendingTotalCount(pending);
    switch (pending.type) {
      case 'delete_tasks':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.CONFIRM_DELETE, {
          count,
        });
      case 'archive_tasks':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.CONFIRM_ARCHIVE, {
          count,
        });
      case 'create_tasks':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.CONFIRM_CREATE_BULK, {
          count,
        });
      case 'create_task':
        return this._translateService.instant(T.F.TASK.TASK_AGENT.CONFIRM_CREATE);
      default: {
        const _exhaustive: never = pending;
        return String(_exhaustive);
      }
    }
  }

  private _getPendingTotalCount(pending: TaskAgentPendingAction): number {
    switch (pending.type) {
      case 'delete_tasks':
      case 'archive_tasks':
        return pending.taskIds.length;
      case 'create_tasks':
        return pending.tasks.length;
      default:
        return 0;
    }
  }

  private _toCreatePreviewVm(result: TaskAgentResult): TaskAgentCreatePreviewVm {
    let priorityLabel: string | null = null;
    if (result.tagIds.includes('EM_IMPORTANT')) {
      priorityLabel = this._translateService.instant(
        T.F.TASK.TASK_AGENT.PRIORITY_IMPORTANT,
      );
    } else if (result.tagIds.includes('EM_URGENT')) {
      priorityLabel = this._translateService.instant(T.F.TASK.TASK_AGENT.PRIORITY_URGENT);
    }

    let estimateLabel: string | null = null;
    if (result.estimateMs != null) {
      const minutes = Math.round(result.estimateMs / 60000);
      estimateLabel = `${minutes}m`;
    }

    return {
      title: result.title,
      startTime: result.startTime,
      estimateLabel,
      repeatLabel: result.repeatQuickSetting,
      priorityLabel,
      projectId: result.projectId,
      dueDay: result.dueDay,
    };
  }
}
