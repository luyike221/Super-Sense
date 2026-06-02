import { AIMessage, HumanMessage, ToolMessage } from '@langchain/core/messages';
import {
  finalizePendingToolInteraction,
  repairLlmMessageHistory,
} from './task-agent-llm-history.util';

describe('task-agent-llm-history.util', () => {
  it('repairs missing tool responses after assistant tool_calls', () => {
    const messages = [
      new HumanMessage('delete done tasks'),
      new AIMessage({
        content: '',
        tool_calls: [
          { id: 'call_a', name: 'query_tasks', args: { filter: 'done' } },
          { id: 'call_b', name: 'propose_delete_tasks', args: { taskIds: ['t1'] } },
        ],
      }),
      new ToolMessage({
        tool_call_id: 'call_a',
        content: '{"count":1}',
      }),
    ];

    const repaired = repairLlmMessageHistory(messages);
    expect(repaired.length).toBe(4);
    expect(repaired[3]).toBeInstanceOf(ToolMessage);
    expect((repaired[3] as ToolMessage).tool_call_id).toBe('call_b');
  });

  it('finalizes awaiting tool message on confirm', () => {
    const messages = [
      new AIMessage({
        content: '',
        tool_calls: [{ id: 'call_1', name: 'propose_delete_tasks', args: {} }],
      }),
      new ToolMessage({
        tool_call_id: 'call_1',
        content: JSON.stringify({ status: 'awaiting_user_confirmation' }),
      }),
      new AIMessage('请确认删除 2 个任务'),
    ];

    const finalized = finalizePendingToolInteraction(
      messages,
      '已删除 2 个任务。',
      'confirmed',
    );

    const toolMessage = finalized[1] as ToolMessage;
    expect(JSON.parse(String(toolMessage.content)).status).toBe('confirmed');
    expect(finalized[2]).toBeInstanceOf(AIMessage);
    expect((finalized[2] as AIMessage).content).toBe('已删除 2 个任务。');
  });
});
