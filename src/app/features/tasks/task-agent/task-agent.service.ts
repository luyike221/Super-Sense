import { Injectable, inject } from '@angular/core';
import { ChatOpenAI } from '@langchain/openai';
import { z } from 'zod';
import { GlobalConfigService } from '../../config/global-config.service';
import { TaskAgentResult } from './task-agent.model';
import { RepeatQuickSetting } from '../../task-repeat-cfg/task-repeat-cfg.model';
import { Log } from '../../../core/log';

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

type LLMTaskAgentResult = z.infer<typeof taskAgentResultSchema>;

/** 模型偶发使用 time/repeat/estimate 等别名时的兜底映射 */
const normalizeRawTaskAgentPayload = (raw: unknown): unknown => {
  if (!raw || typeof raw !== 'object') {
    return raw;
  }
  const o = raw as Record<string, unknown>;
  const repeat = o.repeatQuickSetting ?? o.repeat ?? o.repeatSetting ?? 'none';
  const priority = o.priorityTag ?? o.priority ?? 'none';
  return {
    title: typeof o.title === 'string' ? o.title : '',
    startTime: o.startTime ?? o.time ?? null,
    estimateMinutes: o.estimateMinutes ?? o.estimate ?? null,
    priorityTag: priority,
    repeatQuickSetting: repeat,
    projectHint: o.projectHint ?? o.project ?? null,
    dueDay: o.dueDay ?? o.date ?? null,
  };
};

const parseTaskAgentPayload = (raw: unknown): LLMTaskAgentResult => {
  const normalized = normalizeRawTaskAgentPayload(raw);
  const parsed = taskAgentResultSchema.safeParse(normalized);
  if (parsed.success) {
    return parsed.data;
  }
  throw new Error('AI 返回格式无法解析，请换种说法重试');
};

const extractTextFromLlmMessage = (message: unknown): string | null => {
  if (!message || typeof message !== 'object') {
    return null;
  }
  const content = (message as { content?: unknown }).content;
  if (typeof content === 'string') {
    return content;
  }
  if (Array.isArray(content)) {
    const parts = content
      .map((block) => {
        if (block && typeof block === 'object' && 'text' in block) {
          return String((block as { text: unknown }).text);
        }
        return '';
      })
      .filter(Boolean);
    return parts.length > 0 ? parts.join('') : null;
  }
  return null;
};

const buildSystemPrompt = (): string => {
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

@Injectable({ providedIn: 'root' })
export class TaskAgentService {
  private _globalConfigService = inject(GlobalConfigService);
  private _model: ChatOpenAI | null = null;
  private _modelKey = '';

  /** 供 Agent orchestrator 使用（tool calling） */
  getChatModel(): ChatOpenAI {
    return this._getModel();
  }

  private _getModel(): ChatOpenAI {
    const cfg = this._globalConfigService.cfg()?.taskAgent;
    if (!cfg?.apiKey) {
      throw new Error('请先在设置中配置 AI API Key');
    }

    const modelKey = cfg.model || 'deepseek-v4-flash';
    if (!this._model || this._modelKey !== modelKey) {
      this._model = new ChatOpenAI({
        apiKey: cfg.apiKey,
        model: modelKey,
        temperature: 0,
        maxTokens: 512,
        configuration: {
          baseURL: cfg.baseUrl || 'https://api.deepseek.com',
        },
      });
      this._modelKey = modelKey;
    }
    return this._model;
  }

  async process(input: string): Promise<TaskAgentResult> {
    const model = this._getModel();
    // DeepSeek 仅支持 json_object，不支持 LangChain 默认的 json_schema
    const structuredModel = model.withStructuredOutput(taskAgentResultSchema, {
      method: 'jsonMode',
      includeRaw: true,
    });

    let result: LLMTaskAgentResult;
    try {
      const response = await structuredModel.invoke([
        { role: 'system', content: buildSystemPrompt() },
        { role: 'user', content: input },
      ]);

      if (response.parsed) {
        result = response.parsed;
      } else {
        const text = extractTextFromLlmMessage(response.raw);
        if (!text) {
          throw new Error('AI 返回为空，请重试');
        }
        result = parseTaskAgentPayload(JSON.parse(text));
      }
    } catch (err: unknown) {
      const message = err instanceof Error ? err.message : String(err);
      Log.err('TaskAgent API failed', { message });
      if (err instanceof Error && message.includes('Failed to parse')) {
        throw new Error('AI 返回格式无法解析，请换种说法重试');
      }
      throw err;
    }

    const tagIds: string[] = [];
    if (result.priorityTag === 'important') {
      tagIds.push('EM_IMPORTANT');
    } else if (result.priorityTag === 'urgent') {
      tagIds.push('EM_URGENT');
    }

    const repeatQuickSetting: RepeatQuickSetting | null =
      result.repeatQuickSetting === 'none' ? null : result.repeatQuickSetting;

    const estimateMs =
      result.estimateMinutes != null ? result.estimateMinutes * 60 * 1000 : null;

    Log.log({
      taskAgentOk: true,
      hasStartTime: result.startTime != null,
      hasEstimate: result.estimateMinutes != null,
      hasDueDay: result.dueDay != null,
    });

    return {
      title: result.title,
      startTime: result.startTime,
      estimateMs,
      tagIds,
      repeatQuickSetting,
      projectId: result.projectHint,
      dueDay: result.dueDay,
    };
  }

  /** 检查 Agent 是否已配置 */
  isConfigured(): boolean {
    const cfg = this._globalConfigService.cfg()?.taskAgent;
    return !!(cfg?.isEnabled && cfg?.apiKey);
  }
}
