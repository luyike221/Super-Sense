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
