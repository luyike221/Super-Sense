import {
  ChangeDetectionStrategy,
  Component,
  computed,
  inject,
  signal,
} from '@angular/core';
import { Store } from '@ngrx/store';
import { toSignal } from '@angular/core/rxjs-interop';
import { map } from 'rxjs/operators';
import { fromEvent } from 'rxjs';
import { debounceTime, startWith } from 'rxjs/operators';
import { MatIconButton } from '@angular/material/button';
import { MatIcon } from '@angular/material/icon';
import { MatTooltip } from '@angular/material/tooltip';
import { TranslatePipe, TranslateService } from '@ngx-translate/core';
import { ActivatedRoute } from '@angular/router';
import { ScheduleService } from '../../features/schedule/schedule.service';
import { ScheduleWeekComponent } from '../../features/schedule/schedule-week/schedule-week.component';
import { ScheduleMonthComponent } from '../../features/schedule/schedule-month/schedule-month.component';
import { LayoutService } from '../../core-ui/layout/layout.service';
import { TaskService } from '../../features/tasks/task.service';
import { GlobalTrackingIntervalService } from '../../core/global-tracking-interval/global-tracking-interval.service';
import { GlobalConfigService } from '../../features/config/global-config.service';
import { DateTimeFormatService } from '../../core/date-time-format/date-time-format.service';
import { LS } from '../../core/persistence/storage-keys.const';
import { T } from '../../t.const';
import { FH } from '../../features/schedule/schedule.const';
import { SCHEDULE_CONSTANTS } from '../../features/schedule/schedule.constants';
import { DEFAULT_FIRST_DAY_OF_WEEK } from '../../core/locale.constants';
import { safeFormatDate } from '../../util/safe-format-date';
import { getWeekNumber } from '../../util/get-week-number';
import { parseDbDateStr } from '../../util/parse-db-date-str';
import {
  selectProjectLocalPlannerDayMap,
  selectProjectPlanningTimelineTasks,
} from '../../features/project-planning/store/project-planner.selectors';
import { toObservable } from '@angular/core/rxjs-interop';
import { switchMap } from 'rxjs';
import { selectTaskRepeatCfgsWithAndWithoutStartTime } from '../../features/task-repeat-cfg/store/task-repeat-cfg.selectors';
import {
  selectTimelineConfig,
  selectTimelineWorkStartEndHours,
} from '../../features/config/store/global-config.reducer';
import { mapScheduleDaysToScheduleEvents } from '../../features/schedule/map-schedule-data/map-schedule-days-to-schedule-events';

@Component({
  selector: 'project-schedule-page',
  templateUrl: './project-schedule-page.component.html',
  styles: [
    `
      :host {
        display: flex;
        flex-direction: column;
        height: 100%;
      }
      .schedule-nav-controls {
        display: flex;
        align-items: center;
        gap: 4px;
        padding: 8px 12px;
        border-bottom: 1px solid var(--color-border);
        flex-shrink: 0;
        flex-wrap: wrap;
      }
      .week-month-selector {
        display: flex;
        gap: 2px;
      }
      .week-month-btn {
        opacity: 0.5;
      }
      .week-month-btn.active {
        opacity: 1;
      }
      .date-nav-group {
        display: flex;
        align-items: center;
        gap: 2px;
      }
      .title {
        margin-left: 8px;
        font-size: 14px;
        font-weight: 500;
        min-width: 0;
        overflow: hidden;
        text-overflow: ellipsis;
        white-space: nowrap;
      }
      .scroll-wrapper {
        flex: 1;
        overflow: auto;
        min-height: 0;
      }
    `,
  ],
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [
    ScheduleWeekComponent,
    ScheduleMonthComponent,
    MatIconButton,
    MatIcon,
    MatTooltip,
    TranslatePipe,
  ],
})
export class ProjectSchedulePageComponent {
  T = T;
  taskService = inject(TaskService);
  layoutService = inject(LayoutService);
  scheduleService = inject(ScheduleService);
  private _store = inject(Store);
  private _globalTrackingIntervalService = inject(GlobalTrackingIntervalService);
  private _globalConfigService = inject(GlobalConfigService);
  private _dateTimeFormatService = inject(DateTimeFormatService);
  private _translate = inject(TranslateService);
  private _route = inject(ActivatedRoute);

  /** 路由 param 中的项目 ID */
  readonly projectId = toSignal(
    (this._route.parent?.paramMap ?? this._route.paramMap).pipe(map((p) => p.get('id') ?? '')),
    { initialValue: '' },
  );

  // -- 导航状态 --
  private _currentTimeViewMode = computed(() => this.layoutService.selectedTimeView());
  isMonthView = computed(() => this._currentTimeViewMode() === 'month');
  private _selectedDate = signal<Date | null>(null);

