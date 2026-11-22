jest.mock('../../users/User', () => ({ User: { getUserByRequest: jest.fn() } }));

import * as fs from 'fs';
import * as os from 'os';
import * as path from 'path';
import { resolveDocsPicturesDir } from '../doc-image.controller';
import { XBOT_PACKAGE_DIR, XBOT_STATUS_FILE, writeXbotStatus, xbotSkipReason } from './pyxbot-agent-install';

describe('what the process manager leaves about the agent', () => {
  let dir: string;
  let file: string;

  beforeEach(() => {
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'pyxbot-status-'));
    file = path.join(dir, 'home', '.xormon', 'pyxbot-agent.status');
  });

  afterEach(() => {
    fs.rmSync(dir, { recursive: true, force: true });
  });

  it('sits beside the manager\'s other state in ~/.xormon', () => {
    expect(XBOT_STATUS_FILE).toBe(path.join(os.homedir(), '.xormon', 'pyxbot-agent.status'));
  });

  it('gives the reason of a skip, and nothing once the agent was started', () => {
    writeXbotStatus('skipped', 'The XBot agent needs Python 3.11 or newer (found 3.9).', file);
    expect(xbotSkipReason(file)).toBe('The XBot agent needs Python 3.11 or newer (found 3.9).');

    writeXbotStatus('started', null, file);
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))).toEqual({ state: 'started', reason: null, at: expect.any(String) });
    expect(xbotSkipReason(file)).toBeNull();
  });

  it('gives nothing without a file, or from one it cannot read as its own', () => {
    expect(xbotSkipReason(file)).toBeNull();

    fs.mkdirSync(path.dirname(file), { recursive: true });
    for (const text of ['not json', '[]', 'null', '{"state":"skipped"}', '{"state":"skipped","reason":"   "}',
      JSON.stringify({ state: 'skipped', reason: 'x'.repeat(301) })]) {
      fs.writeFileSync(file, text);
      expect(xbotSkipReason(file)).toBeNull();
    }
  });

  it('puts a reason on one line', () => {
    writeXbotStatus('skipped', 'The XBot agent\nwas not started.\t', file);
    expect(xbotSkipReason(file)).toBe('The XBot agent was not started.');
  });

  it('never fails the manager when the status cannot be written', () => {
    jest.spyOn(console, 'warn').mockImplementation(() => undefined);
    fs.writeFileSync(path.join(dir, 'home'), 'a file where the directory should be');

    expect(() => writeXbotStatus('skipped', 'reason', file)).not.toThrow();
    expect(console.warn).toHaveBeenCalledWith(expect.stringContaining('could not write'));
    jest.restoreAllMocks();
  });
});

describe('the manual pictures', () => {
  it('are read from server-nest/pyxbotagent/data, which ships with the agent', () => {
    // the tests run in server-nest, as the backends do
    expect(resolveDocsPicturesDir()).toBe(path.resolve(XBOT_PACKAGE_DIR, 'data', 'docs', 'pics'));
    expect(fs.statSync(resolveDocsPicturesDir()).isDirectory()).toBe(true);
  });
});
