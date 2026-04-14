export type ChatEvent =
  | { type: "meta"; data: unknown }
  | { type: "delta"; data: { chunk: string } }
  | { type: "done"; data: unknown }
  | { type: "error"; data: { code?: string; message?: string } }
  | { type: "heartbeat"; data: unknown };

export type ActivePass = {
  id: string;
  status: string;
  startTime: string;
  endTime: string;
  tokenLimit: number;
  tokensUsed: number;
  tokensRemaining: number;
  secondsRemaining: number;
};

export type ModelOption = {
  id: string;
  label: string;
  provider: string;
  teaser: string;
};

export const MODEL_OPTIONS: ModelOption[] = [
  {
    id: "gpt-4o-mini",
    label: "GPT-4o Mini",
    provider: "OpenAI",
    teaser: "Fast and low-cost general assistant.",
  },
  {
    id: "gpt-4o",
    label: "GPT-4o",
    provider: "OpenAI",
    teaser: "Higher quality reasoning and writing.",
  },
  {
    id: "claude-3-5-sonnet",
    label: "Claude 3.5 Sonnet",
    provider: "Anthropic",
    teaser: "Strong long-form and coding responses.",
  },
  {
    id: "gemini-1.5-pro",
    label: "Gemini 1.5 Pro",
    provider: "Google",
    teaser: "Large context reasoning and multimodal support.",
  },
  {
    id: "mistral-large",
    label: "Mistral Large",
    provider: "Mistral",
    teaser: "Balanced enterprise-grade assistant model.",
  },
];

const API_BASE_URL = import.meta.env.VITE_API_BASE_URL ?? "http://localhost:4000";

function parseSseBuffer(buffer: string): { events: ChatEvent[]; remainder: string } {
  const parts = buffer.split("\n\n");
  const complete = parts.slice(0, -1);
  const remainder = parts.length > 0 ? parts[parts.length - 1] : "";
  const events: ChatEvent[] = [];

  for (const block of complete) {
    const lines = block.split("\n");
    const eventLine = lines.find((line) => line.startsWith("event:"));
    const dataLine = lines.find((line) => line.startsWith("data:"));
    if (!eventLine || !dataLine) {
      continue;
    }

    const type = eventLine.slice("event:".length).trim() as ChatEvent["type"];
    const json = dataLine.slice("data:".length).trim();

    try {
      events.push({ type, data: JSON.parse(json) } as ChatEvent);
    } catch {
      continue;
    }
  }

  return { events, remainder };
}

export async function fetchActivePass(token: string): Promise<ActivePass | null> {
  const response = await fetch(`${API_BASE_URL}/api/passes/active`, {
    headers: {
      Authorization: `Bearer ${token}`,
    },
    credentials: "include",
  });

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error("Failed to fetch active pass");
  }

  const payload = (await response.json()) as { activePass: ActivePass };
  return payload.activePass;
}

export async function streamChat(params: {
  token: string;
  passId: string;
  message: string;
  model: string;
  onEvent: (event: ChatEvent) => void;
}): Promise<void> {
  const response = await fetch(`${API_BASE_URL}/api/chat`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${params.token}`,
    },
    credentials: "include",
    body: JSON.stringify({
      passId: params.passId,
      message: params.message,
      model: params.model,
    }),
  });

  if (!response.ok || !response.body) {
    throw new Error("Unable to start chat stream");
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";

  while (true) {
    const { done, value } = await reader.read();
    if (done) {
      break;
    }

    buffer += decoder.decode(value, { stream: true });
    const parsed = parseSseBuffer(buffer);
    buffer = parsed.remainder;

    for (const event of parsed.events) {
      params.onEvent(event);
    }
  }
}

export async function createCheckoutSession(token: string): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/billing/checkout-session`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${token}`,
    },
    credentials: "include",
  });

  if (!response.ok) {
    throw new Error("Unable to create checkout session");
  }

  const payload = (await response.json()) as { checkoutUrl: string };
  return payload.checkoutUrl;
}

export async function claimFreePass(token: string, freeToken: string): Promise<{ activePass: ActivePass; issued: boolean }> {
  const response = await fetch(`${API_BASE_URL}/api/passes/free-token`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    credentials: "include",
    body: JSON.stringify({ freeToken }),
  });

  if (!response.ok) {
    const payload = (await response.json().catch(() => null)) as { error?: { message?: string } } | null;
    throw new Error(payload?.error?.message ?? "Unable to claim free pass");
  }

  return (await response.json()) as { activePass: ActivePass; issued: boolean };
}

export async function createDevToken(userId = "dev-user"): Promise<string> {
  const response = await fetch(`${API_BASE_URL}/api/dev/login`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
    },
    body: JSON.stringify({ userId }),
  });

  if (!response.ok) {
    throw new Error("Unable to create dev token");
  }

  const payload = (await response.json()) as { token: string };
  return payload.token;
}
