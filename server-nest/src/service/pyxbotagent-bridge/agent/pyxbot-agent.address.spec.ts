import { XBOT_HOST, XBOT_PORT, XBOT_TOKEN_VAR, XBOT_URL, xbotServiceToken } from './pyxbot-agent.address';

const NAMES = ['PYXBOT_AGENT_SERVICE_TOKEN', XBOT_TOKEN_VAR];

describe('the agent address', () => {
  const saved: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const name of NAMES) {
      saved[name] = process.env[name];
      delete process.env[name];
    }
  });

  afterEach(() => {
    for (const name of NAMES) {
      if (saved[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = saved[name];
      }
    }
  });

  it('is 127.0.0.1:8610', () => {
    expect(XBOT_HOST).toBe('127.0.0.1');
    expect(XBOT_PORT).toBe(8610);
    expect(XBOT_URL).toBe('http://127.0.0.1:8610');
  });

  it('takes only the process manager token, never PYXBOT_AGENT_SERVICE_TOKEN', () => {
    expect(xbotServiceToken()).toBe('');
    process.env.PYXBOT_AGENT_SERVICE_TOKEN = 'by-hand';
    expect(xbotServiceToken()).toBe('');
    process.env[XBOT_TOKEN_VAR] = ' from-the-manager ';
    expect(xbotServiceToken()).toBe('from-the-manager');
  });
});
