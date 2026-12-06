import { test } from 'node:test';
import assert from 'node:assert/strict';
import { answerDiscussionHref, parseMyQaTab } from './my-qa.ts';

test('tab defaults to questions and only answers switches it', () => {
  assert.equal(parseMyQaTab(undefined), 'questions');
  assert.equal(parseMyQaTab('answers'), 'answers');
  assert.equal(parseMyQaTab('questions'), 'questions');
  assert.equal(parseMyQaTab('ANSWERS'), 'questions');
  assert.equal(parseMyQaTab('<script>'), 'questions');
  assert.equal(parseMyQaTab(['answers', 'questions']), 'questions');
});

test('discussion link only exists for a public question', () => {
  assert.equal(answerDiscussionHref('abc'), '/community/qa/abc');
  assert.equal(answerDiscussionHref(null), null);
  assert.equal(answerDiscussionHref(''), null);
});
