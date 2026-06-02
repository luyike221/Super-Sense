import {
  isDeleteConfirmIntent,
  isExplicitConfirmIntent,
  isPendingCancelIntent,
} from './task-agent-intent.util';

describe('task-agent-intent.util', () => {
  it('detects delete choice without auto-confirm', () => {
    expect(isDeleteConfirmIntent('永久删除')).toBeTrue();
    expect(isExplicitConfirmIntent('永久删除')).toBeFalse();
  });

  it('detects explicit confirm', () => {
    expect(isExplicitConfirmIntent('确认')).toBeTrue();
    expect(isExplicitConfirmIntent('确定删除')).toBeTrue();
  });

  it('detects cancel', () => {
    expect(isPendingCancelIntent('取消')).toBeTrue();
  });
});
