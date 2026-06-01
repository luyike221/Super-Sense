#!/usr/bin/env node
/**
 * 先启动 dev-log-relay，再启动 npm run startFrontend；同一终端可见编译 + 应用 Log。
 */
import { spawn } from 'node:child_process';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = join(dirname(fileURLToPath(import.meta.url)), '..');

const relay = spawn(process.execPath, [join(root, 'tools/dev-log-relay.mjs')], {
  cwd: root,
  stdio: 'inherit',
  env: process.env,
});

const frontend = spawn('npm', ['run', 'startFrontend'], {
  cwd: root,
  stdio: 'inherit',
  shell: true,
  env: process.env,
});

let exiting = false;

const shutdown = (code = 0) => {
  if (exiting) {
    return;
  }
  exiting = true;
  relay.kill('SIGTERM');
  frontend.kill('SIGTERM');
  setTimeout(() => process.exit(code), 300);
};

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));

relay.on('exit', (code) => {
  if (!exiting && code !== 0 && code !== null) {
    shutdown(code);
  }
});

frontend.on('exit', (code) => {
  shutdown(code ?? 0);
});
