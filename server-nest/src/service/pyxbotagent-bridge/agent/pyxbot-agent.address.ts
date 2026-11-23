// Plain Node, no Nest: the process manager loads this before Nest starts, so both sides agree on the agent's address.

export const XBOT_HOST = '127.0.0.1';
export const XBOT_PORT = 8610;
export const XBOT_URL = `http://${XBOT_HOST}:${XBOT_PORT}`;

// Read directly from env, not config: Nest reloads .env over process.env at start.
export const XBOT_TOKEN_VAR = 'XORMON_PYXBOT_AGENT_TOKEN';

export function xbotServiceToken(): string {
  return (process.env[XBOT_TOKEN_VAR] || '').trim();
}