  isViewingToday = computed(() => {
    if (this._selectedDate() === null) return true;
    const todayStr = this._todayDateStr();
    return todayStr ? this.daysToShow().includes(todayStr) : false;
  });

  _todayDateStr = toSignal(this._globalTrackingIntervalService.todayDateStr$);

  private _windowSize = toSignal(
    fromEvent(window, 'resize').pipe(
      startWith({ width: window.innerWidth, height: window.innerHeight }),
      debounceTime(50),
      map(() => ({ width: window.innerWidth, height: window.innerHeight })),
    ),
    {
      initialValue: { width: window.innerWidth, height: window.innerHeight },
    },
  );

  shouldEnableHorizontalScroll = computed(() => {
    if (this._currentTimeViewMode() !== 'week') return false;
    return this._windowSize().width < SCHEDULE_CONSTANTS.HORIZONTAL_SCROLL_THRESHOLD;
  });

  private _daysToShowCount = computed(() => {
    const size = this._windowSize();
    const selectedView = this._currentTimeViewMode();
    const width = size.width;
    const height = size.height;

    if (selectedView === 'month') {
      const availableHeight = height - SCHEDULE_CONSTANTS.MONTH_VIEW.HEADER_OFFSET;
      const minHeightPerWeek =
        width < SCHEDULE_CONSTANTS.BREAKPOINTS.TABLET
          ? SCHEDULE_CONSTANTS.MONTH_VIEW.MIN_HEIGHT_PER_WEEK_MOBILE
          : SCHEDULE_CONSTANTS.MONTH_VIEW.MIN_HEIGHT_PER_WEEK_DESKTOP;
      const maxWeeks = Math.floor(availableHeight / minHeightPerWeek);
      if (maxWeeks < SCHEDULE_CONSTANTS.MONTH_VIEW.MIN_WEEKS)
        return SCHEDULE_CONSTANTS.MONTH_VIEW.MIN_WEEKS;
      if (maxWeeks > SCHEDULE_CONSTANTS.MONTH_VIEW.MAX_WEEKS)
        return SCHEDULE_CONSTANTS.MONTH_VIEW.MAX_WEEKS;
      return maxWeeks;
    }
    return 7;
  });

  daysToShow = computed(() => {
    const count = this._daysToShowCount();
    const selectedDate = this._selectedDate();
    this._todayDateStr();
    if (this.isMonthView()) {
      return this.scheduleService.getMonthDaysToShow(
        count,
        this.firstDayOfWeek(),
        selectedDate,
      );
    }
    return this.scheduleService.getDaysToShow(count, selectedDate);
  });

  weeksToShow = computed(() => Math.ceil(this.daysToShow().length / 7));

  private _isCompact = computed(
    () => this._windowSize().width < SCHEDULE_CONSTANTS.BREAKPOINTS.XS,
  );
  private _isVeryCompact = computed(
    () => this._windowSize().width < SCHEDULE_CONSTANTS.BREAKPOINTS.XXS,
  );

  headerTitle = computed(() => {
    const days = this.daysToShow();
    if (!days.length) return '';
    const locale = this._dateTimeFormatService.currentLocale();
    if (this.isMonthView()) {
      const mid = parseDbDateStr(days[Math.floor(days.length / 2)]);
      return safeFormatDate(mid, 'LLLL yyyy', locale);
    }
    const start = parseDbDateStr(days[0]);
    const end = parseDbDateStr(days[days.length - 1]);
    const weekNr = getWeekNumber(start);
    const sameMonth =
      start.getMonth() === end.getMonth() && start.getFullYear() === end.getFullYear();
    const startStr = safeFormatDate(start, 'MMM d', locale);
    const endStr = sameMonth
      ? safeFormatDate(end, 'd', locale)
      : safeFormatDate(end, 'MMM d', locale);
    const labelKey = this._isCompact()
      ? T.F.WORKLOG.CMP.WEEK_NR_SHORT
      : T.F.WORKLOG.CMP.WEEK_NR;
    const label = this._translate.instant(labelKey, { nr: weekNr });
    if (this._isVeryCompact()) return label;
    return `${label} · ${startStr} – ${endStr}`;
  });

  firstDayOfWeek = computed(() => {
    const cfg = this._globalConfigService.localization()?.firstDayOfWeek;
    return cfg !== null && cfg !== undefined ? cfg : DEFAULT_FIRST_DAY_OF_WEEK;
  });

  // -- 项目沙箱数据 --
  private _rawTimelineTasks = toSignal(
    toObservable(this.projectId).pipe(
      switchMap((pid) =>
        pid
          ? this._store.select(selectProjectPlanningTimelineTasks(pid))
          : [{ planned: [], unPlanned: [] }],
      ),
    ),
    { initialValue: { planned: [], unPlanned: [] } },
  );

