import type { AIProvider, ProviderStreamEvent, StreamInput } from "./AIProvider.js";

export class MockAIProvider implements AIProvider {
  async *streamResponse(input: StreamInput): AsyncGenerator<ProviderStreamEvent, void, undefined> {
    const historyHint = input.messages.length > 0 ? "I can use the prior context." : "This looks like a fresh session.";
    const generated = `Mock reply for model ${input.model}. ${historyHint} You asked: ${input.prompt}`;

    const words = generated.split(" ");
    for (const word of words) {
      yield {
        type: "delta",
        text: `${word} `,
      };
      await new Promise((resolve) => setTimeout(resolve, 25));
    }

    yield {
      type: "usage",
      usage: {
        promptTokens: Math.max(1, Math.ceil(input.prompt.length / 4)),
        completionTokens: Math.max(1, Math.ceil(generated.length / 4)),
        totalTokens: Math.max(1, Math.ceil((input.prompt.length + generated.length) / 4)),
      },
    };

    yield {
      type: "done",
      finishReason: "stop",
    };
  }
}
