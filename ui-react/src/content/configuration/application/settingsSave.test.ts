import { describe, expect, it } from 'vitest';
import { settingsSaveByPrefix } from './settingsSave';

describe('saving the AI settings per prefix', () => {
  it('splits the LLM_ and PYXBOT_ keys into two saves', () => {
    const save = settingsSaveByPrefix({
      LLM_ENABLED: 'true', LLM_MODEL: 'gpt-4.1', PYXBOT_MCP_ENABLED: 'false',
    }, 'PYXBOT');
    expect(save.llm).toEqual({ LLM_ENABLED: 'true', LLM_MODEL: 'gpt-4.1' });
    expect(save.pyxbot).toEqual({ PYXBOT_MCP_ENABLED: 'false' });
  });

  it('sends no PYXBOT_ save when its only field never had a value', () => {
    const save = settingsSaveByPrefix({
      LLM_MODEL: 'gpt-4.1', PYXBOT_MCP_ENABLED: undefined,
    }, 'PYXBOT');
    expect(Object.keys(save.pyxbot)).toHaveLength(0);
    expect(save.llm).toEqual({ LLM_MODEL: 'gpt-4.1' });
  });

  it('keeps null, which means "leave the stored key as it is"', () => {
    const save = settingsSaveByPrefix({ LLM_API_KEY: null }, 'PYXBOT');
    expect(save.llm).toEqual({ LLM_API_KEY: null });
  });
});