  private _rawPlannerDayMap = toSignal(
    toObservable(this.projectId).pipe(
      switchMap((pid) =>
        pid ? this._store.select(selectProjectLocalPlannerDayMap(pid)) : [{}],
      ),
    ),
    { initialValue: {} },
  );
  private _rawTaskRepeatCfgs = toSignal(
    this._store.select(selectTaskRepeatCfgsWithAndWithoutStartTime),
  );
  private _timelineConfig = toSignal(this._store.select(selectTimelineConfig));

  private _contextNow = computed(() => {
    const selectedDate = this._selectedDate();
    if (selectedDate === null) return Date.now();
    const contextDate = new Date(selectedDate);
    contextDate.setHours(0, 0, 0, 0);
    return contextDate.getTime();
  });

  scheduleDays = computed(() => {
    const pid = this.projectId();
    if (!pid) return [];
    return this.scheduleService.buildScheduleDays({
      daysToShow: this.daysToShow(),
      timelineTasks: this._rawTimelineTasks() as any,
      taskRepeatCfgs: this._rawTaskRepeatCfgs(),
      calendarEvents: [],
      plannerDayMap: this._rawPlannerDayMap() as any,
      timelineCfg: this._timelineConfig() as any,
      currentTaskId: this.taskService.currentTaskId() ?? null,
      realNow: Date.now(),
      now: this._contextNow(),
    });
  });

  private _eventsAndBeyondBudget = computed(() => {
    const days = this.scheduleDays();
    return mapScheduleDaysToScheduleEvents(days, FH);
  });

  private _workStartEndHours = toSignal(
    this._store.select(selectTimelineWorkStartEndHours),
  );

  workStartEnd = computed(() => {
    const v = this._workStartEndHours();
    return v
      ? {
          workStartRow: Math.round(FH * v.workStart) + 1,
          workEndRow: Math.round(FH * v.workEnd) + 1,
        }
      : undefined;
  });

  events = computed(() => this._eventsAndBeyondBudget().eventsFlat);
  beyondBudget = computed(() => this._eventsAndBeyondBudget().beyondBudgetDays);
  monthEvents = computed(() => this.events().concat(...this.beyondBudget()));

  currentTimeRow = computed(() => {
    if (!this.isViewingToday()) return null;
    this.scheduleService.scheduleRefreshTick();
    const now = new Date();
    const minsFraction = now.getMinutes() / 60;
    const hoursDecimal = now.getHours() + minsFraction;
    return Math.round(hoursDecimal * FH);
  });

  isHScrolled = signal(false);

  // -- 导航操作 --
  goToPreviousPeriod(): void {
    if (this.isViewingToday()) return;
    const currentDate = this._selectedDate() || new Date();
    if (this.isMonthView()) {
      this._selectedDate.set(
        new Date(currentDate.getFullYear(), currentDate.getMonth() - 1, 1),
      );
    } else {
      const daysToSkip = this.daysToShow().length;
      const prev = new Date(currentDate);
      prev.setDate(currentDate.getDate() - daysToSkip);
      prev.setHours(0, 0, 0, 0);
      const todayMidnight = new Date();
      todayMidnight.setHours(0, 0, 0, 0);
      this._selectedDate.set(prev.getTime() <= todayMidnight.getTime() ? null : prev);
    }
  }

  goToNextPeriod(): void {
    const currentDate = this._selectedDate() || new Date();
    if (this.isMonthView()) {
      this._selectedDate.set(
        new Date(currentDate.getFullYear(), currentDate.getMonth() + 1, 1),
      );
    } else {
      const daysToSkip = this.daysToShow().length;
      const next = new Date(currentDate);
      next.setDate(currentDate.getDate() + daysToSkip);
      next.setHours(0, 0, 0, 0);
      this._selectedDate.set(next);
    }
  }

  goToToday(): void {
    this._selectedDate.set(null);
  }

  onScrollWrapperScroll(event: Event): void {
    this.isHScrolled.set((event.target as HTMLElement).scrollLeft > 0);
  }

  selectTimeView(view: 'week' | 'month'): void {
    this.layoutService.selectedTimeView.set(view);
    localStorage.setItem(LS.SELECTED_TIME_VIEW, view);
  }

  private getTimeView(): 'week' | 'month' {
    const v = localStorage.getItem(LS.SELECTED_TIME_VIEW);
    return v === 'month' ? 'month' : 'week';
  }

  constructor() {
    this.layoutService.selectedTimeView.set(this.getTimeView());
  }
}
