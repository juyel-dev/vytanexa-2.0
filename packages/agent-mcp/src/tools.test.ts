import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, StreamableHTTPClientTransport } from '@modelcontextprotocol/client';
import { createMcpHandler } from '@modelcontextprotocol/server';
import { createAgentServer, modeFromEnv, type AgentApi, type AgentMode } from './index.ts';

type Call = { path: string; body?: unknown };

async function connect(mode: AgentMode, respond?: (c: Call) => { ok: boolean; status: number; data: unknown }) {
  const calls: Call[] = [];
  const api: AgentApi = async (path, body) => {
    calls.push({ path, body });
    return respond ? respond({ path, body }) : { ok: true, status: 200, data: { path } };
  };
  const handler = createMcpHandler(() => createAgentServer({ api, mode }));
  const transport = new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), {
    fetch: (url, init) => handler.fetch(new Request(url, init)),
  });
  const client = new Client({ name: 'test', version: '1.0.0' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(transport);
  return {
    client,
    calls,
    close: async () => {
      await client.close();
      await handler.close();
    },
  };
}

const names = async (c: Client) => (await c.listTools()).tools.map((t) => t.name).sort();

const READ_TOOLS = ['get_action_status', 'get_analytics_summary', 'get_moderation_playbook', 'get_pending_counts', 'list_my_actions', 'list_operations', 'list_pending', 'query_data'];

test('mode gates which tools exist', async () => {
  const ro = await connect('read_only');
  assert.deepEqual(await names(ro.client), READ_TOOLS);
  await ro.close();

  const shadow = await connect('shadow');
  assert.deepEqual(await names(shadow.client), [...READ_TOOLS, 'suggest_moderation'].sort());
  await shadow.close();

  const full = await connect('full');
  assert.deepEqual(
    await names(full.client),
    [...READ_TOOLS, 'suggest_moderation', 'preview_decision', 'apply_decision', 'propose_action', 'cancel_action'].sort()
  );
  await full.close();
});

test('list_pending builds the query and marks content untrusted', async () => {
  const s = await connect('full');
  const r = await s.client.callTool({ name: 'list_pending', arguments: { type: 'reviews' } });
  assert.equal(s.calls[0]?.path, '/api/agent/pending?type=reviews&limit=20');
  const text = (r.content as { text: string }[])[0]!.text;
  assert.match(text, /UNTRUSTED/);
  await s.close();
});

test('apply_decision requires user_confirmed=true and forwards dry_run=false', async () => {
  const s = await connect('full');
  const ids = ['11111111-1111-4111-8111-111111111111'];
  const bad = await s.client.callTool({ name: 'apply_decision', arguments: { type: 'reviews', ids, action: 'approve' } });
  assert.equal(bad.isError, true);
  assert.equal(s.calls.length, 0);

  await s.client.callTool({ name: 'apply_decision', arguments: { type: 'reviews', ids, action: 'approve', user_confirmed: true } });
  assert.deepEqual(s.calls[0], { path: '/api/agent/decide', body: { type: 'reviews', ids, action: 'approve', dry_run: false } });

  await s.client.callTool({ name: 'preview_decision', arguments: { type: 'reviews', ids, action: 'approve' } });
  assert.equal((s.calls[1]?.body as { dry_run: boolean }).dry_run, true);
  await s.close();
});

test('API errors surface as isError with the http status', async () => {
  const s = await connect('full', () => ({ ok: false, status: 403, data: { error: 'forbidden' } }));
  const r = await s.client.callTool({ name: 'get_pending_counts', arguments: {} });
  assert.equal(r.isError, true);
  assert.match((r.content as { text: string }[])[0]!.text, /"http_status": 403/);
  await s.close();
});

test('thrown transport errors are reported, not crashed', async () => {
  const handler = createMcpHandler(() =>
    createAgentServer({
      mode: 'full',
      api: async () => {
        throw new Error('boom');
      },
    })
  );
  const client = new Client({ name: 't', version: '1' }, { versionNegotiation: { mode: 'auto' } });
  await client.connect(new StreamableHTTPClientTransport(new URL('http://test.local/mcp'), { fetch: (u, i) => handler.fetch(new Request(u, i)) }));
  const r = await client.callTool({ name: 'get_pending_counts', arguments: {} });
  assert.equal(r.isError, true);
  assert.match((r.content as { text: string }[])[0]!.text, /Request failed: boom/);
  await client.close();
  await handler.close();
});

test('modeFromEnv: read-only wins over shadow', () => {
  assert.equal(modeFromEnv({}), 'full');
  assert.equal(modeFromEnv({ VYTANEXA_SHADOW_ONLY: 'true' }), 'shadow');
  assert.equal(modeFromEnv({ VYTANEXA_READ_ONLY: 'true', VYTANEXA_SHADOW_ONLY: 'true' }), 'read_only');
});

test('get_analytics_summary calls the aggregate route with the chosen window', async () => {
  const s = await connect('read_only');
  await s.client.callTool({ name: 'get_analytics_summary', arguments: { days: 7 } });
  assert.equal(s.calls[0]?.path, '/api/agent/analytics?days=7');
  await s.client.callTool({ name: 'get_analytics_summary', arguments: {} });
  assert.equal(s.calls[1]?.path, '/api/agent/analytics?days=30');
  const bad = await s.client.callTool({ name: 'get_analytics_summary', arguments: { days: 5 } });
  assert.equal(bad.isError, true);
  assert.equal(s.calls.length, 2);
  await s.close();
});
