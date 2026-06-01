import type { WebContents } from 'electron';
import { log } from 'electron-log/main';

const CONSOLE_LEVELS = ['verbose', 'info', 'warning', 'error'] as const;

type ConsoleMessageDetails = {
  level?: number;
  message?: string;
  lineNumber?: number;
  sourceId?: string;
};

const isConsoleMessageDetails = (value: unknown): value is ConsoleMessageDetails =>
  typeof value === 'object' && value !== null && 'message' in value;

/** 开发模式下将渲染进程 console 转发到启动 Electron 的终端 */
export const attachRendererConsoleToTerminal = (
  webContents: WebContents,
  winLabel = 'renderer',
): void => {
  webContents.on('console-message', (_event, levelOrDetails, message, line) => {
    if (isConsoleMessageDetails(levelOrDetails)) {
      const lvl = levelOrDetails.level ?? 1;
      const lvlLabel = CONSOLE_LEVELS[lvl] ?? String(lvl);
      const loc =
        levelOrDetails.lineNumber != null ? `:${levelOrDetails.lineNumber}` : '';
      log(`[SP:${winLabel}:${lvlLabel}]`, levelOrDetails.message, loc);
      return;
    }

    const lvl = typeof levelOrDetails === 'number' ? levelOrDetails : 1;
    const lvlLabel = CONSOLE_LEVELS[lvl] ?? String(lvl);
    const loc = line != null ? `:${line}` : '';
    log(`[SP:${winLabel}:${lvlLabel}]`, message ?? '', loc);
  });
};
