#!/usr/bin/env node
/**
 * 开发用：接收浏览器 Log.relay 的 POST，打印到启动本脚本的终端。
 * 默认 http://127.0.0.1:9876/log ，端口可用 SP_DEV_LOG_PORT 覆盖。
 */
import http from 'node:http';

const PORT = Number(process.env.SP_DEV_LOG_PORT || 9876);
const HOST = '127.0.0.1';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type',
};

const formatLine = (entry) => {
  const ctx = entry.ctx ? `[${entry.ctx}] ` : '';
  const base = `${entry.time} [${entry.lvl}] ${ctx}${entry.msg}`;
  if (!entry.detail) {
    return base;
  }
  return `${base}\n    ↳ ${entry.detail}`;
};

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, corsHeaders);
    res.end();
    return;
  }

  if (req.method === 'POST' && req.url === '/log') {
    let body = '';
    req.on('data', (chunk) => {
      body += chunk;
    });
    req.on('end', () => {
      try {
        const entry = JSON.parse(body);
        console.log(`[SP:app] ${formatLine(entry)}`);
      } catch {
        console.log('[SP:app] (invalid json)', body.slice(0, 200));
      }
      res.writeHead(204, corsHeaders);
      res.end();
    });
    return;
  }

  res.writeHead(404, corsHeaders);
  res.end();
});

server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') {
    console.error(
      `[SP:dev-log-relay] 端口 ${PORT} 已被占用。若已在跑 npm run startFrontend:log，无需再开 relay；否则先结束占用进程或换端口：SP_DEV_LOG_PORT=9880 npm run dev:log-relay`,
    );
    process.exit(1);
  }
  throw err;
});

server.listen(PORT, HOST, () => {
  console.log(`[SP:dev-log-relay] http://${HOST}:${PORT}/log (Ctrl+C 退出)`);
});
