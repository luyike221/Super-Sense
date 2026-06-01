import {
  formatActionForDevRelay,
  serializeLogArgsForRelay,
} from './log-relay-serialize';

describe('log-relay-serialize', () => {
  it('should omit detail for a single string message', () => {
    expect(serializeLogArgsForRelay(['hello'])).toBeUndefined();
  });

  it('should serialize safe trailing args', () => {
    const detail = serializeLogArgsForRelay(['enqueue', { opId: 'op-1', taskId: 't1' }]);
    expect(detail).toContain('op-1');
    expect(detail).toContain('t1');
  });

  it('should strip user content fields from actions', () => {
    const detail = formatActionForDevRelay({
      type: '[Task] Add',
      task: { id: 'abc', title: 'secret title', notes: 'nope' },
      projectId: 'p1',
    });
    expect(detail).toEqual({
      type: '[Task] Add',
      task: { id: 'abc' },
      projectId: 'p1',
    });
  });
});
