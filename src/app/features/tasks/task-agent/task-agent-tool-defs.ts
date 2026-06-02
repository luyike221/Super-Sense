import { DynamicStructuredTool, tool } from '@langchain/core/tools';
import { z } from 'zod';

const queryTasksSchema = z.object({
  filter: z
    .enum([
      'overdue',
      'overdue_deadline',
      'done',
      'incomplete',
      'in_project',
      'title_contains',
    ])
    .describe(
      'overdue=未完成且 due 已过期; overdue_deadline=deadline 过期; done=已完成; incomplete=全部未完成; in_project=指定项目; title_contains=标题包含关键词',
    ),
  projectName: z.string().nullable().optional().describe('filter=in_project 时的项目名'),
  titleContains: z
    .string()
    .nullable()
    .optional()
    .describe('filter=title_contains 时的关键词'),
  limit: z.number().optional().describe('最多返回任务数，默认 50'),
});

const proposeDeleteTasksSchema = z
  .object({
    taskIds: z
      .array(z.string())
      .optional()
      .describe('少量任务时使用；批量删除请设 useLastQuery: true'),
    useLastQuery: z
      .boolean()
      .optional()
      .describe('为 true 时使用最近一次 query_tasks 的全部 taskIds（批量删除必选）'),
    reason: z.string().describe('向用户解释为何删除这些任务，中文简短说明'),
  })
  .refine((data) => data.useLastQuery === true || (data.taskIds?.length ?? 0) > 0, {
    message: '必须提供 taskIds 或 useLastQuery: true',
  });

const proposeArchiveTasksSchema = z
  .object({
    taskIds: z
      .array(z.string())
      .optional()
      .describe('少量任务时使用；批量归档请设 useLastQuery: true'),
    useLastQuery: z
      .boolean()
      .optional()
      .describe('为 true 时使用最近一次 query_tasks 的全部 taskIds（批量归档必选）'),
    reason: z.string().describe('向用户解释为何归档这些任务，中文简短说明'),
  })
  .refine((data) => data.useLastQuery === true || (data.taskIds?.length ?? 0) > 0, {
    message: '必须提供 taskIds 或 useLastQuery: true',
  });

export const createTaskItemSchema = z.object({
  title: z.string().describe('任务标题'),
  startTime: z.string().nullable().optional().describe('开始时间 HH:mm，无则 null'),
  estimateMinutes: z.number().nullable().optional().describe('预估分钟数'),
  priorityTag: z.enum(['important', 'urgent', 'none']).optional(),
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
    .optional(),
  projectHint: z.string().nullable().optional(),
  dueDay: z.string().nullable().optional().describe('YYYY-MM-DD'),
});

const proposeCreateTaskSchema = createTaskItemSchema.extend({
  reason: z.string().describe('向用户解释该任务，中文简短说明'),
});

const proposeCreateTasksSchema = z.object({
  projectHint: z
    .string()
    .nullable()
    .optional()
    .describe('默认项目名（可被各任务项覆盖）'),
  reason: z.string().describe('向用户解释该批量计划，中文简短说明'),
  tasks: z
    .array(createTaskItemSchema)
    .min(1)
    .max(50)
    .describe('批量任务列表，如阅读计划、周计划拆解'),
});

const getDaySummarySchema = z.object({
  day: z
    .union([z.enum(['today', 'yesterday']), z.string().regex(/^\d{4}-\d{2}-\d{2}$/)])
    .describe('today、yesterday 或 YYYY-MM-DD'),
});

const listProjectsSchema = z.object({});

const getTodayContextSchema = z.object({});

/** LangChain bindTools 用；实际执行由 TaskAgentToolsService.handleToolCall 负责 */
export const createTaskAgentLangChainTools = (): DynamicStructuredTool[] => [
  tool(async () => '', {
    name: 'query_tasks',
    description:
      '按条件查询任务，返回 count、taskIds 与 samples。删除/归档前必须先调用此工具确认范围。',
    schema: queryTasksSchema,
  }),
  tool(async () => '', {
    name: 'get_day_summary',
    description:
      '获取指定日期的任务完成情况摘要（耗时、完成数、未完成样本）。用于分析昨天/今天的 productivity，只读。',
    schema: getDaySummarySchema,
  }),
  tool(async () => '', {
    name: 'list_projects',
    description: '列出未归档项目名称，用于匹配 in_project 过滤或创建任务时指定项目。',
    schema: listProjectsSchema,
  }),
  tool(async () => '', {
    name: 'get_today_context',
    description: '获取当前逻辑日期与星期，用于解析今天/明天等相对日期。',
    schema: getTodayContextSchema,
  }),
  tool(async () => '', {
    name: 'propose_delete_tasks',
    description:
      '提议永久删除任务。不会立即执行，需用户确认。批量删除 query_tasks 结果时必须 useLastQuery: true，不要只传部分 taskIds。',
    schema: proposeDeleteTasksSchema,
  }),
  tool(async () => '', {
    name: 'propose_archive_tasks',
    description:
      '提议归档任务（移入 archive，非永久删除）。不会立即执行，需用户确认。批量归档 query_tasks 结果时必须 useLastQuery: true。',
    schema: proposeArchiveTasksSchema,
  }),
  tool(async () => '', {
    name: 'propose_create_task',
    description: '提议创建单个任务。不会立即执行，需用户确认后创建。',
    schema: proposeCreateTaskSchema,
  }),
  tool(async () => '', {
    name: 'propose_create_tasks',
    description:
      '提议批量创建任务（如阅读计划、周计划）。不会立即执行，需用户确认。最多 50 个。',
    schema: proposeCreateTasksSchema,
  }),
];

export type QueryTasksToolInput = z.infer<typeof queryTasksSchema>;
export type ProposeDeleteTasksToolInput = z.infer<typeof proposeDeleteTasksSchema>;
export type ProposeArchiveTasksToolInput = z.infer<typeof proposeArchiveTasksSchema>;
export type ProposeCreateTaskToolInput = z.infer<typeof proposeCreateTaskSchema>;
export type ProposeCreateTasksToolInput = z.infer<typeof proposeCreateTasksSchema>;
export type GetDaySummaryToolInput = z.infer<typeof getDaySummarySchema>;

export const TASK_AGENT_WRITE_TOOL_NAMES = new Set([
  'propose_delete_tasks',
  'propose_archive_tasks',
  'propose_create_task',
  'propose_create_tasks',
]);

export const TASK_AGENT_MAX_TURNS = 10;
