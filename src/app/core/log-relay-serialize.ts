const MAX_RELAY_DETAIL_LENGTH = 800;

const BLOCKED_PAYLOAD_KEYS = new Set([
  'title',
  'notes',
  'name',
  'description',
  'message',
  'text',
  'content',
  'body',
  'html',
  'markdown',
  'search',
  'query',
  'token',
  'password',
  'secret',
]);

const isSafeShallowKey = (key: string): boolean => {
  if (BLOCKED_PAYLOAD_KEYS.has(key)) {
    return false;
  }
  if (key === 'type' || key === 'id' || key === 'meta') {
    return true;
  }
  if (/Ids$/.test(key) || /Id$/.test(key)) {
    return true;
  }
  if (/^(is|has|was|can)[A-Z]/.test(key)) {
    return true;
  }
  if (/^(opType|entityType|duration|estimate|level|status|count|nr|index)$/i.test(key)) {
    return true;
  }
  return false;
};

const sanitizeValue = (value: unknown, depth: number): unknown => {
  if (value === null || value === undefined) {
    return value;
  }
  if (depth > 4) {
    return '[max-depth]';
  }
  if (typeof value === 'string') {
    return value.length > 80 ? `${value.slice(0, 80)}…` : value;
  }
  if (typeof value === 'number' || typeof value === 'boolean') {
    return value;
  }
  if (value instanceof Error) {
    return { name: value.name, message: value.message };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((v) => sanitizeValue(v, depth + 1));
  }
  if (typeof value === 'object') {
    const obj = value as Record<string, unknown>;
    if ('id' in obj && typeof obj.id === 'string' && Object.keys(obj).length > 3) {
      return { id: obj.id };
    }
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(obj)) {
      if (!isSafeShallowKey(k)) {
        continue;
      }
      out[k] = sanitizeValue(v, depth + 1);
    }
    return Object.keys(out).length > 0 ? out : '[redacted-object]';
  }
  return String(value);
};

/** 将 Log 的附加参数序列化为可进终端的一行/JSON（不含已知用户内容字段） */
export const serializeLogArgsForRelay = (args: unknown[]): string | undefined => {
  if (args.length === 0) {
    return undefined;
  }

  const tail =
    args.length === 1 && typeof args[0] === 'string' ? [] : args.length === 1 ? args : args.slice(1);

  const toSerialize = tail.length > 0 ? tail : args.length === 1 && typeof args[0] === 'object' ? args : [];

  if (toSerialize.length === 0) {
    return undefined;
  }

  try {
    const sanitized = toSerialize.map((a) => sanitizeValue(a, 0));
    const raw = JSON.stringify(sanitized.length === 1 ? sanitized[0] : sanitized);
    return raw.length > MAX_RELAY_DETAIL_LENGTH
      ? raw.slice(0, MAX_RELAY_DETAIL_LENGTH) + '…'
      : raw;
  } catch {
    return String(toSerialize[0]).slice(0, MAX_RELAY_DETAIL_LENGTH);
  }
};

/** 开发用：从 NgRx action 提取可安全打印的载荷（仅 id / meta / 标志位） */
export const formatActionForDevRelay = (action: {
  type: string;
  [key: string]: unknown;
}): Record<string, unknown> => {
  const out: Record<string, unknown> = { type: action.type };
  for (const [key, value] of Object.entries(action)) {
    if (key === 'type') {
      continue;
    }
    if (!isSafeShallowKey(key)) {
      continue;
    }
    out[key] = sanitizeValue(value, 0);
  }
  return out;
};
