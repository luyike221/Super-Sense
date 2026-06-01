/**
 * 任务规划范围：区分「项目内规划沙箱」与「全局执行」。
 *
 * - Project：仅在项目 Tab（任务/规划表/计划/工作日志）内可见，不影响 Today/全局规划表/全局计划。
 * - Global：参与全局执行流（Today、全局 Planner、全局 Schedule 等）。
 *
 * 未设置 planningScope 的历史任务视为 Global，保证向后兼容。
 */
export enum TaskPlanningScope {
  Global = 'global',
  Project = 'project',
}

export type LocalPlannerDays = Readonly<Record<string, readonly string[]>>;
