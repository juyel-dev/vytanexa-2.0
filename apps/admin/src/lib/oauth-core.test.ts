import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  DEFAULT_REDIRECT_POLICY, buildRedirect, canonicalResource, narrowScopes, parseScope, pkceChallengeFor,
  redirectMatches, redirectPolicyFromEnv, safeEqual, validateRedirectUri, verifyPkce,
} from './oauth-core.ts';

const P = DEFAULT_REDIRECT_POLICY;

test('canonicalResource normalises host case and trailing slash, rejects fragments/credentials', () => {
  assert.equal(canonicalResource('https://Admin.Example.com/api/mcp/'), 'https://admin.example.com/api/mcp');
  assert.equal(canonicalResource('https://a.test'), 'https://a.test');
  assert.equal(canonicalResource('https://a.test/x#f'), null);
  assert.equal(canonicalResource('https://u:p@a.test/x'), null);
  assert.equal(canonicalResource('a.test/x'), null);
  assert.equal(canonicalResource('ftp://a.test/x'), null);
});

test('validateRedirectUri: claude.ai https, loopback http, nothing else', () => {
  assert.equal(validateRedirectUri('https://claude.ai/api/mcp/auth_callback', P).ok, true);
  assert.equal(validateRedirectUri('http://localhost:3118/callback', P).ok, true);
  assert.equal(validateRedirectUri('http://127.0.0.1/callback', P).ok, true);
  assert.equal(validateRedirectUri('http://[::1]:9/cb', P).ok, true);
  for (const bad of [
    'https://evil.example/cb', 'http://claude.ai/cb', 'https://claude.ai.evil.example/cb', 'https://claude.ai@evil.example/cb',
    'https://claude.ai/cb#frag', 'javascript:alert(1)', 'myapp://cb', 'not a url', 'http://evil.example/cb',
  ]) assert.equal(validateRedirectUri(bad, P).ok, false, bad);
});

test('redirectPolicyFromEnv extends the allowlist but keeps claude.ai', () => {
  const p = redirectPolicyFromEnv(' Hermes.Example.com ,, other.test');
  assert.deepEqual(p.allowedHosts, ['claude.ai', 'hermes.example.com', 'other.test']);
  assert.equal(validateRedirectUri('https://hermes.example.com/cb', p).ok, true);
});

test('redirectMatches: exact; loopback ignores port only', () => {
  const reg = ['https://claude.ai/api/mcp/auth_callback', 'http://localhost/callback'];
  assert.equal(redirectMatches(reg, 'https://claude.ai/api/mcp/auth_callback'), true);
  assert.equal(redirectMatches(reg, 'https://claude.ai/api/mcp/auth_callback/'), false);
  assert.equal(redirectMatches(reg, 'https://claude.ai/api/mcp/auth_callback?x=1'), false);
  assert.equal(redirectMatches(reg, 'http://localhost:51234/callback'), true);
  assert.equal(redirectMatches(reg, 'http://localhost:51234/other'), false);
  assert.equal(redirectMatches(reg, 'http://127.0.0.1:51234/callback'), false); // different host literal
  assert.equal(redirectMatches(reg, 'https://localhost:51234/callback'), false); // different scheme
  assert.equal(redirectMatches(reg, 'garbage'), false);
});

test('PKCE S256 (RFC 7636 appendix B vector) and verifier rules', () => {
  const verifier = 'dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk';
  const challenge = 'E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM';
  assert.equal(pkceChallengeFor(verifier), challenge);
  assert.equal(verifyPkce(verifier, challenge), true);
  assert.equal(verifyPkce(verifier + 'x', challenge), false);
  assert.equal(verifyPkce('short', pkceChallengeFor('short')), false); // < 43 chars
  assert.equal(verifyPkce('a'.repeat(129), pkceChallengeFor('a'.repeat(129))), false);
  assert.equal(verifyPkce('é'.repeat(50), challenge), false);
});

test('parseScope: default least privilege, unknown rejected, offline_access ignored', () => {
  assert.deepEqual(parseScope(undefined), ['read']);
  assert.deepEqual(parseScope(''), ['read']);
  assert.deepEqual(parseScope('read moderate read'), ['read', 'moderate']);
  assert.deepEqual(parseScope('propose offline_access'), ['propose']);
  assert.equal(parseScope('read admin'), null);
});

test('narrowScopes: can only narrow, never widen, keeps read', () => {
  assert.deepEqual(narrowScopes(['read', 'moderate', 'propose'], ['read', 'propose']), ['read', 'propose']);
  assert.deepEqual(narrowScopes(['read', 'moderate'], ['moderate', 'propose']), ['read', 'moderate']);
  assert.deepEqual(narrowScopes(['read'], ['moderate']), null);
  assert.deepEqual(narrowScopes(['read'], []), null);
  assert.deepEqual(narrowScopes(['moderate'], ['moderate']), ['moderate']);
});

test('buildRedirect keeps existing query, skips undefined, encodes', () => {
  const u = buildRedirect('https://claude.ai/cb?x=1', { code: 'a b', state: undefined, iss: 'https://i.test' });
  assert.equal(u, 'https://claude.ai/cb?x=1&code=a+b&iss=https%3A%2F%2Fi.test');
});

test('safeEqual', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
});
