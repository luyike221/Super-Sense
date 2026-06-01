import { createActionGroup, props } from '@ngrx/store';
import { Task } from '../../tasks/task.model';

/** 项目内规划专用 action（不写入全局 plannerState / TODAY） */
export const ProjectPlanningActions = createActionGroup({
  source: 'Project Planning',
  events: {
    /** 将任务排入项目内某天的规划列（仅更新 task.dueDay + project.localPlannerDays） */
    planTaskForDay: props<{
      task: Task;
      projectId: string;
      day: string;
      isAddToTop?: boolean;
    }>(),

    /** 将项目内规划任务提升为全局执行任务（后续可接 UI） */
    promoteTaskToGlobal: props<{
      taskId: string;
      /** 提升后是否排入全局某天；不传则保留原 dueDay/dueWithTime */
      planForDay?: string;
    }>(),
  },
});
