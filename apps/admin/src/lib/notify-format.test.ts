import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approvalsUrl, cleanText, escapeHtml, formatPendingMessage } from './notify-format.ts';

test('escapeHtml neutralises markup from an agent', () => {
  assert.equal(escapeHtml('<a href="x">&</a>'), '&lt;a href="x"&gt;&amp;&lt;/a&gt;');
});

test('cleanText collapses whitespace and truncates', () => {
  assert.equal(cleanText('  a\n\n b\t c '), 'a b c');
  assert.equal(cleanText('x'.repeat(300), 10).length, 10);
  assert.equal(cleanText(null), '');
});

test('approvalsUrl: https only, accepts bare host, rejects junk', () => {
  assert.equal(approvalsUrl('admin.example.com'), 'https://admin.example.com/agent');
  assert.equal(approvalsUrl('https://admin.example.com/'), 'https://admin.example.com/agent');
  assert.equal(approvalsUrl('http://evil.example.com'), null);
  assert.equal(approvalsUrl('javascript:alert(1)'), null);
  assert.equal(approvalsUrl(undefined), null);
});

test('message contains no body and escapes the summary', () => {
  const m = formatPendingMessage(
    { agentName: 'hermes', operation: 'polls.create', tier: 'critical', summary: '<b>hi</b>\nthere', pendingCount: 3 },
    'https://a.example.com/agent'
  );
  assert.match(m, /ক্রিটিক্যাল/);
  assert.match(m, /&lt;b&gt;hi&lt;\/b&gt; there/);
  assert.match(m, /মোট অপেক্ষায়: 3/);
  assert.match(m, /<a href="https:\/\/a\.example\.com\/agent">/);
  assert.doesNotMatch(formatPendingMessage({ agentName: 'a', operation: 'o', tier: 'standard', summary: null, pendingCount: 1 }, null), /href|মোট/);
});
