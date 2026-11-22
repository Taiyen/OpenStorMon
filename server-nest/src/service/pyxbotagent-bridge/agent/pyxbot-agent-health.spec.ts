jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../configuration/PM', () => ({
  PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() },
}));

import { mkdtempSync, rmSync } from 'fs';
import { tmpdir } from 'os';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { PM } from '../../configuration/PM';
import { XBOT_HEALTH_TRIES, describeXbotHealth } from './pyxbot-agent-health';
import { writeXbotStatus } from './pyxbot-agent-install';
import { PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { PyxbotAgentService } from './pyxbot-agent.service';

const SERVICE_TOKEN = 'service-token-for-tests-0123456789';
const URL = 'http://127.0.0.1:8610';

const HEALTH = {
  status: 'ok',
  service: 'pyxbotagent',
  version: '0.1.0',
  contract: 'agent.ask/1',
  runner: 'placeholder',
  store: true,
  catalog: false,
  ng_client: true,
  store_mode: 'memory',
  storage: {
    mode: 'memory',
    threads: 0,
    max_threads: 50,
    mcp_contexts: 0,
    data_bytes: 0,
    max_data_bytes: 1024,
    threads_dropped_for_room: 0,
    ended_remembered: 0,
  },
  ng: { mode: 'local', host: '127.0.0.1:8443', pinned: true, warning: null },
};

const NO_ADDRESS_WARNING = 'PYXBOT_AGENT_NG_BASE_URL is not set, so every call from Nest will be refused (ng_not_configured); '
  + 'the process manager sets it when it starts the service';

const HEALTH_WITHOUT_ADDRESS = {
  ...HEALTH,
  ng: { mode: 'local', host: null, pinned: false, warning: NO_ADDRESS_WARNING },
};

function jsonResponse(status: number, body: unknown): globalThis.Response {
  return new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
}

/** Every call recorded; each answer comes from `replies` in turn, the last one repeated. Pauses take no time. */
class StartXbot extends PyxbotAgentService {
  public xbotStatusFile = '/nonexistent/pyxbot-agent.status';
  public calls: { url: string; init: RequestInit }[] = [];
  public pauses: number[] = [];
  public replies: (() => Promise<globalThis.Response>)[] = [async () => jsonResponse(200, HEALTH)];

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    const next = this.replies.length > 1 ? this.replies.shift() : this.replies[0];
    return next!();
  }

  protected pause(ms: number): Promise<void> {
    this.pauses.push(ms);
    return Promise.resolve();
  }
}

const ENV_NAMES = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE'];

describe('describeXbotHealth', () => {
  it('names the NG host it reads and the memory store', () => {
    const lines = describeXbotHealth(HEALTH, URL)!;

    expect(lines).toEqual([{ level: 'log', text: expect.stringContaining('reads NG at 127.0.0.1:8443') }]);
    expect(lines[0].text).toContain("each user's own rights");
    expect(lines[0].text).toContain('kept in memory');
  });

  it("passes on the agent's own warning when it has no NG address", () => {
    const lines = describeXbotHealth(HEALTH_WITHOUT_ADDRESS, URL)!;

    expect(lines.map((line) => line.level)).toEqual(['log', 'warn']);
    expect(lines[0].text).toContain('an address it does not name');
    expect(lines[1].text).toContain(NO_ADDRESS_WARNING);
  });

  it('prints only what a host can be, and nothing else the page might carry', () => {
    const body = {
      ...HEALTH,
      extra_secret: 'sk-must-not-be-logged',
      ng: { ...HEALTH.ng, host: 'user:sk-must-not-be-logged@ng', api_key: 'sk-must-not-be-logged' },
    };

    const text = describeXbotHealth(body, URL)!.map((line) => line.text).join('\n');

    expect(text).not.toContain('sk-must-not-be-logged');
    expect(text).toContain('an address it does not name');
  });

  it('says the agent cannot read data when it has no NG client', () => {
    const lines = describeXbotHealth({ ...HEALTH, ng_client: false, ng: null }, URL)!;

    expect(lines).toEqual([{ level: 'warn', text: expect.stringContaining('has no NG client') }]);
  });

  it('is not fooled by another service at the same address', () => {
    expect(describeXbotHealth({ status: 'ok' }, URL)).toBeNull();
    expect(describeXbotHealth('<html>', URL)).toBeNull();
  });
});

