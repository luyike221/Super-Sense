import { TestBed } from '@angular/core/testing';
import { MockStore, provideMockStore } from '@ngrx/store/testing';
import { DateService } from '../../../core/date/date.service';
import { TaskArchiveService } from '../../archive/task-archive.service';
import { Task } from '../task.model';
import { TaskAgentDaySummaryService } from './task-agent-day-summary.service';
import { selectAllTasksInActiveProjects } from '../store/task.selectors';

const createTask = (overrides: Partial<Task> = {}): Task =>
  ({
    id: 't1',
    title: 'Task A',
    isDone: false,
    subTaskIds: [],
    timeSpentOnDay: {},
    ...overrides,
  }) as Task;

describe('TaskAgentDaySummaryService', () => {
  let service: TaskAgentDaySummaryService;
  let store: MockStore;
  let archiveService: jasmine.SpyObj<TaskArchiveService>;

  beforeEach(() => {
    archiveService = jasmine.createSpyObj('TaskArchiveService', ['load']);
    archiveService.load.and.resolveTo({ ids: [], entities: {} });

    TestBed.configureTestingModule({
      providers: [
        TaskAgentDaySummaryService,
        provideMockStore(),
        {
          provide: DateService,
          useValue: {
            todayStr: () => '2025-06-02',
            getLogicalTodayDate: () => new Date('2025-06-02T12:00:00'),
            getStartOfNextDayDiffMs: () => 0,
          },
        },
        { provide: TaskArchiveService, useValue: archiveService },
      ],
    });
    service = TestBed.inject(TaskAgentDaySummaryService);
    store = TestBed.inject(MockStore);
  });

  it('resolveDayStr returns yesterday', () => {
    expect(service.resolveDayStr('yesterday')).toBe('2025-06-01');
  });

  it('summarizes worked-on and completed tasks for a day', async () => {
    store.overrideSelector(selectAllTasksInActiveProjects, [
      createTask({
        id: 'done',
        title: 'Done task',
        isDone: true,
        doneOn: new Date('2025-06-01T18:00:00').getTime(),
        timeSpentOnDay: { '2025-06-01': 3600000 },
      }),
      createTask({
        id: 'open',
        title: 'Open task',
        timeSpentOnDay: { '2025-06-01': 1800000 },
      }),
    ]);

    const summary = await service.getSummary('2025-06-01');

    expect(summary.date).toBe('2025-06-01');
    expect(summary.tasksWorkedOn).toBe(2);
    expect(summary.tasksCompleted).toBe(1);
    expect(summary.tasksIncomplete).toBe(1);
    expect(summary.timeSpentMinutes).toBe(90);
  });
});
