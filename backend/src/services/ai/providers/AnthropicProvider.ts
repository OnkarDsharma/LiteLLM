import Anthropic from "@anthropic-ai/sdk";

import type { AIProvider, ProviderStreamEvent, StreamInput } from "./AIProvider.js";

export class AnthropicProvider implements AIProvider {
  private readonly client: Anthropic;

  constructor(apiKey: string) {
    this.client = new Anthropic({ apiKey });
  }

  async *streamResponse(input: StreamInput): AsyncGenerator<ProviderStreamEvent, void, undefined> {
    const systemPrompt = input.messages
      .filter((message) => message.role === "system")
      .map((message) => message.content)
      .join("\n\n")
      .trim();

    const history = input.messages
      .filter((message): message is { role: "user" | "assistant"; content: string } => message.role !== "system")
      .map((message) => ({
        role: message.role,
        content: message.content,
      }));

    const response = await this.client.messages.create({
      model: input.model,
      max_tokens: 1024,
      system: systemPrompt.length > 0 ? systemPrompt : undefined,
      messages: [
        ...history,
        {
          role: "user",
          content: input.prompt,
        },
      ],
    });

    const text = response.content
      .filter((block) => block.type === "text")
      .map((block) => block.text)
      .join(" ");

    const words = text.split(/\s+/).filter(Boolean);
    for (const word of words) {
      yield {
        type: "delta",
        text: `${word} `,
      };
    }

    yield {
      type: "usage",
      usage: {
        promptTokens: response.usage.input_tokens,
        completionTokens: response.usage.output_tokens,
        totalTokens: response.usage.input_tokens + response.usage.output_tokens,
      },
    };

    yield {
      type: "done",
      finishReason: response.stop_reason ?? "stop",
    };
  }
}
