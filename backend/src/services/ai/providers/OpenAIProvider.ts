import OpenAI from "openai";

import type { AIProvider, ProviderStreamEvent, StreamInput } from "./AIProvider.js";

export class OpenAIProvider implements AIProvider {
  private readonly client: OpenAI;

  constructor(apiKey: string) {
    this.client = new OpenAI({ apiKey });
  }

  async *streamResponse(input: StreamInput): AsyncGenerator<ProviderStreamEvent, void, undefined> {
    const stream = await this.client.chat.completions.create({
      model: input.model,
      messages: [
        ...input.messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
        {
          role: "user",
          content: input.prompt,
        },
      ],
      temperature: 0.7,
      stream: true,
      stream_options: {
        include_usage: true,
      },
    });

    for await (const chunk of stream) {
      const text = chunk.choices[0]?.delta?.content ?? "";
      if (text.length > 0) {
        yield {
          type: "delta",
          text,
        };
      }

      if (chunk.usage) {
        yield {
          type: "usage",
          usage: {
            promptTokens: chunk.usage.prompt_tokens ?? 0,
            completionTokens: chunk.usage.completion_tokens ?? 0,
            totalTokens: chunk.usage.total_tokens ?? 0,
          },
        };
      }

      const finishReason = chunk.choices[0]?.finish_reason;
      if (finishReason) {
        yield {
          type: "done",
          finishReason,
        };
      }
    }
  }
}
