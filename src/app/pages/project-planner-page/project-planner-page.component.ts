import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ActivatedRoute } from '@angular/router';
import { Store } from '@ngrx/store';
import { toObservable, toSignal } from '@angular/core/rxjs-interop';
import { map, of, switchMap, combineLatest } from 'rxjs';
import { TaskCopy } from '../../features/tasks/task.model';
import { TaskService } from '../../features/tasks/task.service';
import { DateService } from '../../core/date/date.service';
import { TaskPlanningScope } from '../../features/tasks/task-planning-scope.model';
import { T } from '../../t.const';
import { MatIcon } from '@angular/material/icon';
import { MatButton, MatIconButton } from '@angular/material/button';
import { MatInput } from '@angular/material/input';
import { FormsModule } from '@angular/forms';
import { MatTooltip } from '@angular/material/tooltip';
import { CdkDrag, CdkDropList, CdkDropListGroup } from '@angular/cdk/drag-drop';
import { LocaleDatePipe } from '../../ui/pipes/locale-date.pipe';
import { TranslatePipe } from '@ngx-translate/core';
import { selectProjectPlannerDaysView } from '../../features/project-planning/store/project-planner.selectors';
import { ProjectPlanningActions } from '../../features/project-planning/store/project-planning.actions';

/** 单日 Planner 列视图 */
interface ProjectPlannerDay {
  dayDate: string;
  isToday: boolean;
  tasks: TaskCopy[];
}

@Component({
  selector: 'project-planner-page',
  templateUrl: './project-planner-page.component.html',
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
      }
      .planner-toolbar {
        display: flex;
        align-items: center;
        gap: 8px;
        padding: 8px 12px;
        border-bottom: 1px solid var(--color-border);
        flex-shrink: 0;
      }
      .planner-toolbar .title {
        font-size: 14px;
        font-weight: 500;
      }
      .planner-scroll {
        flex: 1;
        overflow-x: auto;
        overflow-y: hidden;
        display: flex;
        gap: 0;
      }
      .day-column {
        flex: 0 0 260px;
        display: flex;
        flex-direction: column;
        border-right: 1px solid var(--color-border);
        min-height: 0;
      }
      .day-header {
        padding: 8px 12px;
        font-size: 12px;
        font-weight: 600;
        text-transform: uppercase;
        letter-spacing: 0.5px;
        border-bottom: 1px solid var(--color-border);
        display: flex;
        align-items: center;
        gap: 6px;
        flex-shrink: 0;
      }
      .day-header.is-today {
        color: var(--color-primary);
      }
      .day-header .date-num {
        font-size: 18px;
        font-weight: 700;
        margin-left: auto;
      }
      .day-tasks {
        flex: 1;
        overflow-y: auto;
        padding: 4px;
        min-height: 40px;
      }
      .task-item {
        padding: 6px 8px;
        margin: 2px 0;
        border-radius: 4px;
        background: var(--color-bg-card);
        border: 1px solid var(--color-border);
        font-size: 13px;
        cursor: grab;
        display: flex;
        align-items: center;
        gap: 6px;
      }
      .task-item.is-done {
        opacity: 0.5;
        text-decoration: line-through;
      }
      .task-item:active {
        cursor: grabbing;
      }
      .day-add {
        padding: 4px;
        flex-shrink: 0;
      }
      .day-add-form {
        display: flex;
        gap: 4px;
        padding: 4px;
      }
      .day-add-form input {
        flex: 1;
        min-width: 0;
      }
      .cdk-drag-placeholder {
        opacity: 0.3;
      }
      .cdk-drag-preview {
        box-shadow: 0 4px 12px rgba(0, 0, 0, 0.3);
        border-radius: 4px;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    MatIcon,
    MatIconButton,
    MatButton,
    MatInput,
    FormsModule,
    MatTooltip,
    CdkDrag,
    CdkDropList,
    CdkDropListGroup,
    LocaleDatePipe,
    TranslatePipe,
  ],
})
export class ProjectPlannerPageComponent {
  private _store = inject(Store);
  private _taskService = inject(TaskService);
  private _dateService = inject(DateService);
  private _route = inject(ActivatedRoute);

  readonly T = T;

  /** 从路由 param 读取项目 ID（随项目切换更新） */
  readonly projectId = toSignal(
    (this._route.parent?.paramMap ?? this._route.paramMap).pipe(
      map((p) => p.get('id') ?? ''),
    ),
    { initialValue: '' },
  );

  private readonly DAYS_TO_SHOW = 14;

  /** 逻辑日偏移下的日期列 */
  private readonly _dayDates = computed((): string[] => {
    const days: string[] = [];
    const start = this._dateService.getLogicalTodayDate();
    for (let i = 0; i < this.DAYS_TO_SHOW; i++) {
      const d = new Date(start);
      d.setDate(start.getDate() + i);
      days.push(this._dateService.todayStr(d.getTime()));
    }
    return days;
  });

  readonly days = toSignal(
    combineLatest([toObservable(this.projectId), toObservable(this._dayDates)]).pipe(
      switchMap(([pid, dates]) => {
        if (!pid) {
          return of([] as ProjectPlannerDay[]);
        }
        return this._store.select(selectProjectPlannerDaysView(pid, dates)).pipe(
          map((dayViews) => {
            const today = this._dateService.todayStr();
            return dayViews.map((d) => ({
              ...d,
              isToday: d.dayDate === today,
            }));
          }),
        );
      }),
    ),
    { initialValue: [] as ProjectPlannerDay[] },
  );

  addingForDay: string | null = null;
  newTaskTitle = '';

  startAddTask(dayDate: string): void {
    this.addingForDay = dayDate;
    this.newTaskTitle = '';
  }

  cancelAddTask(): void {
    this.addingForDay = null;
    this.newTaskTitle = '';
  }

  addTask(dayDate: string): void {
    const title = this.newTaskTitle.trim();
    const projectId = this.projectId();
    if (!title || !projectId) {
      return;
    }

    const taskId = this._taskService.add(title, false, {
      projectId,
      dueDay: dayDate,
      planningScope: TaskPlanningScope.Project,
    });
    void taskId;

    this.addingForDay = null;
    this.newTaskTitle = '';
  }

  moveTaskToDay(task: TaskCopy, targetDay: string): void {
    const projectId = this.projectId();
    if (!projectId || task.dueDay === targetDay) {
      return;
    }
    this._store.dispatch(
      ProjectPlanningActions.planTaskForDay({
        task,
        projectId,
        day: targetDay,
        isAddToTop: false,
      }),
    );
  }
}
