import { env } from "../../config/env.js";
import type { AIProvider } from "./providers/AIProvider.js";
import { AnthropicProvider } from "./providers/AnthropicProvider.js";
import { MockAIProvider } from "./providers/MockAIProvider.js";
import { OpenAIProvider } from "./providers/OpenAIProvider.js";

const mockProvider = new MockAIProvider();
const openAIProvider = env.OPENAI_API_KEY ? new OpenAIProvider(env.OPENAI_API_KEY) : null;
const anthropicProvider = env.ANTHROPIC_API_KEY ? new AnthropicProvider(env.ANTHROPIC_API_KEY) : null;

function providerForModel(model: string): AIProvider | null {
  if (model.startsWith("claude")) {
    return anthropicProvider;
  }

  if (model.startsWith("gpt") || model.startsWith("o")) {
    return openAIProvider;
  }

  return null;
}

export function resolveProvider(model: string): { provider: AIProvider; source: "mock" | "openai" | "anthropic" } {
  if (env.AI_MODE === "mock") {
    return { provider: mockProvider, source: "mock" };
  }

  const selected = providerForModel(model);
  if (selected) {
    if (model.startsWith("claude")) {
      return { provider: selected, source: "anthropic" };
    }

    return { provider: selected, source: "openai" };
  }

  if (env.AI_ENABLE_MOCK_FALLBACK) {
    return { provider: mockProvider, source: "mock" };
  }

  throw new Error(`No provider configured for model ${model}`);
}
