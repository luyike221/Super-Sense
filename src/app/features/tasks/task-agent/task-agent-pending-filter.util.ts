import { TaskAgentPendingAction } from './task-agent.model';

export interface TaskAgentConfirmSelection {
  includedTaskIds?: string[];
  includedBulkIndices?: number[];
}

export const filterPendingActionForConfirm = (
  action: TaskAgentPendingAction,
  selection: TaskAgentConfirmSelection,
): TaskAgentPendingAction => {
  switch (action.type) {
    case 'delete_tasks':
    case 'archive_tasks': {
      const included = new Set(selection.includedTaskIds ?? action.taskIds);
      const taskIds = action.taskIds.filter((id) => included.has(id));
      if (taskIds.length === 0) {
        throw new Error('请至少选择一项任务');
      }
      const idSet = new Set(taskIds);
      return {
        ...action,
        taskIds,
        previewItems: action.previewItems.filter((item) => idSet.has(item.id)),
        issueLinkedCount: action.previewItems.filter(
          (item) => idSet.has(item.id) && item.hasIssue,
        ).length,
      };
    }
    case 'create_tasks': {
      const includedIndices = new Set(
        selection.includedBulkIndices ?? action.tasks.map((_, index) => index),
      );
      const tasks = action.tasks.filter((_, index) => includedIndices.has(index));
      if (tasks.length === 0) {
        throw new Error('请至少选择一项任务');
      }
      return {
        ...action,
        tasks,
        previewItems: tasks.map((task) => ({
          title: task.title,
          dueDay: task.dueDay,
        })),
      };
    }
    case 'create_task':
      return action;
    default: {
      const _exhaustive: never = action;
      return _exhaustive;
    }
  }
};
