import { TaskCopy } from './task.model';
import { TaskPlanningScope } from './task-planning-scope.model';

/** 是否为项目内规划沙箱任务（不参与全局执行流） */
export const isProjectPlanningTask = (
  task: Pick<TaskCopy, 'planningScope'> | null | undefined,
): boolean => task?.planningScope === TaskPlanningScope.Project;

/** 是否参与全局执行（Today / 全局 Planner / 全局 Schedule） */
export const isGlobalExecutionTask = (
  task: Pick<TaskCopy, 'planningScope'> | null | undefined,
): boolean => !task?.planningScope || task.planningScope === TaskPlanningScope.Global;

/** 全局专用路由（不含项目内嵌套路由） */
export const isGlobalSpecialPlanningRoute = (url: string): boolean => {
  const path = url.split('?')[0].replace(/\/$/, '');
  return /^\/(planner|schedule|boards)$/.test(path);
};
