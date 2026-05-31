import { Injectable, inject, signal } from '@angular/core';
import { LayoutService } from '../../../core-ui/layout/layout.service';
import { TaskAgentResult } from './task-agent.model';

export interface TaskAgentPendingApply {
  result: TaskAgentResult;
  /** 填入添加栏后是否立即创建任务并关闭栏 */
  autoAdd: boolean;
}

@Injectable({ providedIn: 'root' })
export class TaskAgentUiService {
  private readonly _layoutService = inject(LayoutService);

  readonly isPanelOpen = signal(false);
  readonly pendingApply = signal<TaskAgentPendingApply | null>(null);

  openPanel(): void {
    this.isPanelOpen.set(true);
  }

  closePanel(): void {
    this.isPanelOpen.set(false);
  }

  togglePanel(): void {
    this.isPanelOpen.update((open) => !open);
  }

  /** 解析结果写入全局添加任务栏（由 add-task-bar 消费 pendingApply） */
  applyToAddTaskBar(result: TaskAgentResult, autoAdd = true): void {
    this.pendingApply.set({ result, autoAdd });
    this._layoutService.showAddTaskBar();
    this.closePanel();
  }

  clearPendingApply(): void {
    this.pendingApply.set(null);
  }
}
