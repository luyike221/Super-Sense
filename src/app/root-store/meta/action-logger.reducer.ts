import { actionLogger } from '../../util/action-logger';
import { ActionReducer, Action } from '@ngrx/store';
import { Log } from '../../core/log';
import { formatActionForDevRelay } from '../../core/log-relay-serialize';
import { environment } from '../../../environments/environment';

export const actionLoggerReducer = <S, A extends Action = Action>(
  reducer: ActionReducer<S, A>,
): ActionReducer<S, A> => {
  return (state: S | undefined, action: A) => {
    // 生产：仅 action.type（日志可导出，禁止用户内容，见 core/log.ts / rule #9）
    // 开发：附加脱敏载荷到终端 relay（仅 id / meta / 标志位）
    const actionForLog = action as unknown as { type: string; [key: string]: unknown };
    if (!environment.production) {
      Log.verbose('[a]' + action.type, formatActionForDevRelay(actionForLog));
    } else {
      Log.verbose('[a]' + action.type);
    }
    actionLogger(actionForLog);
    return reducer(state, action);
  };
};
