import { encodingForModel, getEncoding } from "js-tiktoken";

const encoderByModel = new Map<string, ReturnType<typeof getEncoding>>();

function resolveTokenizerModel(model: string): string {
  if (model.startsWith("claude")) {
    return "gpt-4o-mini";
  }

  return model;
}

function getEncoder(model: string): ReturnType<typeof getEncoding> {
  const normalizedModel = resolveTokenizerModel(model);
  const cached = encoderByModel.get(normalizedModel);
  if (cached) {
    return cached;
  }

  try {
    const encoder = encodingForModel(normalizedModel as Parameters<typeof encodingForModel>[0]);
    encoderByModel.set(normalizedModel, encoder);
    return encoder;
  } catch {
    const fallback = getEncoding("cl100k_base");
    encoderByModel.set(normalizedModel, fallback);
    return fallback;
  }
}

export function countTokens(text: string, model: string): number {
  if (text.length === 0) {
    return 0;
  }

  try {
    const encoder = getEncoder(model);
    return encoder.encode(text).length;
  } catch {
    return Math.max(1, Math.ceil(text.length / 4));
  }
}
