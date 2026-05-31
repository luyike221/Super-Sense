import {
  ChangeDetectionStrategy,
  Component,
  ElementRef,
  HostBinding,
  HostListener,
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
import { SnackService } from '../../../core/snack/snack.service';
import { taskAgentFloatPanelAnimation } from './task-agent-float-panel.ani';
import { Log } from '../../../core/log';
import { T } from '../../../t.const';
import { TaskAgentService } from './task-agent.service';
import { TaskAgentResult } from './task-agent.model';
import { TaskAgentUiService } from './task-agent-ui.service';

interface TaskAgentPreviewVm {
  title: string;
  startTime: string | null;
  estimateLabel: string | null;
  repeatLabel: string | null;
  priorityLabel: string | null;
  projectId: string | null;
  dueDay: string | null;
}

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
  private readonly _snackService = inject(SnackService);
  private readonly _translateService = inject(TranslateService);

  readonly hasMobileBottomNav = input(false);

  @HostBinding('class.has-mobile-bottom-nav')
  get hostHasMobileBottomNav(): boolean {
    return this.hasMobileBottomNav();
  }

  T = T;

  isPanelOpen = this._taskAgentUi.isPanelOpen;
  isProcessing = signal(false);
  agentInput = signal('');
  error = signal('');
  preview = signal<TaskAgentPreviewVm | null>(null);
  private _parsedResult = signal<TaskAgentResult | null>(null);

  inputEl = viewChild<ElementRef<HTMLTextAreaElement>>('inputEl');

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
    this.preview.set(null);
    this._parsedResult.set(null);
  }

  onInputKeydown(event: KeyboardEvent): void {
    if (event.key === 'Escape') {
      event.stopPropagation();
      this.closePanel();
      return;
    }
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey) && !event.isComposing) {
      event.preventDefault();
      void this.parseInput();
    }
  }

  async parseInput(): Promise<void> {
    const input = this.agentInput().trim();
    if (!input) {
      return;
    }

    if (!this._taskAgentService.isConfigured()) {
      this.error.set(this._translateService.instant(T.F.TASK.TASK_AGENT.NOT_CONFIGURED));
      return;
    }

    this.isProcessing.set(true);
    this.error.set('');
    this.preview.set(null);
    this._parsedResult.set(null);

    try {
      const result = await this._taskAgentService.process(input);
      this._parsedResult.set(result);
      this.preview.set(this._toPreviewVm(result));
      this._snackService.open({
        type: 'SUCCESS',
        msg: T.F.TASK.TASK_AGENT.SUCCESS,
        translateParams: { title: result.title },
      });
    } catch (err: unknown) {
      const msg =
        err instanceof Error
          ? err.message
          : this._translateService.instant(T.F.TASK.TASK_AGENT.ERR_PARSE);
      this.error.set(msg);
      Log.err('TaskAgent float parse failed', { message: msg });
    } finally {
      this.isProcessing.set(false);
    }
  }

  applyToAddTaskBar(): void {
    const result = this._parsedResult();
    if (!result) {
      return;
    }
    this._taskAgentUi.applyToAddTaskBar(result);
    this.agentInput.set('');
    this.preview.set(null);
    this._parsedResult.set(null);
    this.error.set('');
  }

  private _toPreviewVm(result: TaskAgentResult): TaskAgentPreviewVm {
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
