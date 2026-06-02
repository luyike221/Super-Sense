import { RepeatQuickSetting } from '../../task-repeat-cfg/task-repeat-cfg.model';

export interface TaskAgentResult {
  title: string;
  startTime: string | null;
  estimateMs: number | null;
  tagIds: string[];
  repeatQuickSetting: RepeatQuickSetting | null;
  projectId: string | null;
  dueDay: string | null;
}

export interface TaskAgentConfig {
  apiKey: string;
  baseUrl: string;
  model: string;
}

export type AgentChatRole = 'user' | 'assistant';

export interface AgentChatMessage {
  id: string;
  role: AgentChatRole;
  content: string;
  createdAt: number;
}

export interface TaskAgentPreviewTask {
  id: string;
  title: string;
  dueDay: string | null;
  hasIssue: boolean;
}

export type TaskAgentQueryFilter =
  | 'overdue'
  | 'overdue_deadline'
  | 'done'
  | 'incomplete'
  | 'in_project'
  | 'title_contains';

export interface TaskAgentQueryInput {
  filter: TaskAgentQueryFilter;
  projectName?: string | null;
  titleContains?: string | null;
  limit?: number;
}

export interface TaskAgentQueryResult {
  count: number;
  taskIds: string[];
  samples: TaskAgentPreviewTask[];
  truncated: boolean;
}

/** 最近一次 query_tasks 快照，供批量删除/归档在本地解析完整 taskIds */
export interface TaskAgentLastQuerySnapshot {
  filter: TaskAgentQueryFilter;
  result: TaskAgentQueryResult;
  queriedAt: number;
}

export interface TaskAgentDaySummary {
  date: string;
  tasksWorkedOn: number;
  tasksCompleted: number;
  tasksIncomplete: number;
  timeSpentMinutes: number;
  sampleWorkedOn: {
    title: string;
    timeSpentMinutes: number;
    isDone: boolean;
  }[];
  sampleIncompleteTitles: string[];
}

export type TaskAgentPendingAction =
  | {
      type: 'delete_tasks';
      summary: string;
      taskIds: string[];
      previewItems: TaskAgentPreviewTask[];
      issueLinkedCount: number;
    }
  | {
      type: 'archive_tasks';
      summary: string;
      taskIds: string[];
      previewItems: TaskAgentPreviewTask[];
      issueLinkedCount: number;
    }
  | {
      type: 'create_task';
      summary: string;
      result: TaskAgentResult;
    }
  | {
      type: 'create_tasks';
      summary: string;
      tasks: TaskAgentResult[];
      previewItems: { title: string; dueDay: string | null }[];
    };

export type TaskAgentToolRunOutcome =
  | { kind: 'result'; content: string }
  | { kind: 'pending'; action: TaskAgentPendingAction };
