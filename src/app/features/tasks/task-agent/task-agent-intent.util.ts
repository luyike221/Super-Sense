/** 用户通过文字确认待确认操作（不含「永久删除」——后者只用于弹出卡片） */
export const isExplicitConfirmIntent = (text: string): boolean => {
  const normalized = text.trim();
  return /^(确认|确定|好的|是的|可以|执行|就这样|确认删除|确认归档)/.test(normalized);
};

/** 用户通过文字确认待确认操作 */
export const isPendingConfirmIntent = (text: string): boolean => {
  return isExplicitConfirmIntent(text);
};

/** 无 pending 时，用户明确选择永久删除 */
export const isDeleteConfirmIntent = (text: string): boolean => {
  const normalized = text.trim();
  return (
    /^(永久删除|确认删除|全部删除|删除全部|删掉)/.test(normalized) ||
    /^是[，,、]?(要)?永久删除/.test(normalized)
  );
};

export const isArchiveConfirmIntent = (text: string): boolean => {
  const normalized = text.trim();
  return /^(归档|确认归档|移入归档|移到归档)/.test(normalized);
};

export const isPendingCancelIntent = (text: string): boolean => {
  const normalized = text.trim();
  return /^(取消|不要|算了|否|不用|放弃)/.test(normalized);
};
