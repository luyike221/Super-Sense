import { Action, ActionReducer, MetaReducer } from '@ngrx/store';
import { RootState } from '../../root-state';
import { ProjectPlanningActions } from '../../../features/project-planning/store/project-planning.actions';
import { PlannerActions } from '../../../features/planner/store/planner.actions';
import {
  TASK_FEATURE_NAME,
  taskAdapter,
} from '../../../features/tasks/store/task.reducer';
import { Task } from '../../../features/tasks/task.model';
import { TaskPlanningScope } from '../../../features/tasks/task-planning-scope.model';
import { isProjectPlanningTask } from '../../../features/tasks/task-planning-scope.util';
import {
  ActionHandlerMap,
  getProject,
  updateProject,
} from './task-shared-helpers';
import { unique } from '../../../util/unique';
import { handlePlanTaskForDay } from './planner-shared.reducer';

// =============================================================================
// 项目内 localPlannerDays 辅助
// =============================================================================

const removeTaskFromProjectLocalPlannerDays = (
  state: RootState,
  projectId: string,
  taskId: string,
): RootState => {
  const project = getProject(state, projectId);
  const localDays = { ...(project.localPlannerDays ?? {}) };
  let changed = false;

  for (const day of Object.keys(localDays)) {
    const filtered = localDays[day].filter((id) => id !== taskId);
    if (filtered.length !== localDays[day].length) {
      localDays[day] = filtered;
      changed = true;
    }
  }

  if (!changed) {
    return state;
  }

  return updateProject(state, projectId, { localPlannerDays: localDays });
};

const addTaskToProjectLocalPlannerDay = (
  state: RootState,
  projectId: string,
  taskId: string,
  day: string,
  isAddToTop: boolean,
): RootState => {
  const project = getProject(state, projectId);
  const localDays = { ...(project.localPlannerDays ?? {}) };

  // 从其它日期列移除
  for (const d of Object.keys(localDays)) {
    localDays[d] = localDays[d].filter((id) => id !== taskId);
  }

  const existing = localDays[day] ?? [];
  localDays[day] = unique(
    isAddToTop ? [taskId, ...existing.filter((id) => id !== taskId)] : [...existing, taskId],
  );

  return updateProject(state, projectId, { localPlannerDays: localDays });
};

// =============================================================================
// ACTION HANDLERS
// =============================================================================

export const handleProjectPlanTaskForDay = (
  state: RootState,
  task: Task,
  projectId: string,
  day: string,
  isAddToTop: boolean,
): RootState => {
  let updatedState: RootState = {
    ...state,
    [TASK_FEATURE_NAME]: taskAdapter.updateOne(
      {
        id: task.id,
        changes: {
          dueDay: day,
          dueWithTime: undefined,
          remindAt: undefined,
          planningScope: TaskPlanningScope.Project,
          projectId,
        },
      },
      state[TASK_FEATURE_NAME],
    ),
  };

  updatedState = removeTaskFromProjectLocalPlannerDays(updatedState, projectId, task.id);
  updatedState = addTaskToProjectLocalPlannerDay(
    updatedState,
    projectId,
    task.id,
    day,
    isAddToTop,
  );

  return updatedState;
};

const handlePromoteTaskToGlobal = (
  state: RootState,
  taskId: string,
  planForDay?: string,
): RootState => {
  const task = state[TASK_FEATURE_NAME].entities[taskId] as Task | undefined;
  if (!task || !isProjectPlanningTask(task)) {
    return state;
  }

  let updatedState = removeTaskFromProjectLocalPlannerDays(state, task.projectId, taskId);

  updatedState = {
    ...updatedState,
    [TASK_FEATURE_NAME]: taskAdapter.updateOne(
      {
        id: taskId,
        changes: {
          planningScope: TaskPlanningScope.Global,
        },
      },
      updatedState[TASK_FEATURE_NAME],
    ),
  };

  const promotedTask = updatedState[TASK_FEATURE_NAME].entities[taskId] as Task;
  const targetDay = planForDay ?? promotedTask.dueDay ?? undefined;

  if (targetDay && !promotedTask.dueWithTime) {
    updatedState = handlePlanTaskForDay(updatedState, promotedTask, targetDay, true);
  }

  return updatedState;
};

const createActionHandlers = (state: RootState, action: Action): ActionHandlerMap => ({
  [ProjectPlanningActions.planTaskForDay.type]: () => {
    const { task, projectId, day, isAddToTop } = action as ReturnType<
      typeof ProjectPlanningActions.planTaskForDay
    >;
    return handleProjectPlanTaskForDay(state, task, projectId, day, isAddToTop ?? false);
  },
  [ProjectPlanningActions.promoteTaskToGlobal.type]: () => {
    const { taskId, planForDay } = action as ReturnType<
      typeof ProjectPlanningActions.promoteTaskToGlobal
    >;
    return handlePromoteTaskToGlobal(state, taskId, planForDay);
  },
});

// =============================================================================
// META REDUCER
// =============================================================================

export const projectPlanningSharedMetaReducer: MetaReducer = (
  reducer: ActionReducer<unknown, Action>,
) => {
  return (state: unknown, action: Action) => {
    if (!state) {
      return reducer(state, action);
    }

    const rootState = state as RootState;

    // 全局 planTaskForDay 误作用于项目沙箱任务时，转交项目内处理
    if (action.type === PlannerActions.planTaskForDay.type) {
      const { task, day, isAddToTop } = action as ReturnType<
        typeof PlannerActions.planTaskForDay
      >;
      if (isProjectPlanningTask(task) && task.projectId) {
        const updated = handleProjectPlanTaskForDay(
          rootState,
          task,
          task.projectId,
          day,
          isAddToTop ?? false,
        );
        return reducer(updated, action);
      }
    }

    const handlers = createActionHandlers(rootState, action);
    const handler = handlers[action.type];
    const updatedState = handler ? handler(rootState) : rootState;

    return reducer(updatedState, action);
  };
};

/** 供 crud reducer 在 addTask 时写入项目 localPlannerDays */
export const addProjectLocalPlannerTaskOnAdd = (
  state: RootState,
  projectId: string,
  taskId: string,
  day: string,
  isAddToBottom: boolean,
): RootState =>
  addTaskToProjectLocalPlannerDay(state, projectId, taskId, day, !isAddToBottom);

export const removeProjectLocalPlannerTask = (
  state: RootState,
  projectId: string,
  taskId: string,
): RootState => removeTaskFromProjectLocalPlannerDays(state, projectId, taskId);
