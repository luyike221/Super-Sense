import { buildTaskAgentResultFromCreateInput, resolveProjectIdByHint } from './task-agent-create.util';

describe('task-agent-create.util', () => {
  it('buildTaskAgentResultFromCreateInput maps fields', () => {
    const result = buildTaskAgentResultFromCreateInput({
      title: ' 读书 ',
      estimateMinutes: 30,
      priorityTag: 'important',
      dueDay: '2025-06-02',
      projectHint: '阅读',
    });

    expect(result.title).toBe('读书');
    expect(result.estimateMs).toBe(30 * 60 * 1000);
    expect(result.tagIds).toEqual(['EM_IMPORTANT']);
    expect(result.dueDay).toBe('2025-06-02');
    expect(result.projectId).toBe('阅读');
  });

  it('resolveProjectIdByHint matches case-insensitively', () => {
    const id = resolveProjectIdByHint('阅读', [
      { id: 'p1', title: '阅读' },
      { id: 'p2', title: '工作' },
    ]);
    expect(id).toBe('p1');
  });
});
