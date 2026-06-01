import { createSelector } from '@ngrx/store';
import { selectProjectFeatureState } from '../../project/store/project.selectors';
import { selectAllTasks } from '../../tasks/store/task.selectors';
import { TaskCopy } from '../../tasks/task.model';
import { isProjectPlanningTask } from '../../tasks/task-planning-scope.util';
import { PlannerDayMap } from '../../planner/planner.model';
import { Project } from '../../project/project.model';

const selectProjectEntity = (projectId: string) =>
  createSelector(
    selectProjectFeatureState,
    (state): Project | undefined => state.entities[projectId] as Project | undefined,
  );

export interface ProjectPlannerDayView {
  dayDate: string;
  tasks: TaskCopy[];
}

/** 某项目的全部沙箱规划任务 */
export const selectProjectPlanningTasks = (projectId: string) =>
  createSelector(selectAllTasks, (tasks): TaskCopy[] =>
    tasks.filter(
      (t) => t.projectId === projectId && isProjectPlanningTask(t) && !t.isDone,
    ),
  );

/** 项目内 localPlannerDays（供 Schedule 使用，解析为 TaskCopy[]） */
export const selectProjectLocalPlannerDayMap = (projectId: string) =>
  createSelector(
    selectProjectEntity(projectId),
    selectAllTasks,
    (project, tasks): PlannerDayMap => {
      const taskById = new Map(tasks.map((t) => [t.id, t]));
      const raw = project?.localPlannerDays ?? {};
      const map: PlannerDayMap = {};
      for (const [day, ids] of Object.entries(raw)) {
        map[day] = ids
          .map((id) => taskById.get(id))
          .filter((t): t is TaskCopy => !!t && isProjectPlanningTask(t));
      }
      return map;
    },
  );

/** 构建项目规划表列视图 */
export const selectProjectPlannerDaysView = (
  projectId: string,
  dayDates: readonly string[],
) =>
  createSelector(
    selectProjectEntity(projectId),
    selectProjectPlanningTasks(projectId),
    (project, planningTasks): ProjectPlannerDayView[] => {
      const localDays = project?.localPlannerDays ?? {};

      return dayDates.map((dayDate) => {
        const orderedIds = localDays[dayDate] ?? [];
        const byId = new Map(planningTasks.map((t) => [t.id, t]));

        const orderedTasks = orderedIds
          .map((id) => byId.get(id))
          .filter((t): t is TaskCopy => !!t);

        // 兜底：dueDay 匹配但未在 localPlannerDays 中的任务
        const orphanTasks = planningTasks.filter(
          (t) => t.dueDay === dayDate && !orderedIds.includes(t.id),
        );

        return {
          dayDate,
          tasks: [...orderedTasks, ...orphanTasks],
        };
      });
    },
  );

/** 项目 Schedule：仅含沙箱任务的 timeline 数据 */
export const selectProjectPlanningTimelineTasks = (projectId: string) =>
  createSelector(selectAllTasks, (tasks) => {
    const scoped = tasks.filter(
      (t) => t.projectId === projectId && isProjectPlanningTask(t) && !t.isDone,
    );
    const planned = scoped.filter((t) => typeof t.dueWithTime === 'number');
    const unPlanned = scoped.filter((t) => !t.dueWithTime);
    return { planned, unPlanned };
  });
