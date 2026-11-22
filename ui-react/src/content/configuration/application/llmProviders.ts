import { LLM_DEFAULT_URL } from "@dto/llm.dto";
import { LLM_PROVIDER, llmProviderKey } from "@dto/settings.dto";

// Ollama's own port on the same machine, through its OpenAI interface
export const OLLAMA_DEFAULT_URL = "http://localhost:11434/v1/chat/completions";

export interface LlmProviderOption {
  label: string;
  value: string;
}

export function llmProviderOptions(): LlmProviderOption[] {
  return Object.entries(LLM_PROVIDER).map(([key, label]) => ({ label: label, value: key }));
}

// Older saved settings could store the label ('OpenAI') instead of the key; unknown values pass through.
export function llmProviderFormValue(stored: string): string {
  return llmProviderKey(stored) ?? stored;
}

// OpenAI sends it as the OpenAI-Project header, watsonx needs it; other providers ignore it
export function usesProjectId(provider: string | null | undefined): boolean {
  return provider === "openai" || provider === "watsonx";
}

export function projectIdHelp(provider: string | null | undefined): string | undefined {
  if (provider === "openai") return "Optional. An OpenAI project ID (proj_...); leave empty to use the key's default project.";
  if (provider === "watsonx") return "The watsonx.ai project the model runs in.";
  return undefined;
}


// The endpoint a newly picked provider starts with: the saved one when it is the saved provider, else its default
export function endpointForProvider(provider: string | null | undefined,
  saved: { provider?: string | null; endpoint?: string | null }): string | undefined {
  if (!provider) return undefined;
  if (provider === saved.provider && saved.endpoint) return saved.endpoint;
  if (provider === "ollama") return OLLAMA_DEFAULT_URL;
  return LLM_DEFAULT_URL[provider as keyof typeof LLM_DEFAULT_URL];
}