describe('PyxbotAgentService at start', () => {
  const savedEnv: Record<string, string | undefined> = {};
  let logged: { level: string; text: string }[];
  let service: StartXbot;

  beforeEach(() => {
    for (const name of ENV_NAMES) {
      savedEnv[name] = process.env[name];
      delete process.env[name];
    }
    process.env['XORMON_PYXBOT_AGENT_TOKEN'] = SERVICE_TOKEN;
    process.env['DB_DATABASE'] = 'lab-40';
    jest.resetAllMocks();
    logged = [];
    for (const level of ['log', 'warn', 'error'] as const) {
      jest.spyOn(Logger.prototype, level).mockImplementation((...args: unknown[]) => {
        logged.push({ level, text: args.map(String).join(' ') });
      });
    }
    service = new StartXbot(new PyxbotAgentKeysService());
  });

  afterEach(() => {
    expect(logged.map((line) => line.text).join('\n')).not.toContain(SERVICE_TOKEN);
    for (const call of service.calls) {
      expect(JSON.stringify(call.init.headers ?? {})).not.toContain(SERVICE_TOKEN);
    }
    jest.restoreAllMocks();
    for (const name of ENV_NAMES) {
      if (savedEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = savedEnv[name];
      }
    }
  });

  it('reads the health page once, without the service token, and logs the NG host', async () => {
    await expect(service.logXbotModeAtStart()).resolves.toBe('logged');

    expect(service.calls).toHaveLength(1);
    expect(service.calls[0].url).toBe(`${URL}/v1/health`);
    expect(service.calls[0].init.method).toBe('GET');
    expect(service.calls[0].init.headers).not.toHaveProperty('Authorization');
    expect(logged).toEqual([{ level: 'log', text: expect.stringContaining('reads NG at 127.0.0.1:8443') }]);
  });

  it('asks again while the agent is still starting, then logs its mode', async () => {
    service.replies = [
      async () => { throw new TypeError('fetch failed'); },
      async () => jsonResponse(503, { detail: 'starting' }),
      async () => jsonResponse(200, HEALTH_WITHOUT_ADDRESS),
    ];

    await expect(service.logXbotModeAtStart()).resolves.toBe('logged');

    expect(service.calls).toHaveLength(3);
    expect(service.pauses).toHaveLength(2);
    expect(logged.map((line) => line.text).join('\n')).toContain(NO_ADDRESS_WARNING);
  });

  it('gives up after its tries with one warning that names the address and the last problem', async () => {
    service.replies = [async () => { throw new TypeError('fetch failed'); }];

    await expect(service.logXbotModeAtStart()).resolves.toBe('no_answer');

    expect(service.calls).toHaveLength(XBOT_HEALTH_TRIES);
    expect(service.pauses).toHaveLength(XBOT_HEALTH_TRIES - 1);
    expect(logged).toEqual([{ level: 'warn', text: expect.stringContaining(`at ${URL} did not say how it runs (not reachable)`) }]);
  });

  it('names why the process manager did not start the agent, when it left a reason', async () => {
    const dir = mkdtempSync(join(tmpdir(), 'pyxbot-status-'));
    try {
      service.xbotStatusFile = join(dir, 'pyxbot-agent.status');
      writeXbotStatus('skipped', 'The XBot agent needs Python 3.11 or newer (found 3.9).', service.xbotStatusFile);
      service.replies = [async () => { throw new TypeError('fetch failed'); }];

      await expect(service.logXbotModeAtStart(1)).resolves.toBe('no_answer');

      expect(logged).toEqual([{
        level: 'warn',
        text: expect.stringContaining('The process manager did not start it: The XBot agent needs Python 3.11 or newer (found 3.9).'),
      }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('does not take another service at the same address for the agent', async () => {
    service.replies = [async () => jsonResponse(200, { status: 'ok' })];

    await expect(service.logXbotModeAtStart(2)).resolves.toBe('no_answer');

    expect(logged).toEqual([{ level: 'warn', text: expect.stringContaining('HTTP 200 without the agent health page') }]);
  });

  it('asks nothing when the chat is not configured, and says what is missing', async () => {
    delete process.env['XORMON_PYXBOT_AGENT_TOKEN'];

    await expect(service.logXbotModeAtStart()).resolves.toBe('not_configured');

    expect(service.calls).toHaveLength(0);
    expect(logged).toEqual([{ level: 'warn', text: expect.stringContaining('XORMON_PYXBOT_AGENT_TOKEN is not set') }]);
  });

  it('stops asking when the backend shuts down', async () => {
    service.replies = [async () => { throw new TypeError('fetch failed'); }];
    service.onApplicationShutdown();

    await expect(service.logXbotModeAtStart()).resolves.toBe('stopped');

    expect(service.calls).toHaveLength(0);
  });

  it('runs on the master backend only, and never makes the start wait', async () => {
    (PM.isRunning as jest.Mock).mockReturnValue(true);
    (PM.isMasterBackend as jest.Mock).mockReturnValue(false);
    expect(service.onApplicationBootstrap()).toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));
    expect(service.calls).toHaveLength(0);

    (PM.isMasterBackend as jest.Mock).mockReturnValue(true);
    expect(service.onApplicationBootstrap()).toBeUndefined();
    await new Promise((resolve) => setImmediate(resolve));
    expect(service.calls).toHaveLength(1);
  });

  it('never lets a failure of the look at start escape', async () => {
    const failing = new StartXbot(new PyxbotAgentKeysService());
    jest.spyOn(failing, 'logXbotModeAtStart').mockRejectedValue(new RangeError('boom'));
    (PM.isRunning as jest.Mock).mockReturnValue(false);

    failing.onApplicationBootstrap();
    await new Promise((resolve) => setImmediate(resolve));

    expect(logged).toEqual([{ level: 'warn', text: 'Could not read how the XBot agent runs (RangeError)' }]);
  });
});
