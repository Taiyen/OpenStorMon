import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { inheritedEnv } from '../../../process-manager/WorkerProcess';
import { XBOT_TOKEN_VAR, xbotServiceToken } from './pyxbot-agent.address';
import { XBOT_PACKAGE_DIR, xbotSkipReason } from './pyxbot-agent-install';
import { PYXBOT_AGENT_NAME, PYXBOT_AGENT_SCRIPT, getPyxbotAgentDefinition, resolvePyxbotAgentToken } from './pyxbot-agent-worker';

const TOKEN = 'service-token-for-tests-0123456789';

describe('pyxbot agent worker (the agent)', () => {
  let saved: Record<string, string | undefined>;
  let root: string;
  let statusFile: string;
  let warned: string[];
  let printed: string[];

  /** Every setting of the shell running the tests that the worker reads is set aside, so only the test's own count. */
  function ownNames(): string[] {
    return Object.keys(process.env).filter(
      (name) => name.startsWith('PYXBOT_AGENT_') || name === XBOT_TOKEN_VAR || name === 'APP_PORT',
    );
  }

  beforeEach(() => {
    saved = {};
    for (const name of ownNames()) {
      saved[name] = process.env[name];
      delete process.env[name];
    }
    root = fs.mkdtempSync(path.join(os.tmpdir(), 'pyxbotagent-root-'));
    statusFile = path.join(root, '.xormon', 'pyxbot-agent.status');
    fs.mkdirSync(path.join(root, '.venv/bin'), { recursive: true });
    fakePython('echo 3.12');
    fs.writeFileSync(path.join(root, 'run_service.py'), '');
    warned = [];
    printed = [];
    const print = (into: string[][]) => (...args: unknown[]) => {
      const line = args.map(String).join(' ');
      into.forEach((lines) => lines.push(line));
    };
    jest.spyOn(console, 'warn').mockImplementation(print([warned, printed]));
    jest.spyOn(console, 'log').mockImplementation(print([printed]));
    jest.spyOn(console, 'info').mockImplementation(print([printed]));
    jest.spyOn(console, 'error').mockImplementation(print([printed]));
  });

  /** A stand-in for the venv's python: the manager's probe only reads what it prints and how it exits. */
  function fakePython(body: string): void {
    fs.writeFileSync(path.join(root, '.venv/bin/python'), `#!/bin/sh\n${body}\n`, { mode: 0o755 });
  }

  function status(): unknown {
    return JSON.parse(fs.readFileSync(statusFile, 'utf8'));
  }

  afterEach(() => {
    jest.restoreAllMocks();
    fs.rmSync(root, { recursive: true, force: true });
    for (const name of ownNames()) {
      delete process.env[name];
    }
    Object.assign(process.env, saved);
  });

  it('runs run_service.py with the package\'s own virtualenv on 127.0.0.1:8610', () => {
    const worker = getPyxbotAgentDefinition('/logs', root, statusFile);

    expect(worker).toMatchObject({
      name: PYXBOT_AGENT_NAME,
      script: path.join(root, 'run_service.py'),
      cwd: root,
      interpreter: path.join(root, '.venv/bin/python'),
      instances: 1,
      logFile: '/logs/pyxbot-agent.log',
      errorLogFile: '/logs/pyxbot-agent-error.log',
    });
    expect(worker?.name).toBe('pyxbot-agent');
    expect(worker?.env).toMatchObject({ PYXBOT_AGENT_HOST: '127.0.0.1', PYXBOT_AGENT_PORT: '8610' });
  });

  it('gives the service only its own PYXBOT_AGENT_ variables, none of the manager\'s', () => {
    process.env.PYXBOT_AGENT_MODEL_OVERRIDE = '1';
    process.env.PYXBOT_AGENT_NG_TIMEOUT_S = '5';
    process.env.PYXBOT_AGENT_HOST = '0.0.0.0';
    process.env.PYXBOT_AGENT_PORT = '8611';
    process.env.PYXBOT_AGENT_NG_BASE_URL = 'https://ng.example:8443';
    process.env.PYXBOT_AGENT_NG_CA_FILE = '/etc/xormon/ng.pem';
    process.env.PYXBOT_AGENT_SERVICE_TOKEN = TOKEN;

    const worker = getPyxbotAgentDefinition('/logs', root, statusFile);
    const started = { ...inheritedEnv(worker!), ...worker?.env };

    expect(worker?.env).toEqual({
      PYXBOT_AGENT_SERVICE_TOKEN: process.env[XBOT_TOKEN_VAR],
      PYXBOT_AGENT_HOST: '127.0.0.1',
      PYXBOT_AGENT_PORT: '8610',
      PYXBOT_AGENT_NG_BASE_URL: 'https://127.0.0.1:8443',
      PYXBOT_AGENT_NG_CA_FILE: path.join(os.homedir(), '.xormon', 'ng-https.crt'),
    });
    expect(Object.keys(started).filter((name) => name.startsWith('PYXBOT_AGENT_')).sort()).toEqual(
      ['PYXBOT_AGENT_HOST', 'PYXBOT_AGENT_NG_BASE_URL', 'PYXBOT_AGENT_NG_CA_FILE', 'PYXBOT_AGENT_PORT', 'PYXBOT_AGENT_SERVICE_TOKEN'],
    );
    expect(started.PYXBOT_AGENT_SERVICE_TOKEN).not.toBe(TOKEN);
    expect(started.PATH).toBe(process.env.PATH);
  });

  it('needs no token setting: one start makes one token, and the backends and the service get the same', () => {
    process.env[XBOT_TOKEN_VAR] = 'left-over-of-an-earlier-start-0123456789';

    const token = resolvePyxbotAgentToken();
    const worker = getPyxbotAgentDefinition('/logs', root, statusFile);

    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(process.env[XBOT_TOKEN_VAR]).toBe(token);
    expect(xbotServiceToken()).toBe(token);
    expect(worker?.env?.PYXBOT_AGENT_SERVICE_TOKEN).toBe(token);
    // the next start of the manager makes a new one
    expect(resolvePyxbotAgentToken()).not.toBe(token);
  });

  it('is started without any token setting even before the start made the token', () => {
    const worker = getPyxbotAgentDefinition('/logs', root, statusFile);

    expect(worker?.env?.PYXBOT_AGENT_SERVICE_TOKEN).toMatch(/^[0-9a-f]{64}$/);
    expect(process.env[XBOT_TOKEN_VAR]).toBe(worker?.env?.PYXBOT_AGENT_SERVICE_TOKEN);
  });

  it('makes its own token even when PYXBOT_AGENT_SERVICE_TOKEN is set', () => {
    process.env.PYXBOT_AGENT_SERVICE_TOKEN = TOKEN;

    const token = resolvePyxbotAgentToken();

    expect(token).toMatch(/^[0-9a-f]{64}$/);
    expect(process.env[XBOT_TOKEN_VAR]).toBe(token);
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)?.env?.PYXBOT_AGENT_SERVICE_TOKEN).toBe(token);
  });

  it('never writes the token to the log', () => {
    const made = resolvePyxbotAgentToken();
    getPyxbotAgentDefinition('/logs', root, statusFile);
    fs.rmSync(path.join(root, 'run_service.py'));
    getPyxbotAgentDefinition('/logs', root, statusFile);
    const next = resolvePyxbotAgentToken();
    getPyxbotAgentDefinition('/logs', root, statusFile);

    expect(warned.join('\n')).toContain('pyxbot agent skipped');
    expect(printed.join('\n')).not.toContain(made);
    expect(printed.join('\n')).not.toContain(next);
  });

  it('points the service at this NG on 127.0.0.1 and at the certificate NG publishes', () => {
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)?.env).toMatchObject({
      PYXBOT_AGENT_NG_BASE_URL: 'https://127.0.0.1:8443',
      PYXBOT_AGENT_NG_CA_FILE: path.join(os.homedir(), '.xormon', 'ng-https.crt'),
    });

    process.env.APP_PORT = '3001';
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)?.env?.PYXBOT_AGENT_NG_BASE_URL).toBe('https://127.0.0.1:3001');
  });

  it('is not started without the virtualenv or the script', () => {
    fs.rmSync(path.join(root, 'run_service.py'));
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).toBeNull();

    fs.rmSync(path.join(root, '.venv'), { recursive: true });
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).toBeNull();
  });

  it('lives in server-nest/pyxbotagent, beside dist rather than in src', () => {
    // the tests run in server-nest, as the manager does
    expect(fs.existsSync(path.resolve(XBOT_PACKAGE_DIR, PYXBOT_AGENT_SCRIPT))).toBe(true);

    const here = process.cwd();
    const serverNest = fs.mkdtempSync(path.join(os.tmpdir(), 'server-nest-'));
    fs.symlinkSync(root, path.join(serverNest, 'pyxbotagent'));
    try {
      process.chdir(serverNest);
      expect(getPyxbotAgentDefinition('/logs', undefined, statusFile)).toMatchObject({
        script: path.join(serverNest, 'pyxbotagent', 'run_service.py'),
        interpreter: path.join(serverNest, 'pyxbotagent', '.venv/bin/python'),
      });
    } finally {
      process.chdir(here);
      fs.rmSync(serverNest, { recursive: true, force: true });
    }
  });

  it('says in plain words that the agent is not installed when its virtualenv is missing', () => {
    fs.rmSync(path.join(root, '.venv'), { recursive: true });

    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).toBeNull();

    const reason = 'The XBot agent is not installed on this server: its Python environment is missing '
      + '(see https://xormon.com/AI.php#agent).';
    expect(status()).toEqual({ state: 'skipped', reason, at: expect.any(String) });
    expect(new Date((status() as { at: string }).at).getTime()).not.toBeNaN();
    expect(xbotSkipReason(statusFile)).toBe(reason);
    expect(warned.join('\n')).toContain(`pyxbot agent skipped: ${reason}`);
  });

  it('is not started with a Python older than 3.11, and says which one it found', () => {
    fakePython('echo 3.9');

    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).toBeNull();

    expect(xbotSkipReason(statusFile)).toContain('needs Python 3.11 or newer (found 3.9)');
  });

  it('takes Python 3.11 and newer, and writes no status of its own when it can start', () => {
    fakePython('echo 3.11');
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).not.toBeNull();
    fakePython('echo 4.0');
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).not.toBeNull();

    expect(fs.existsSync(statusFile)).toBe(false);
  });

  it('tells a virtualenv that does not run from one that lacks its packages', () => {
    fs.writeFileSync(path.join(root, '.venv/bin/python'), '', { mode: 0o644 });
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).toBeNull();
    expect(xbotSkipReason(statusFile)).toContain("Python environment does not run");

    fakePython('echo 3.12; exit 1');
    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).toBeNull();
    expect(xbotSkipReason(statusFile)).toContain('install server-nest/pyxbotagent/requirements.txt');
  });

  it('does not hand the token to the Python check', () => {
    resolvePyxbotAgentToken();
    fakePython(`[ -z "$${XBOT_TOKEN_VAR}" ] || exit 3; echo 3.12`);

    expect(getPyxbotAgentDefinition('/logs', root, statusFile)).not.toBeNull();
  });
});
