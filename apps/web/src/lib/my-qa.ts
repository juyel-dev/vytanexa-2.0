/** Pure helpers for the My Q&A page (/account/qa). No React, no Supabase. */
export type MyQaTab = 'questions' | 'answers';

/** `?tab=answers` opens My Answers; anything else (or a repeated param) is My Questions. */
export function parseMyQaTab(value: string | string[] | undefined): MyQaTab {
  return value === 'answers' ? 'answers' : 'questions';
}

/**
 * Link to the discussion of an answer's question, or null when the question is
 * not public any more (the database then returns a null id).
 */
export function answerDiscussionHref(questionId: string | null): string | null {
  return questionId ? `/community/qa/${questionId}` : null;
}
