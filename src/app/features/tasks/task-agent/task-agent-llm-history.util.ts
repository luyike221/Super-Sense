import { AIMessage, BaseMessage, ToolMessage } from '@langchain/core/messages';

export type TaskAgentToolCompletionStatus = 'confirmed' | 'cancelled' | 'superseded';

export interface TaskAgentToolCallRef {
  id?: string;
  name: string;
  args: unknown;
}

const parseToolMessageStatus = (content: unknown): string | null => {
  if (typeof content !== 'string') {
    return null;
  }
  try {
    const parsed = JSON.parse(content) as { status?: string };
    return typeof parsed.status === 'string' ? parsed.status : null;
  } catch {
    return null;
  }
};

export const isAwaitingConfirmationToolMessage = (message: ToolMessage): boolean =>
  parseToolMessageStatus(message.content) === 'awaiting_user_confirmation';

export const extractToolCallsFromAssistant = (
  message: AIMessage,
): TaskAgentToolCallRef[] => {
  const directCalls = message.tool_calls ?? [];
  if (directCalls.length > 0) {
    return directCalls.map((call) => ({
      id: call.id,
      name: call.name,
      args: call.args,
    }));
  }

  const rawCalls = message.additional_kwargs?.tool_calls;
  if (!Array.isArray(rawCalls)) {
    return [];
  }

  const parsed: TaskAgentToolCallRef[] = [];
  for (let index = 0; index < rawCalls.length; index++) {
    const call = rawCalls[index];
    if (!call || typeof call !== 'object') {
      continue;
    }
    const record = call as Record<string, unknown>;
    const fn =
      record.function && typeof record.function === 'object'
        ? (record.function as Record<string, unknown>)
        : null;
    const name =
      typeof record.name === 'string'
        ? record.name
        : typeof fn?.name === 'string'
          ? fn.name
          : `tool_${index}`;
    const id = typeof record.id === 'string' ? record.id : undefined;
    let args: unknown = {};
    if (typeof fn?.arguments === 'string') {
      try {
        args = JSON.parse(fn.arguments);
      } catch {
        args = fn.arguments;
      }
    } else if (record.args != null) {
      args = record.args;
    }
    parsed.push({ id, name, args });
  }
  return parsed;
};

export const resolveToolCallId = (
  toolCall: TaskAgentToolCallRef,
  index: number,
): string => {
  if (toolCall.id) {
    return toolCall.id;
  }
  return `call_${toolCall.name}_${index}`;
};

/** 补全缺失的 tool 回复，避免下一轮 invoke 触发 400 */
export const repairLlmMessageHistory = (messages: BaseMessage[]): BaseMessage[] => {
  const repaired: BaseMessage[] = [];

  for (let index = 0; index < messages.length; index++) {
    const message = messages[index];

    if (!(message instanceof AIMessage)) {
      repaired.push(message);
      continue;
    }

    const toolCalls = extractToolCallsFromAssistant(message);
    if (toolCalls.length === 0) {
      repaired.push(message);
      continue;
    }

    repaired.push(message);

    const expectedIds = toolCalls.map((call, callIndex) =>
      resolveToolCallId(call, callIndex),
    );
    const responded = new Map<string, ToolMessage>();

    let scanIndex = index + 1;
    while (scanIndex < messages.length && messages[scanIndex] instanceof ToolMessage) {
      const toolMessage = messages[scanIndex] as ToolMessage;
      responded.set(toolMessage.tool_call_id, toolMessage);
      scanIndex++;
    }

    for (const id of expectedIds) {
      if (responded.has(id)) {
        repaired.push(responded.get(id)!);
        continue;
      }
      repaired.push(
        new ToolMessage({
          tool_call_id: id,
          content: JSON.stringify({
            status: 'repaired',
            reason: 'missing_tool_response',
          }),
        }),
      );
    }

    index = scanIndex - 1;
  }

  return repaired;
};

/** 用户确认/取消/改口后，把 awaiting 的 tool 结果补全并收敛 assistant 回复 */
export const finalizePendingToolInteraction = (
  messages: BaseMessage[],
  assistantText: string,
  status: TaskAgentToolCompletionStatus,
): BaseMessage[] => {
  const next = messages.map((message) => {
    if (message instanceof ToolMessage && isAwaitingConfirmationToolMessage(message)) {
      return new ToolMessage({
        tool_call_id: message.tool_call_id,
        content: JSON.stringify({ status, message: assistantText }),
      });
    }
    return message;
  });

  const last = next[next.length - 1];
  if (last instanceof AIMessage && !extractToolCallsFromAssistant(last).length) {
    next[next.length - 1] = new AIMessage(assistantText);
    return next;
  }

  if (last instanceof ToolMessage) {
    next.push(new AIMessage(assistantText));
  }

  return next;
};
