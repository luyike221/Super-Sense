import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import { Task } from '../task.model';
import {
  selectAllTasksInActiveProjects,
  selectUndoneOverdue,
  selectUndoneOverdueDeadlineTasks,
} from '../store/task.selectors';
import { selectUnarchivedProjects } from '../../project/store/project.selectors';
import {
  TaskAgentPreviewTask,
  TaskAgentQueryInput,
  TaskAgentQueryResult,
} from './task-agent.model';

const DEFAULT_QUERY_LIMIT = 50;
const BULK_LIST_QUERY_LIMIT = 500;
const PREVIEW_SAMPLE_LIMIT = 5;

@Injectable({ providedIn: 'root' })
export class TaskAgentQueryService {
  private readonly _store = inject(Store);

  async query(input: TaskAgentQueryInput): Promise<TaskAgentQueryResult> {
    const limit = input.limit ?? this._getDefaultLimit(input.filter);
    const tasks = await this._resolveTasks(input);
    const topLevelTasks = this._filterTopLevelForDisplay(tasks, input.filter);
    const limitedTasks = topLevelTasks.slice(0, limit);

    return {
      count: topLevelTasks.length,
      taskIds: topLevelTasks.map((t) => t.id),
      samples: limitedTasks
        .slice(0, PREVIEW_SAMPLE_LIMIT)
        .map((task) => this._toPreviewTask(task)),
      truncated: topLevelTasks.length > limit,
    };
  }

  async resolveTaskIds(taskIds: string[]): Promise<TaskAgentPreviewTask[]> {
    const entities = await firstValueFrom(
      this._store.select(selectAllTasksInActiveProjects),
    );
    const entityMap = new Map(entities.map((task) => [task.id, task]));
    return taskIds
      .map((id) => entityMap.get(id))
      .filter((task): task is Task => !!task)
      .map((task) => this._toPreviewTask(task));
  }

  toPreviewTask(task: Task): TaskAgentPreviewTask {
    return this._toPreviewTask(task);
  }

  private async _resolveTasks(input: TaskAgentQueryInput): Promise<Task[]> {
    switch (input.filter) {
      case 'overdue':
        return firstValueFrom(this._store.select(selectUndoneOverdue));
      case 'overdue_deadline':
        return firstValueFrom(this._store.select(selectUndoneOverdueDeadlineTasks));
      case 'done':
        return (
          await firstValueFrom(this._store.select(selectAllTasksInActiveProjects))
        ).filter((task) => task.isDone);
      case 'incomplete':
        return (
          await firstValueFrom(this._store.select(selectAllTasksInActiveProjects))
        ).filter((task) => !task.isDone);
      case 'in_project':
        return this._filterByProject(input.projectName);
      case 'title_contains':
        return this._filterByTitle(input.titleContains);
      default:
        return [];
    }
  }

  private async _filterByProject(projectName?: string | null): Promise<Task[]> {
    const normalized = projectName?.trim().toLowerCase();
    if (!normalized) {
      return [];
    }
    const [projects, tasks] = await Promise.all([
      firstValueFrom(this._store.select(selectUnarchivedProjects)),
      firstValueFrom(this._store.select(selectAllTasksInActiveProjects)),
    ]);
    const project = projects.find((p) => p.title.toLowerCase() === normalized);
    if (!project) {
      return [];
    }
    return tasks.filter((task) => task.projectId === project.id && !task.isDone);
  }

  private async _filterByTitle(titleContains?: string | null): Promise<Task[]> {
    const normalized = titleContains?.trim().toLowerCase();
    if (!normalized) {
      return [];
    }
    const tasks = await firstValueFrom(
      this._store.select(selectAllTasksInActiveProjects),
    );
    return tasks.filter((task) => task.title.toLowerCase().includes(normalized));
  }

  /** 与 selectOverdueTasksWithSubTasks 一致：避免父子重复展示 */
  private _filterTopLevelForDisplay(
    tasks: Task[],
    filter: TaskAgentQueryInput['filter'],
  ): Task[] {
    if (filter !== 'overdue' && filter !== 'overdue_deadline') {
      return tasks;
    }
    const idSet = new Set(tasks.map((task) => task.id));
    return tasks.filter((task) => !task.parentId || !idSet.has(task.parentId));
  }

  private _getDefaultLimit(filter: TaskAgentQueryInput['filter']): number {
    if (filter === 'done' || filter === 'incomplete') {
      return BULK_LIST_QUERY_LIMIT;
    }
    return DEFAULT_QUERY_LIMIT;
  }

  private _toPreviewTask(task: Task): TaskAgentPreviewTask {
    return {
      id: task.id,
      title: task.title,
      dueDay: task.dueDay ?? null,
      hasIssue: !!(task.issueId && task.issueType && task.issueProviderId),
    };
  }
}
