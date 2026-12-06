import { test } from 'node:test';
import assert from 'node:assert/strict';
import { authorizationServerMetadata, bearerChallenge, protectedResourceMetadata, protectedResourceMetadataUrl } from './oauth-metadata.ts';

const ISS = 'https://admin.test';
const RES = 'https://admin.test/api/mcp';

test('protected resource metadata matches the MCP URL and lists exactly one issuer', () => {
  const m = protectedResourceMetadata(RES, ISS);
  assert.equal(m.resource, RES);
  assert.deepEqual(m.authorization_servers, [ISS]);
  assert.deepEqual(m.bearer_methods_supported, ['header']);
});

test('authorization server metadata satisfies the MCP + Claude requirements', () => {
  const m = authorizationServerMetadata(ISS);
  assert.equal(m.issuer, ISS);
  assert.deepEqual(m.code_challenge_methods_supported, ['S256']);
  assert.ok(m.token_endpoint_auth_methods_supported.includes('none'));
  assert.equal(m.authorization_response_iss_parameter_supported, true);
  for (const k of ['authorization_endpoint', 'token_endpoint', 'registration_endpoint', 'revocation_endpoint'] as const) {
    assert.ok(m[k].startsWith(ISS + '/oauth/'), k);
  }
  // CIMD is deliberately not advertised: Claude then falls back to DCR.
  assert.equal('client_id_metadata_document_supported' in m, false);
});

test('metadata URL uses path insertion; challenge carries it', () => {
  assert.equal(protectedResourceMetadataUrl(RES), 'https://admin.test/.well-known/oauth-protected-resource/api/mcp');
  assert.equal(protectedResourceMetadataUrl('https://admin.test'), 'https://admin.test/.well-known/oauth-protected-resource');
  assert.equal(bearerChallenge(RES), 'Bearer resource_metadata="https://admin.test/.well-known/oauth-protected-resource/api/mcp"');
  assert.match(bearerChallenge(RES, 'invalid_token', 'say "no"'), /^Bearer error="invalid_token", resource_metadata="[^"]+", error_description="say 'no'"$/);
});
