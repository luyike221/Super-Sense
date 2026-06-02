import { ConfigFormSection, TaskAgentConfig } from '../global-config.model';
import { T } from '../../../t.const';

export const TASK_AGENT_FORM_CFG: ConfigFormSection<TaskAgentConfig> = {
  title: T.GCF.TASK_AGENT.TITLE,
  key: 'taskAgent',
  help: T.GCF.TASK_AGENT.HELP,
  items: [
    {
      key: 'isEnabled',
      type: 'checkbox',
      templateOptions: {
        label: T.GCF.TASK_AGENT.IS_ENABLED,
      },
    },
    {
      key: 'apiKey',
      type: 'input',
      templateOptions: {
        type: 'password',
        label: T.GCF.TASK_AGENT.API_KEY,
        description: T.GCF.TASK_AGENT.API_KEY_HINT,
      },
    },
    {
      key: 'baseUrl',
      type: 'input',
      templateOptions: {
        label: T.GCF.TASK_AGENT.BASE_URL,
      },
    },
    {
      key: 'model',
      type: 'input',
      templateOptions: {
        label: T.GCF.TASK_AGENT.MODEL,
      },
    },
  ],
};
