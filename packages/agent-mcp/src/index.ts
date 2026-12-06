import { McpServer } from '@modelcontextprotocol/server';
import { registerAgentTools, type AgentApi, type AgentMode } from './tools.ts';

export const SERVER_NAME = 'vytanexa-admin';
export const SERVER_VERSION = '0.4.0';

export type { AgentApi, AgentMode, ApiResult } from './tools.ts';
export { registerAgentTools, render, UNTRUSTED_NOTICE } from './tools.ts';

/** Build a fresh server with the agent tools. Remote HTTP calls this once per request. */
export function createAgentServer(opts: { api: AgentApi; mode: AgentMode }): McpServer {
  const server = new McpServer({ name: SERVER_NAME, version: SERVER_VERSION });
  registerAgentTools(server, opts);
  return server;
}

export function modeFromEnv(env: { VYTANEXA_READ_ONLY?: string; VYTANEXA_SHADOW_ONLY?: string }): AgentMode {
  if (env.VYTANEXA_READ_ONLY === 'true') return 'read_only';
  if (env.VYTANEXA_SHADOW_ONLY === 'true') return 'shadow';
  return 'full';
}
