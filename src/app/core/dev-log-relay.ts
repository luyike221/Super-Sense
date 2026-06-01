import { environment } from '../../environments/environment';

/** 与 tools/dev-log-relay.mjs 默认端口一致 */
const DEFAULT_DEV_LOG_RELAY_PORT = 9876;

export interface DevLogRelayPayload {
  time: string;
  lvl: string;
  ctx: string;
  msg: string;
  /** 脱敏后的附加参数 JSON（开发调试用） */
  detail?: string;
}

let relayEnabled = !environment.production;

/** 关闭向终端中继（例如未启动 dev-log-relay 且不想产生 failed fetch） */
export const setDevLogRelayEnabled = (enabled: boolean): void => {
  relayEnabled = enabled;
};

/**
 * 将 Log 条目 POST 到本机 dev-log-relay，在运行 startFrontend:log 的终端打印。
 * 仅开发构建；生产环境 no-op。
 */
export const relayDevLogToTerminal = (entry: DevLogRelayPayload): void => {
  if (environment.production || !relayEnabled) {
    return;
  }

  const url = `http://127.0.0.1:${DEFAULT_DEV_LOG_RELAY_PORT}/log`;

  fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(entry),
    keepalive: true,
  }).catch(() => {
    // 未启动 relay 时静默失败
  });
};
