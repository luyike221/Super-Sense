import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import { selectUnarchivedProjects } from '../../project/store/project.selectors';
import { Task, TaskWithSubTasks } from '../task.model';
import { TaskService } from '../task.service';
import { selectTaskByIdWithSubTaskData } from '../store/task.selectors';
import { TaskAgentPendingAction, TaskAgentResult } from './task-agent.model';
import { TaskAgentUiService } from './task-agent-ui.service';
import { resolveProjectIdByHint } from './task-agent-create.util';

@Injectable({ providedIn: 'root' })
export class TaskAgentExecutorService {
  private readonly _taskService = inject(TaskService);
  private readonly _taskAgentUi = inject(TaskAgentUiService);
  private readonly _store = inject(Store);

  async execute(action: TaskAgentPendingAction): Promise<{ message: string }> {
    switch (action.type) {
      case 'delete_tasks':
        this._taskService.removeMultipleTasks(action.taskIds);
        return { message: `已删除 ${action.taskIds.length} 个任务。` };
      case 'archive_tasks':
        await this._archiveTasks(action.taskIds);
        return { message: `已归档 ${action.taskIds.length} 个任务。` };
      case 'create_task':
        this._taskAgentUi.applyToAddTaskBar(action.result, true);
        return { message: `已创建任务。` };
      case 'create_tasks':
        await this._createMultipleTasks(action.tasks);
        return { message: `已创建 ${action.tasks.length} 个任务。` };
      default: {
        const _exhaustive: never = action;
        throw new Error(`Unsupported action: ${String(_exhaustive)}`);
      }
    }
  }

  applyCreateToAddTaskBar(result: TaskAgentResult): void {
    this._taskAgentUi.applyToAddTaskBar(result, false);
  }

  private async _archiveTasks(taskIds: string[]): Promise<void> {
    const parentTasks: TaskWithSubTasks[] = [];
    for (const id of taskIds) {
      const task = await firstValueFrom(
        this._store.select(selectTaskByIdWithSubTaskData, { id }),
      );
      if (task && !task.parentId) {
        parentTasks.push(task);
      }
    }
    if (parentTasks.length === 0) {
      throw new Error('没有可归档的顶层任务');
    }
    await this._taskService.moveToArchive(parentTasks);
  }

  private async _createMultipleTasks(results: TaskAgentResult[]): Promise<void> {
    const projects = await firstValueFrom(this._store.select(selectUnarchivedProjects));
    const projectList = projects.map((p) => ({ id: p.id, title: p.title }));
    const tasks = results.map((result) => this._buildTaskFromResult(result, projectList));
    this._taskService.addMultipleTasks(tasks);
  }

  private _buildTaskFromResult(
    result: TaskAgentResult,
    projects: { id: string; title: string }[],
  ): Task {
    const projectId = resolveProjectIdByHint(result.projectId, projects);

    return this._taskService.createNewTaskWithDefaults({
      title: result.title,
      additional: {
        ...(result.dueDay ? { dueDay: result.dueDay } : {}),
        ...(result.estimateMs != null ? { timeEstimate: result.estimateMs } : {}),
        ...(result.tagIds.length > 0 ? { tagIds: [...result.tagIds] } : {}),
        ...(projectId ? { projectId } : {}),
      },
    });
  }
}
