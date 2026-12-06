/** DB constraint chk_agent_token_name: 1..80 chars after trim. */
export const TOKEN_NAME_MAX = 80;
const PREFIX = 'OAuth: ';

/** Effective stored name for a rename; OAuth connections keep the "OAuth: " prefix, total never exceeds 80. */
export function renamedTokenName(currentName: string, input: string): string {
  const wasOAuth = /^OAuth:/i.test(currentName.trim());
  const bare = input.replace(/^OAuth:\s*/i, '').trim() || input.trim();
  if (!wasOAuth) return bare.slice(0, TOKEN_NAME_MAX).trim();
  return `${PREFIX}${bare.slice(0, TOKEN_NAME_MAX - PREFIX.length).trim()}`;
}
