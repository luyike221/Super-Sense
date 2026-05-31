/**
 * 独立 demo：复现项目中 TaskAgentService 的 DeepSeek 调用链。
 * 不 import 项目源码，逻辑与 task-agent.service.ts 保持一致。
 *
 * 用法：
 *   cp .env.example .env   # 填入 DEEPSEEK_API_KEY
 *   npm install
 *   npm start
 */

import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { config as loadDotenv } from 'dotenv';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';

const __dirname = dirname(fileURLToPath(import.meta.url));

// 仅读取本 demo 目录下的 .env（与项目构建解耦）
loadDotenv({ path: join(__dirname, '.env') });

const apiKey = process.env.DEEPSEEK_API_KEY?.trim();
const baseUrl = process.env.DEEPSEEK_BASE_URL?.trim() || 'https://api.deepseek.com';
const modelName = process.env.DEEPSEEK_MODEL?.trim() || 'deepseek-v4-flash';

// 与 task-agent.service.ts 相同的 Zod schema
const taskAgentResultSchema = z.object({
  title: z.string().describe('Task title cleaned of all scheduling/priority noise'),
  startTime: z
    .string()
    .nullable()
    .describe('Start time in HH:mm format (24h), e.g. "09:30". null if not specified.'),
  estimateMinutes: z
    .number()
    .nullable()
    .describe('Time estimate in minutes. null if not specified.'),
  priorityTag: z
    .enum(['important', 'urgent', 'none'])
    .describe(
      'Priority: "important" for 特别重要/非常重要, "urgent" for 紧急, "none" otherwise',
    ),
  repeatQuickSetting: z
    .enum([
      'DAILY',
      'WEEKLY_CURRENT_WEEKDAY',
      'MONTHLY_CURRENT_DATE',
      'MONTHLY_FIRST_DAY',
      'MONTHLY_LAST_DAY',
      'MONDAY_TO_FRIDAY',
      'YEARLY_CURRENT_DATE',
      'none',
    ])
    .describe(
      'Repeat cycle: DAILY for 每天/每日, WEEKLY_CURRENT_WEEKDAY for 每周, MONTHLY_CURRENT_DATE for 每月, MONTHLY_LAST_DAY for 每月最后一天, MONDAY_TO_FRIDAY for 每工作日/每个工作日, YEARLY_CURRENT_DATE for 每年, "none" if not recurring',
    ),
  projectHint: z.string().nullable().describe('Project name mentioned, null if none'),
  dueDay: z
    .string()
    .nullable()
    .describe(
      'Due date in YYYY-MM-DD format if a specific date is mentioned (today/明天/后天/周X/etc.). null if not specified.',
    ),
});

const buildSystemPrompt = () => {
  const today = new Date();
  const dayNames = [
    'Sunday',
    'Monday',
    'Tuesday',
    'Wednesday',
    'Thursday',
    'Friday',
    'Saturday',
  ];
  const dayName = dayNames[today.getDay()];
  const dateStr = today.toISOString().split('T')[0];

  return `You are a task parser. Convert Chinese natural language task descriptions into structured data.

## Rules
- Extract the task title by removing time, priority, repeat, and estimate keywords
- Parse time from any format: "9:30", "9点30分", "9点半", "9点", "上午9点", "下午3点", etc.
- Parse estimates: "半小时" = 30min, "N分钟" = N min, "N小时" = N*60 min, "N个半小时" = N*30 min
- Priority: "特别重要"/"非常重要" → important, "紧急"/"很紧急" → urgent
- Repeat: "每天" → DAILY, "每周" → WEEKLY_CURRENT_WEEKDAY, "每月" → MONTHLY_CURRENT_DATE, "每工作日" → MONDAY_TO_FRIDAY, "每年" → YEARLY_CURRENT_DATE
- Project: if "+项目名" or "在项目名里" is mentioned, extract the project name
- Date: if "今天"/"明天"/"后天"/"周X"/"N月N号" etc. is mentioned without a repeating pattern, set dueDay in YYYY-MM-DD
- Current date: today is ${dateStr}, ${dayName}
- If the input mixes Chinese and English short syntax tokens (@time, #tag, +project), handle both

## JSON output (DeepSeek json_object mode)
Use exactly these keys: title, startTime, estimateMinutes, priorityTag, repeatQuickSetting, projectHint, dueDay.
Never use aliases like time, repeat, or estimate.
Use null for missing optional fields.

EXAMPLE INPUT: 每天 9点看10分钟的书
EXAMPLE JSON OUTPUT:
{
  "title": "看书",
  "startTime": "09:00",
  "estimateMinutes": 10,
  "priorityTag": "none",
  "repeatQuickSetting": "DAILY",
  "projectHint": null,
  "dueDay": null
}

Respond with a single valid JSON object only (no markdown, no explanation).`;
};

