# Task Agent DeepSeek 独立 Demo

验证 Super Productivity 中 `TaskAgentService` 的调用方式是否正确，**不依赖 Angular 或项目源码**。

## 与项目的一致性

本 demo 复现 `src/app/features/tasks/task-agent/task-agent.service.ts` 中的：

- `ChatOpenAI` + `configuration.baseURL: https://api.deepseek.com`
- `model: deepseek-v4-flash`、`temperature: 0`
- `withStructuredOutput(schema, { method: 'jsonMode' })`
- 相同的 Zod schema 与 system prompt

## 运行

```bash
cd demo/task-agent-deepseek
cp .env.example .env
# 编辑 .env，填入 DEEPSEEK_API_KEY
npm install
npm start
```

可选：对比默认 `json_schema`（会失败）与项目使用的 `jsonMode`：

```bash
npm run compare
```

## 成功输出

- **理想情况**：`✅ 调用成功（API + Zod）`，并打印符合 schema 的 JSON。
- **同样算验证通过**：`✅ DeepSeek API 调用成功` + 原始 JSON —— 表示 `jsonMode` 请求正确，仅模型返回字段名与 Zod 不一致（与官方 JSON Mode「不保证 schema」一致）。

`npm run compare` 会额外证明：默认 `json_schema` 会得到 `400 response_format type is unavailable`，而 `jsonMode` 不会。

## 说明

- 仅读取 **本目录** 的 `.env`，不会加载项目根目录配置。
- 需要可访问 DeepSeek API 的网络环境。
