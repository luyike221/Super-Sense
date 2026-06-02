import { filterPendingActionForConfirm } from './task-agent-pending-filter.util';
import { TaskAgentPendingAction } from './task-agent.model';

const deleteAction = (): TaskAgentPendingAction => ({
  type: 'delete_tasks',
  summary: 'test',
  taskIds: ['a', 'b', 'c'],
  previewItems: [
    { id: 'a', title: 'A', dueDay: null, hasIssue: false },
    { id: 'b', title: 'B', dueDay: null, hasIssue: true },
    { id: 'c', title: 'C', dueDay: null, hasIssue: false },
  ],
  issueLinkedCount: 1,
});

describe('task-agent-pending-filter.util', () => {
  it('filters delete tasks by included ids', () => {
    const result = filterPendingActionForConfirm(deleteAction(), {
      includedTaskIds: ['a', 'c'],
    });
    expect(result.type).toBe('delete_tasks');
    if (result.type === 'delete_tasks') {
      expect(result.taskIds).toEqual(['a', 'c']);
      expect(result.issueLinkedCount).toBe(0);
    }
  });

  it('throws when nothing selected for delete', () => {
    expect(() =>
      filterPendingActionForConfirm(deleteAction(), { includedTaskIds: [] }),
    ).toThrow();
  });

  it('filters bulk create by indices', () => {
    const action: TaskAgentPendingAction = {
      type: 'create_tasks',
      summary: 'plan',
      tasks: [
        {
          title: 'T1',
          startTime: null,
          estimateMs: null,
          tagIds: [],
          repeatQuickSetting: null,
          projectId: null,
          dueDay: '2025-06-01',
        },
        {
          title: 'T2',
          startTime: null,
          estimateMs: null,
          tagIds: [],
          repeatQuickSetting: null,
          projectId: null,
          dueDay: '2025-06-02',
        },
      ],
      previewItems: [
        { title: 'T1', dueDay: '2025-06-01' },
        { title: 'T2', dueDay: '2025-06-02' },
      ],
    };

    const result = filterPendingActionForConfirm(action, { includedBulkIndices: [1] });
    if (result.type === 'create_tasks') {
      expect(result.tasks.length).toBe(1);
      expect(result.tasks[0].title).toBe('T2');
    }
  });
});