const normalizeRawTaskAgentPayload = (raw) => {
  if (!raw || typeof raw !== 'object') return raw;
  const o = raw;
  return {
    title: typeof o.title === 'string' ? o.title : '',
    startTime: o.startTime ?? o.time ?? null,
    estimateMinutes: o.estimateMinutes ?? o.estimate ?? null,
    priorityTag: o.priorityTag ?? o.priority ?? 'none',
    repeatQuickSetting: o.repeatQuickSetting ?? o.repeat ?? o.repeatSetting ?? 'none',
    projectHint: o.projectHint ?? o.project ?? null,
    dueDay: o.dueDay ?? o.date ?? null,
  };
};

const parseTaskAgentPayload = (raw) => {
  const parsed = taskAgentResultSchema.safeParse(normalizeRawTaskAgentPayload(raw));
  if (!parsed.success) throw new Error('Zod 校验失败');
  return parsed.data;
};

const extractTextFromLlmMessage = (message) => {
  if (!message || typeof message !== 'object') return null;
  const content = message.content;
  if (typeof content === 'string') return content;
  return null;
};

/** 与 TaskAgentService._getModel() 相同 */
const createModel = () =>
  new ChatOpenAI({
    apiKey,
    model: modelName,
    temperature: 0,
    maxTokens: 512,
    configuration: {
      baseURL: baseUrl,
    },
  });

/** 与 TaskAgentService.process() 相同（jsonMode + includeRaw 兜底） */
const processWithJsonMode = async (input) => {
  const model = createModel();
  const structuredModel = model.withStructuredOutput(taskAgentResultSchema, {
    method: 'jsonMode',
    includeRaw: true,
  });
  const response = await structuredModel.invoke([
    { role: 'system', content: buildSystemPrompt() },
    { role: 'user', content: input },
  ]);
  if (response.parsed) return response.parsed;
  const text = extractTextFromLlmMessage(response.raw);
  if (!text) throw new Error('AI 返回为空');
  return parseTaskAgentPayload(JSON.parse(text));
};

/** LangChain 默认 json_schema — 用于对比，说明项目为何不用默认 */
const processWithDefaultSchema = async (input) => {
  const model = createModel();
  const structuredModel = model.withStructuredOutput(taskAgentResultSchema);
  return structuredModel.invoke([
    { role: 'system', content: buildSystemPrompt() },
    { role: 'user', content: input },
  ]);
};

const formatError = (err) => {
  if (err instanceof Error) {
    return err.message;
  }
  return String(err);
};

const isResponseFormatUnavailable = (message) =>
  message.includes('response_format') && message.includes('unavailable');

