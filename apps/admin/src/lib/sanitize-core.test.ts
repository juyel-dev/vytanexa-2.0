import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sanitizeContentHtml as s } from './sanitize-core.ts';

test('keeps the allowed formatting', () => {
  assert.equal(s('<p>Hi <strong>there</strong></p><ul><li>a</li></ul>'), '<p>Hi <strong>there</strong></p><ul><li>a</li></ul>');
  assert.equal(s('<a href="https://x.org/a" class="btn">x</a>'), '<a href="https://x.org/a" class="btn">x</a>');
  assert.match(s('<img src="https://x.org/i.png" alt="i">'), /<img src="https:\/\/x\.org\/i\.png" alt="i"/);
});

test('removes script, style and iframe including their content', () => {
  assert.equal(s('<p>a</p><script>alert(1)</script>'), '<p>a</p>');
  assert.equal(s('<style>body{display:none}</style><p>a</p>'), '<p>a</p>');
  assert.equal(s('<iframe src="https://evil"></iframe><p>a</p>'), '<p>a</p>');
});

test('strips event handlers and dangerous URL schemes', () => {
  assert.doesNotMatch(s('<img src="x" onerror="alert(1)">'), /onerror/);
  assert.doesNotMatch(s('<a href="javascript:alert(1)">x</a>'), /javascript/i);
  assert.doesNotMatch(s('<a href="JaVaScRiPt:alert(1)">x</a>'), /javascript/i);
  assert.doesNotMatch(s('<a href="data:text/html;base64,AAAA">x</a>'), /data:/);
  assert.doesNotMatch(s('<img src="javascript:alert(1)">'), /javascript/i);
  assert.doesNotMatch(s('<a href="//evil.example/x">x</a>'), /evil/);
});

test('drops data-* and style attributes, adds rel for target=_blank', () => {
  assert.doesNotMatch(s('<p data-x="1" style="color:red">a</p>'), /data-x|style/);
  assert.match(s('<a href="https://x.org" target="_blank">x</a>'), /rel="noopener noreferrer"/);
});

test('empty and plain text pass through', () => {
  assert.equal(s(''), '');
  assert.equal(s('just text'), 'just text');
});
