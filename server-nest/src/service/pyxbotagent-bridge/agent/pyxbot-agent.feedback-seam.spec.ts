// Cross-checks that the window's shared builder (xbotFeedbackBodyOf) produces a body Nest's schema actually accepts.
jest.mock('../../configuration/llmSettings', () => ({ readLlmSettings: jest.fn() }));
jest.mock('../../public/ApiKey', () => ({ ApiKey: {} }));
jest.mock('../../configuration/PM', () => ({ PM: { isRunning: jest.fn(), isMasterBackend: jest.fn() } }));
jest.mock('../../users/User', () => ({ User: { getUserByRequest: jest.fn() } }));

import { readFileSync } from 'fs';
import { join } from 'path';
import { Logger } from '@nestjs/common';
import { xbotFeedbackBodyOf } from '@dto/pyxbot-agent.dto';
import { PyxbotAgentKeysService } from './pyxbot-agent-keys.service';
import { PyxbotAgentService, XBOT_FEEDBACK_BODY_SCHEMA } from './pyxbot-agent.service';
import { FEEDBACK_SCHEMA_VERSION } from './pyxbot-agent.types';

// Same fixture ui-react's own tests use.
const WINDOW_ANSWER = JSON.parse(
  readFileSync(join(__dirname, '../../../../../ui-react/src/content/aiChat/test/__fixtures__/message-all-blocks.json'), 'utf8'),
);
const RATED = { threadId: WINDOW_ANSWER.thread_id, turnSeq: WINDOW_ANSWER.turn_seq, messageId: WINDOW_ANSWER.id };
const USER = { user_id: 7, timezone: 'Europe/Prague', groups: [{ group_id: 3 }] };
const CLIENT = { kind: 'ng-ui' as const, name: null, version: null };
const ENV_NAMES = ['XORMON_PYXBOT_AGENT_TOKEN', 'DB_DATABASE', 'NODE_ENV'];

class TestableXbot extends PyxbotAgentService {
  public calls: { url: string; init: RequestInit }[] = [];

  protected fetchXbot(url: string, init: RequestInit): Promise<globalThis.Response> {
    this.calls.push({ url, init });
    const receipt = { schema_version: FEEDBACK_SCHEMA_VERSION, recorded: true, ok: true };
    return Promise.resolve(new Response(JSON.stringify(receipt), { status: 200, headers: { 'Content-Type': 'application/json' } }));
  }
}

describe('the rating body across the window and Nest', () => {
  const savedEnv: Record<string, string | undefined> = {};

  beforeEach(() => {
    for (const name of ENV_NAMES) {
      savedEnv[name] = process.env[name];
    }
    process.env['XORMON_PYXBOT_AGENT_TOKEN'] = 'service-token-for-tests-0123456789';
    process.env['DB_DATABASE'] = 'lab-40';
    process.env['NODE_ENV'] = 'development';
    jest.spyOn(Logger.prototype, 'log').mockImplementation(() => undefined);
    jest.spyOn(Logger.prototype, 'warn').mockImplementation(() => undefined);
  });

  afterEach(() => {
    jest.restoreAllMocks();
    for (const name of ENV_NAMES) {
      if (savedEnv[name] === undefined) {
        delete process.env[name];
      } else {
        process.env[name] = savedEnv[name];
      }
    }
  });

  it('every body the window builds passes Nest\'s check as it is sent', () => {
    for (const body of [
      xbotFeedbackBodyOf(RATED, 'correct'),
      xbotFeedbackBodyOf(RATED, 'wrong', '  it should have listed the containers  '),
      xbotFeedbackBodyOf(RATED, 'wrong', 'x'.repeat(900)),
      xbotFeedbackBodyOf({ ...RATED, messageId: '' }, 'correct'),
    ]) {
      const sent = JSON.parse(JSON.stringify(body));
      expect(XBOT_FEEDBACK_BODY_SCHEMA.validate(sent, { convert: false }).error).toBeUndefined();
    }
  });

  it('the answer\'s id travels on to the agent, which files the rating only for that answer', async () => {
    const service = new TestableXbot(new PyxbotAgentKeysService());
    const answer = await service.feedback(USER, JSON.parse(JSON.stringify(xbotFeedbackBodyOf(RATED, 'wrong', 'CPU, not memory'))), CLIENT);

    expect(answer.status).toBe(200);
    const sent = JSON.parse(String(service.calls[0].init.body));
    expect(sent.turn).toBe(WINDOW_ANSWER.turn_seq);
    expect(sent.message_id).toBe(WINDOW_ANSWER.id);
    expect(sent.note).toBe('CPU, not memory');
  });

  it('counter-example: the window\'s former body (turn_seq instead of turn) is refused, and so is an id that is not an answer\'s', () => {
    const former = { thread_id: RATED.threadId, turn_seq: RATED.turnSeq, message_id: RATED.messageId, verdict: 'correct' };
    expect(XBOT_FEEDBACK_BODY_SCHEMA.validate(former, { convert: false }).error).toBeDefined();
    const notAnId = { ...xbotFeedbackBodyOf(RATED, 'correct'), message_id: 'pending-1' };
    expect(XBOT_FEEDBACK_BODY_SCHEMA.validate(notAnId, { convert: false }).error).toBeDefined();
  });
});