/** LangChain 在模型 JSON 字段名不符合 Zod 时会抛出，但说明 API 已返回内容 */
const extractRawJsonFromParseError = (message) => {
  const match = message.match(/Failed to parse\. Text: "([\s\S]*)"\.\s*Error:/);
  if (!match) {
    return null;
  }
  try {
    return JSON.parse(
      match[1].replace(/\\n/g, '\n').replace(/\\"/g, '"').replace(/\\\\/g, '\\'),
    );
  } catch {
    return null;
  }
};

const reportApiSuccess = (rawJson) => {
  console.log('\n✅ DeepSeek API 调用成功（jsonMode / response_format: json_object）');
  console.log('   说明：未出现 400 response_format 错误，且模型返回了 JSON 文本。');
  console.log('\n模型原始 JSON：');
  console.log(JSON.stringify(rawJson, null, 2));
};

const SAMPLE_INPUT = '每天 9点看10分钟的书';

const runCompare = async () => {
  console.log('\n--- 对比：默认 json_schema vs 项目使用的 jsonMode ---\n');

  console.log('[1] 默认 withStructuredOutput()（json_schema）…');
  try {
    await processWithDefaultSchema(SAMPLE_INPUT);
    console.log('    意外成功（若 DeepSeek 日后支持 json_schema，可再评估）');
  } catch (err) {
    console.log('    失败（预期）:', formatError(err));
  }

  console.log('\n[2] withStructuredOutput(..., { method: "jsonMode" }) …');
  try {
    const result = await processWithJsonMode(SAMPLE_INPUT);
    console.log('    成功（API + Zod 均通过）');
    console.log(JSON.stringify(result, null, 2));
  } catch (err) {
    const msg = formatError(err);
    const raw = extractRawJsonFromParseError(msg);
    if (raw) {
      console.log('    API 成功，Zod 字段校验未通过（调用方式正确，prompt/schema 可再优化）');
      reportApiSuccess(raw);
    } else {
      console.log('    失败:', msg);
      process.exitCode = 1;
    }
  }
};

const runMain = async () => {
  console.log('Task Agent DeepSeek 调用验证');
  console.log('─'.repeat(48));
  console.log('baseURL:', baseUrl);
  console.log('model:  ', modelName);
  console.log('method: jsonMode（与 task-agent.service.ts 一致）');
  console.log('input:  ', SAMPLE_INPUT);
  console.log('─'.repeat(48));

  let result;
  try {
    result = await processWithJsonMode(SAMPLE_INPUT);
  } catch (err) {
    const msg = formatError(err);
    if (isResponseFormatUnavailable(msg)) {
      console.error('\n❌ 仍为 json_schema 路径，请确认 method: "jsonMode"');
      throw err;
    }
    const raw = extractRawJsonFromParseError(msg);
    if (raw) {
      reportApiSuccess(raw);
      console.log(
        '\n结论：当前项目的 **调用方式（ChatOpenAI + jsonMode）是正确的**。',
      );
      console.log(
        '若应用内仍失败，多为 Zod 校验或 prompt 未约束字段名；可运行 npm run compare 查看与默认方式的差异。',
      );
      return;
    }
    throw err;
  }

  console.log('\n✅ 调用成功（API + Zod），解析结果：\n');
  console.log(JSON.stringify(result, null, 2));

  const checks = [
    ['title 非空', !!result.title],
    ['repeatQuickSetting = DAILY', result.repeatQuickSetting === 'DAILY'],
    ['startTime = 09:00', result.startTime === '09:00'],
    ['estimateMinutes = 10', result.estimateMinutes === 10],
  ];

  console.log('\n简单断言：');
  let allOk = true;
  for (const [label, ok] of checks) {
    console.log(`  ${ok ? '✓' : '✗'} ${label}`);
    if (!ok) allOk = false;
  }

  if (!allOk) {
    console.log('\n⚠️ 部分字段与预期不完全一致，但 API 与 schema 解析已成功。');
  } else {
    console.log('\n✅ 调用方式与字段解析均符合预期。');
  }
};

const main = async () => {
  if (!apiKey) {
    console.error(
      '缺少 DEEPSEEK_API_KEY。请在本目录创建 .env（可参考 .env.example）后重试。',
    );
    process.exit(1);
  }

  const compare = process.argv.includes('--compare-json-methods');
  try {
    if (compare) {
      await runCompare();
    } else {
      await runMain();
    }
  } catch (err) {
    console.error('\n❌ 调用失败:', formatError(err));
    process.exit(1);
  }
};

main();
