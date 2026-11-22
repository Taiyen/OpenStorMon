import { describe, expect, it } from 'vitest';
import { endpointForProvider, llmProviderFormValue, llmProviderOptions, projectIdHelp, usesProjectId } from './llmProviders';

describe('LLM provider choices', () => {
  it('offers each provider once and stores its key', () => {
    expect(llmProviderOptions()).toEqual([
      { label: 'Ollama (self-hosted)', value: 'ollama' },
      { label: 'OpenAI', value: 'openai' },
      { label: 'Anthropic (Claude)', value: 'anthropic' },
      { label: 'DeepSeek', value: 'deepseek' },
      { label: 'WatsonX', value: 'watsonx' },
    ]);
  });

  it('starts the select on the key, also when an older page stored the label', () => {
    expect(llmProviderFormValue('openai')).toBe('openai');
    expect(llmProviderFormValue('OpenAI')).toBe('openai');
    expect(llmProviderFormValue('Ollama (self-hosted)')).toBe('ollama');
    expect(llmProviderFormValue('anthropic')).toBe('anthropic');
    expect(llmProviderFormValue('Anthropic (Claude)')).toBe('anthropic');
    expect(llmProviderFormValue('something-else')).toBe('something-else');
  });
});

describe("the Project ID field", () => {
  it("is offered only where a provider uses it (OpenAI header, watsonx project)", () => {
    expect(usesProjectId("openai")).toBe(true);
    expect(usesProjectId("watsonx")).toBe(true);
    for (const other of ["anthropic", "deepseek", "ollama", "", null, undefined]) {
      expect(usesProjectId(other)).toBe(false);
    }
  });

  it("explains what it is for each provider that uses it", () => {
    expect(projectIdHelp("openai")).toMatch(/OpenAI project/);
    expect(projectIdHelp("watsonx")).toMatch(/watsonx/);
    expect(projectIdHelp("anthropic")).toBeUndefined();
  });
});

describe('the endpoint a picked provider starts with', () => {
  const saved = { provider: 'ollama', endpoint: 'http://127.0.0.1:11434/v1/chat/completions' };

  it('is the provider\'s own address, whatever another provider had there', () => {
    expect(endpointForProvider('openai', saved)).toBe('https://api.openai.com/v1/chat/completions');
    expect(endpointForProvider('anthropic', saved)).toBe('https://api.anthropic.com/v1/messages');
    expect(endpointForProvider('deepseek', saved)).toBe('https://api.deepseek.com/chat/completions');
    expect(endpointForProvider('watsonx', saved)).toMatch(/^https:\/\/us-south\.ml\.cloud\.ibm\.com\/ml\/v1\/text\/chat/);
    expect(endpointForProvider('ollama', { provider: 'openai', endpoint: 'https://api.openai.com/v1/chat/completions' }))
      .toBe('http://localhost:11434/v1/chat/completions');
  });

  it('is the saved endpoint when the saved provider is picked again', () => {
    expect(endpointForProvider('ollama', saved)).toBe('http://127.0.0.1:11434/v1/chat/completions');
  });

  it('is left as it is when no provider is picked', () => {
    expect(endpointForProvider(undefined, saved)).toBeUndefined();
    expect(endpointForProvider('', saved)).toBeUndefined();
  });
});
