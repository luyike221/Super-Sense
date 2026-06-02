import { RepeatQuickSetting } from '../../task-repeat-cfg/task-repeat-cfg.model';
import { ProposeCreateTaskToolInput } from './task-agent-tool-defs';
import { TaskAgentResult } from './task-agent.model';

export type TaskAgentCreateTaskInput = Omit<ProposeCreateTaskToolInput, 'reason'>;

export const buildTaskAgentResultFromCreateInput = (
  input: TaskAgentCreateTaskInput,
): TaskAgentResult => {
  const tagIds: string[] = [];
  const priority = input.priorityTag ?? 'none';
  if (priority === 'important') {
    tagIds.push('EM_IMPORTANT');
  } else if (priority === 'urgent') {
    tagIds.push('EM_URGENT');
  }

  const repeatRaw = input.repeatQuickSetting ?? 'none';
  const repeatQuickSetting: RepeatQuickSetting | null =
    repeatRaw === 'none' ? null : repeatRaw;

  return {
    title: input.title.trim(),
    startTime: input.startTime ?? null,
    estimateMs: input.estimateMinutes != null ? input.estimateMinutes * 60 * 1000 : null,
    tagIds,
    repeatQuickSetting,
    projectId: input.projectHint ?? null,
    dueDay: input.dueDay ?? null,
  };
};

export const resolveProjectIdByHint = (
  projectHint: string | null | undefined,
  projects: { id: string; title: string }[],
): string | null => {
  const normalized = projectHint?.trim().toLowerCase();
  if (!normalized) {
    return null;
  }
  const matched = projects.find((p) => p.title.toLowerCase() === normalized);
  return matched?.id ?? null;
};
