import { Injectable, inject } from '@angular/core';
import { Store } from '@ngrx/store';
import { firstValueFrom } from 'rxjs';
import { DateService } from '../../../core/date/date.service';
import { getDbDateStr } from '../../../util/get-db-date-str';
import { TaskArchiveService } from '../../archive/task-archive.service';
import { Task } from '../task.model';
import { selectAllTasksInActiveProjects } from '../store/task.selectors';
import { TaskAgentDaySummary } from './task-agent.model';

const SAMPLE_LIMIT = 5;

export type TaskAgentDayRef = 'today' | 'yesterday' | string;

@Injectable({ providedIn: 'root' })
export class TaskAgentDaySummaryService {
  private readonly _store = inject(Store);
  private readonly _dateService = inject(DateService);
  private readonly _taskArchiveService = inject(TaskArchiveService);

  resolveDayStr(ref: TaskAgentDayRef): string {
    if (ref === 'today') {
      return this._dateService.todayStr();
    }
    if (ref === 'yesterday') {
      const yesterday = this._dateService.getLogicalTodayDate();
      yesterday.setDate(yesterday.getDate() - 1);
      return getDbDateStr(yesterday);
    }
    return ref;
  }

  async getSummary(dayRef: TaskAgentDayRef): Promise<TaskAgentDaySummary> {
    const date = this.resolveDayStr(dayRef);
    const activeTasks = await firstValueFrom(
      this._store.select(selectAllTasksInActiveProjects),
    );
    const archiveState = await this._taskArchiveService.load();
    const archiveIds = (archiveState?.ids as string[]) ?? [];
    const archiveTasks = archiveIds
      .map((id) => archiveState.entities[id])
      .filter((task): task is Task => !!task);

    const taskMap = new Map<string, Task>();
    [...activeTasks, ...archiveTasks].forEach((task) => {
      taskMap.set(task.id, task);
    });

    const leafTasks = [...taskMap.values()].filter((task) => !task.subTaskIds?.length);
    const relevant = leafTasks.filter((task) => this._isRelevantForDay(task, date));

    const workedOn = relevant.filter((task) => this._getTimeSpentMs(task, date) > 0);
    const completed = relevant.filter((task) => this._isCompletedOnDay(task, date));
    const incomplete = workedOn.filter((task) => !this._isCompletedOnDay(task, date));

    const timeSpentMs = workedOn.reduce(
      (acc, task) => acc + this._getTimeSpentMs(task, date),
      0,
    );

    return {
      date,
      tasksWorkedOn: workedOn.length,
      tasksCompleted: completed.length,
      tasksIncomplete: incomplete.length,
      timeSpentMinutes: Math.round(timeSpentMs / 60000),
      sampleWorkedOn: workedOn.slice(0, SAMPLE_LIMIT).map((task) => ({
        title: task.title,
        timeSpentMinutes: Math.round(this._getTimeSpentMs(task, date) / 60000),
        isDone: this._isCompletedOnDay(task, date),
      })),
      sampleIncompleteTitles: incomplete
        .slice(0, SAMPLE_LIMIT)
        .map((task) => task.title),
    };
  }

  private _isRelevantForDay(task: Task, dayStr: string): boolean {
    if (this._getTimeSpentMs(task, dayStr) > 0) {
      return true;
    }
    if (task.dueDay === dayStr) {
      return true;
    }
    return this._isCompletedOnDay(task, dayStr);
  }

  private _getTimeSpentMs(task: Task, dayStr: string): number {
    return task.timeSpentOnDay?.[dayStr] ? +task.timeSpentOnDay[dayStr] : 0;
  }

  private _isCompletedOnDay(task: Task, dayStr: string): boolean {
    if (!task.isDone || !task.doneOn) {
      return false;
    }
    const logicalDoneDay = getDbDateStr(
      new Date(task.doneOn - this._dateService.getStartOfNextDayDiffMs()),
    );
    return logicalDoneDay === dayStr;
  }
}
