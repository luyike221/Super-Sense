import { TestBed } from '@angular/core/testing';
import { provideMockStore, MockStore } from '@ngrx/store/testing';
import { Task } from '../task.model';
import { TaskAgentQueryService } from './task-agent-query.service';
import {
  selectAllTasksInActiveProjects,
  selectUndoneOverdue,
} from '../store/task.selectors';

const createTask = (overrides: Partial<Task> = {}): Task =>
  ({
    id: 't1',
    title: 'Test task',
    isDone: false,
    dueDay: '2020-01-01',
    subTaskIds: [],
    parentId: undefined,
    ...overrides,
  }) as Task;

describe('TaskAgentQueryService', () => {
  let service: TaskAgentQueryService;
  let store: MockStore;

  beforeEach(() => {
    TestBed.configureTestingModule({
      providers: [TaskAgentQueryService, provideMockStore()],
    });
    service = TestBed.inject(TaskAgentQueryService);
    store = TestBed.inject(MockStore);
  });

  it('query overdue returns undone overdue top-level tasks', async () => {
    const parent = createTask({ id: 'p1', title: 'Parent', dueDay: '2020-01-01' });
    const child = createTask({
      id: 'c1',
      title: 'Child',
      parentId: 'p1',
      dueDay: '2020-01-01',
    });
    store.overrideSelector(selectUndoneOverdue, [parent, child]);

    const result = await service.query({ filter: 'overdue' });

    expect(result.count).toBe(1);
    expect(result.taskIds).toEqual(['p1']);
    expect(result.samples[0].title).toBe('Parent');
  });

  it('resolveTaskIds filters unknown ids', async () => {
    const task = createTask({ id: 'known', title: 'Known' });
    store.overrideSelector(selectAllTasksInActiveProjects, [task]);

    const previews = await service.resolveTaskIds(['known', 'missing']);

    expect(previews.length).toBe(1);
    expect(previews[0].id).toBe('known');
  });

  it('filters by title_contains', async () => {
    store.overrideSelector(selectAllTasksInActiveProjects, [
      createTask({ id: 'a', title: 'Read book' }),
      createTask({ id: 'b', title: 'Run' }),
    ]);

    const result = await service.query({
      filter: 'title_contains',
      titleContains: 'book',
    });

    expect(result.count).toBe(1);
    expect(result.taskIds).toEqual(['a']);
  });
});
