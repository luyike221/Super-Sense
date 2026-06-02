import { TestBed } from '@angular/core/testing';
import { TaskAgentToolsService } from './task-agent-tools.service';
import { TaskAgentQueryService } from './task-agent-query.service';
import { TaskAgentDaySummaryService } from './task-agent-day-summary.service';
import { TaskAgentSessionService } from './task-agent-session.service';
import { DateService } from '../../../core/date/date.service';
import { provideMockStore } from '@ngrx/store/testing';

describe('TaskAgentToolsService', () => {
  let service: TaskAgentToolsService;
  let queryService: jasmine.SpyObj<TaskAgentQueryService>;
  let daySummaryService: jasmine.SpyObj<TaskAgentDaySummaryService>;
  let sessionService: TaskAgentSessionService;

  beforeEach(() => {
    queryService = jasmine.createSpyObj('TaskAgentQueryService', [
      'query',
      'resolveTaskIds',
    ]);
    daySummaryService = jasmine.createSpyObj('TaskAgentDaySummaryService', [
      'getSummary',
    ]);

    TestBed.configureTestingModule({
      providers: [
        TaskAgentToolsService,
        TaskAgentSessionService,
        provideMockStore(),
        { provide: TaskAgentQueryService, useValue: queryService },
        { provide: TaskAgentDaySummaryService, useValue: daySummaryService },
        {
          provide: DateService,
          useValue: {
            todayStr: () => '2025-06-02',
            getLogicalTodayDate: () => new Date('2025-06-02T12:00:00'),
          },
        },
      ],
    });
    service = TestBed.inject(TaskAgentToolsService);
    sessionService = TestBed.inject(TaskAgentSessionService);
  });

  it('propose_delete_tasks returns pending action with valid ids only', async () => {
    queryService.resolveTaskIds.and.resolveTo([
      { id: 't1', title: 'A', dueDay: null, hasIssue: false },
    ]);

    const outcome = await service.handleToolCall('propose_delete_tasks', {
      taskIds: ['t1', 'missing'],
      reason: '清理过期',
    });

    expect(outcome.kind).toBe('pending');
    if (outcome.kind === 'pending' && outcome.action.type === 'delete_tasks') {
      expect(outcome.action.taskIds).toEqual(['t1']);
    }
  });

  it('expands partial taskIds to full last query snapshot', async () => {
    sessionService.setLastQuerySnapshot({
      filter: 'done',
      queriedAt: Date.now(),
      result: {
        count: 3,
        taskIds: ['t1', 't2', 't3'],
        samples: [],
        truncated: false,
      },
    });
    queryService.resolveTaskIds.and.callFake(async (ids: string[]) =>
      ids.map((id) => ({ id, title: id, dueDay: null, hasIssue: false })),
    );

    const outcome = await service.handleToolCall('propose_delete_tasks', {
      taskIds: ['t1', 't2'],
      reason: '清理已完成',
    });

    expect(outcome.kind).toBe('pending');
    if (outcome.kind === 'pending' && outcome.action.type === 'delete_tasks') {
      expect(outcome.action.taskIds).toEqual(['t1', 't2', 't3']);
    }
  });

  it('useLastQuery resolves all ids from snapshot', async () => {
    sessionService.setLastQuerySnapshot({
      filter: 'done',
      queriedAt: Date.now(),
      result: {
        count: 2,
        taskIds: ['t1', 't2'],
        samples: [],
        truncated: false,
      },
    });
    queryService.resolveTaskIds.and.callFake(async (ids: string[]) =>
      ids.map((id) => ({ id, title: id, dueDay: null, hasIssue: false })),
    );

    const outcome = await service.handleToolCall('propose_delete_tasks', {
      useLastQuery: true,
      reason: '清理已完成',
    });

    expect(outcome.kind).toBe('pending');
    if (outcome.kind === 'pending' && outcome.action.type === 'delete_tasks') {
      expect(outcome.action.taskIds).toEqual(['t1', 't2']);
    }
  });

  it('propose_archive_tasks returns archive pending action', async () => {
    queryService.resolveTaskIds.and.resolveTo([
      { id: 't1', title: 'A', dueDay: null, hasIssue: false },
    ]);

    const outcome = await service.handleToolCall('propose_archive_tasks', {
      taskIds: ['t1'],
      reason: '清理已完成',
    });

    expect(outcome.kind).toBe('pending');
    if (outcome.kind === 'pending') {
      expect(outcome.action.type).toBe('archive_tasks');
    }
  });

  it('get_day_summary delegates to day summary service', async () => {
    daySummaryService.getSummary.and.resolveTo({
      date: '2025-06-01',
      tasksWorkedOn: 3,
      tasksCompleted: 2,
      tasksIncomplete: 1,
      timeSpentMinutes: 120,
      sampleWorkedOn: [],
      sampleIncompleteTitles: [],
    });

    const outcome = await service.handleToolCall('get_day_summary', { day: 'yesterday' });

    expect(outcome.kind).toBe('result');
    expect(daySummaryService.getSummary).toHaveBeenCalledWith('yesterday');
  });

  it('propose_create_tasks builds bulk create pending action', async () => {
    const outcome = await service.handleToolCall('propose_create_tasks', {
      reason: '30天阅读计划',
      projectHint: '阅读',
      tasks: [
        { title: '第1章', dueDay: '2025-06-02', estimateMinutes: 30 },
        { title: '第2章', dueDay: '2025-06-03', estimateMinutes: 30 },
      ],
    });

    expect(outcome.kind).toBe('pending');
    if (outcome.kind === 'pending' && outcome.action.type === 'create_tasks') {
      expect(outcome.action.tasks.length).toBe(2);
      expect(outcome.action.previewItems[0].title).toBe('第1章');
    }
  });
});
