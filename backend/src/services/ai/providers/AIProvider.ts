import type { ChatMessage } from "../../chatSessionService.js";

export type StreamInput = {
  model: string;
  messages: ChatMessage[];
  prompt: string;
};

export type TokenUsage = {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
};

export type ProviderStreamEvent =
  | {
      type: "delta";
      text: string;
    }
  | {
      type: "usage";
      usage: TokenUsage;
    }
  | {
      type: "done";
      finishReason?: string;
    };

export interface AIProvider {
  streamResponse(input: StreamInput): AsyncGenerator<ProviderStreamEvent, void, undefined>;
}
