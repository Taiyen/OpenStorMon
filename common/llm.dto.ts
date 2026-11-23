import { BasicResponseDTO } from './basicResponse.dto';

export enum LLM_DEFAULT_URL {
  openai = "https://api.openai.com/v1/chat/completions",
  anthropic = "https://api.anthropic.com/v1/messages",
  deepseek = "https://api.deepseek.com/chat/completions",
  watsonx = "https://us-south.ml.cloud.ibm.com/ml/v1/text/chat?version=2024-05-31"
}

export class LLMRequest {
  message: string;
  url?: string;
  history?: LLMMessage[];
  topicId?: number;
}

export class LLMMessage {
  role: string; // 'user' | 'assistant';
  message: string;
}

export class LLMResponse {
  topic: string; // topic of the conversation
  topicId?: number;
  message: string;
  url?: string; // for redirects
}

export class LLMSuggestionRequest {
  url: string;
}

export class LLMHistory {
  updated: string; // ISO date string
  topic: string; // e. g. "Information about vm-jirik"
  topicId?: number;
  messages: LLMMessage[];
}

export class LLMResponseDTO extends BasicResponseDTO {
  data: LLMResponse;
}

export class LLMSuggestionsResponseDTO extends BasicResponseDTO {
  data: {
    message: string; // welcome message
    suggestions: string[]; // array of suggestions
  }
}

export class LLMHistoryResponseDTO extends BasicResponseDTO {
  data: LLMHistory[];
}


