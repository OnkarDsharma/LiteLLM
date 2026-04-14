import { FormEvent, useEffect, useMemo, useState } from "react";

import {
  claimFreePass,
  createDevToken,
  createCheckoutSession,
  fetchActivePass,
  MODEL_OPTIONS,
  streamChat,
  type ActivePass,
  type ChatEvent,
} from "./lib/api";

type UiMessage = {
  role: "user" | "assistant";
  content: string;
};

type Screen = "landing" | "pricing" | "chat";

const DEFAULT_MODEL = "gpt-4o-mini";
const TOKEN_STORAGE_KEY = "timepass.jwt";
const FREE_TOKEN_STORAGE_KEY = "timepass.free-token";

function formatSeconds(seconds: number): string {
  const mins = Math.floor(seconds / 60);
  const secs = seconds % 60;
  return `${mins}m ${secs}s`;
}

function getRemainingSeconds(activePass: ActivePass | null, nowMs: number): number {
  if (!activePass) {
    return 0;
  }

  const endMs = new Date(activePass.endTime).getTime();
  return Math.max(0, Math.floor((endMs - nowMs) / 1000));
}

export default function App(): JSX.Element {
  const [screen, setScreen] = useState<Screen>("landing");
  const [token, setToken] = useState("");
  const [pass, setPass] = useState<ActivePass | null>(null);
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [input, setInput] = useState("");
  const [messages, setMessages] = useState<UiMessage[]>([]);
  const [isGenerating, setIsGenerating] = useState(false);
  const [selectedModel, setSelectedModel] = useState(DEFAULT_MODEL);
  const [freeToken, setFreeToken] = useState("");
  const [status, setStatus] = useState("Paste a JWT token and load pass status.");

  useEffect(() => {
    const saved = localStorage.getItem(TOKEN_STORAGE_KEY);
    if (saved) {
      setToken(saved);
      setStatus("Restored token from local storage.");
    }

    const savedFreeToken = localStorage.getItem(FREE_TOKEN_STORAGE_KEY);
    if (savedFreeToken) {
      setFreeToken(savedFreeToken);
    }
  }, []);

  useEffect(() => {
    const url = new URL(window.location.href);
    const checkoutStatus = url.searchParams.get("checkout");

    if (!checkoutStatus) {
      return;
    }

    if (checkoutStatus === "success") {
      setScreen("pricing");
      setStatus("Payment successful. You can now load or claim your pass.");
      if (token.trim()) {
        void onLoadPass();
      }
    } else if (checkoutStatus === "cancel") {
      setStatus("Checkout was canceled.");
    }

    url.searchParams.delete("checkout");
    window.history.replaceState({}, "", url.toString());
  }, [token]);

  useEffect(() => {
    if (!token.trim()) {
      localStorage.removeItem(TOKEN_STORAGE_KEY);
      return;
    }

    localStorage.setItem(TOKEN_STORAGE_KEY, token.trim());
  }, [token]);

  useEffect(() => {
    if (!freeToken.trim()) {
      localStorage.removeItem(FREE_TOKEN_STORAGE_KEY);
      return;
    }

    localStorage.setItem(FREE_TOKEN_STORAGE_KEY, freeToken.trim());
  }, [freeToken]);

  useEffect(() => {
    if (!pass) {
      return;
    }

    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);

    return () => {
      window.clearInterval(timer);
    };
  }, [pass?.id]);

  useEffect(() => {
    if (!pass) {
      return;
    }

    if (getRemainingSeconds(pass, nowMs) > 0) {
      return;
    }

    setPass(null);
    setScreen("pricing");
    setStatus("Pass expired. Claim a free token or purchase a new pass.");
  }, [pass, nowMs]);

  useEffect(() => {
    if (!pass || !token.trim() || screen !== "chat") {
      return;
    }

    const poller = window.setInterval(() => {
      void (async () => {
        try {
          const active = await fetchActivePass(token.trim());
          if (!active) {
            setPass(null);
            setScreen("pricing");
            setStatus("No active pass found. Claim a free token or purchase a new pass.");
            return;
          }

          setPass(active);
        } catch {
          // Ignore transient polling failures; user still has latest known local state.
        }
      })();
    }, 30000);

    return () => {
      window.clearInterval(poller);
    };
  }, [pass?.id, token, screen]);

  const tokenUsagePct = useMemo(() => {
    if (!pass || pass.tokenLimit <= 0) {
      return 0;
    }
    return Math.min(100, Math.round((pass.tokensUsed / pass.tokenLimit) * 100));
  }, [pass]);

  async function onLoadPass(): Promise<void> {
    if (!token.trim()) {
      setStatus("Token is required before loading pass details.");
      return;
    }

    try {
      const active = await fetchActivePass(token.trim());
      setPass(active);
      setStatus(active ? "Active pass loaded." : "No active pass found for this token.");
      if (active) {
        setScreen("chat");
      }
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to load active pass.");
    }
  }

  async function onSubmit(event: FormEvent): Promise<void> {
    event.preventDefault();
    if (!pass) {
      setStatus("Load an active pass first.");
      return;
    }

    const prompt = input.trim();
    if (!prompt) {
      return;
    }

    const nextMessages: UiMessage[] = [...messages, { role: "user", content: prompt }, { role: "assistant", content: "" }];
    setMessages(nextMessages);
    setInput("");
    setIsGenerating(true);
    setStatus("Streaming response...");

    try {
      await streamChat({
        token: token.trim(),
        passId: pass.id,
        model: selectedModel,
        message: prompt,
        onEvent: (eventData: ChatEvent) => {
          if (eventData.type === "delta") {
            setMessages((prev) => {
              const updated = [...prev];
              const lastIndex = updated.length - 1;
              if (lastIndex >= 0 && updated[lastIndex].role === "assistant") {
                updated[lastIndex] = {
                  ...updated[lastIndex],
                  content: updated[lastIndex].content + eventData.data.chunk,
                };
              }
              return updated;
            });
          }

          if (eventData.type === "done") {
            setStatus("Response completed.");
            void onLoadPass();
          }

          if (eventData.type === "error") {
            setStatus(eventData.data.message ?? "Generation failed.");
          }
        },
      });
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Stream failed.");
    } finally {
      setIsGenerating(false);
    }
  }

  async function onStartCheckout(): Promise<void> {
    if (!token.trim()) {
      setStatus("Token is required before creating checkout.");
      return;
    }

    try {
      const checkoutUrl = await createCheckoutSession(token.trim());
      window.location.href = checkoutUrl;
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Failed to create checkout session.");
    }
  }

  async function onClaimFreePass(): Promise<void> {
    if (!token.trim()) {
      setStatus("JWT token is required before claiming a free pass.");
      return;
    }

    if (!freeToken.trim()) {
      setStatus("Enter free access token.");
      return;
    }

    try {
      const result = await claimFreePass(token.trim(), freeToken.trim());
      setPass(result.activePass);
      setStatus(result.issued ? "Free pass activated for 2 hours." : "Existing active pass reused.");
      setScreen("chat");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to claim free pass.");
    }
  }

  async function onGenerateDevToken(): Promise<void> {
    try {
      const nextToken = await createDevToken("dev-user");
      setToken(nextToken);
      setStatus("Generated dev token. Now claim free pass.");
    } catch (error) {
      setStatus(error instanceof Error ? error.message : "Unable to create dev token.");
    }
  }

  function onClearSession(): void {
    localStorage.removeItem(TOKEN_STORAGE_KEY);
    setToken("");
    setPass(null);
    setMessages([]);
    setStatus("Local session cleared.");
    setScreen("landing");
  }

  function onSelectModel(modelId: string): void {
    setSelectedModel(modelId);
    setScreen("pricing");
    setStatus("Model selected. Continue with free token or payment.");
  }

  function onBackToLanding(): void {
    setScreen("landing");
  }

  function onBackToPricing(): void {
    setScreen("pricing");
  }

  const selectedModelInfo = MODEL_OPTIONS.find((model) => model.id === selectedModel) ?? MODEL_OPTIONS[0];
  const remainingSeconds = getRemainingSeconds(pass, nowMs);

  if (screen === "landing") {
    return (
      <main className="app-shell">
        <section className="meteor-bg" />
        <div className="page-wrap">
          <header className="headline-card">
            <p className="kicker">TIME-PASS AI HUB</p>
            <h1>Premium LLM access for just 2 hours, on demand.</h1>
            <p>
              Pick a pro model, unlock a short pass, and use powerful AI without monthly lock-in. Built for focused sessions,
              quick tasks, and practical experimentation.
            </p>
          </header>

          <section className="model-grid">
            {MODEL_OPTIONS.map((model) => (
              <button key={model.id} className="model-card" onClick={() => onSelectModel(model.id)}>
                <div className="model-top">
                  <span className="provider-pill">{model.provider}</span>
                  <span className="pick-label">Select</span>
                </div>
                <h2>{model.label}</h2>
                <p>{model.teaser}</p>
              </button>
            ))}
          </section>
        </div>
      </main>
    );
  }

  if (screen === "pricing") {
    return (
      <main className="app-shell">
        <section className="meteor-bg" />
        <div className="page-wrap pricing-layout">
          <section className="pricing-card">
            <button className="ghost-btn" onClick={onBackToLanding}>
              Back to models
            </button>
            <p className="kicker">MODEL SELECTED</p>
            <h1>{selectedModelInfo.label}</h1>
            <p>{selectedModelInfo.teaser}</p>

            <div className="price-block">
              <div>
                <p className="price-title">2-Hour Pro Pass</p>
                <p className="price-note">Includes generous token cap and streaming access.</p>
              </div>
              <p className="price-value">$2.99</p>
            </div>

            <label>JWT TOKEN</label>
            <textarea
              value={token}
              onChange={(event) => setToken(event.target.value)}
              placeholder="Paste token or generate dev token"
            />

            <button className="outline-btn" onClick={() => void onGenerateDevToken()}>
              Generate Dev Token
            </button>

            <label>FREE PASS TOKEN</label>
            <input value={freeToken} onChange={(event) => setFreeToken(event.target.value)} placeholder="demo-free-2h" />

            <div className="action-stack">
              <button className="primary-btn" onClick={() => void onClaimFreePass()}>
                Use Free Token
              </button>
              <button className="accent-btn" onClick={() => void onStartCheckout()}>
                Pay & Continue
              </button>
              <button className="outline-btn" onClick={() => void onLoadPass()}>
                Load Existing Active Pass
              </button>
            </div>

            <p className="status-line">{status}</p>
          </section>
        </div>
      </main>
    );
  }

  return (
    <main className="app-shell">
      <section className="meteor-bg" />
      <div className="page-wrap chat-layout">
        <section className="side-panel">
          <button className="ghost-btn" onClick={onBackToPricing}>
            Back to pricing
          </button>
          <h2>{selectedModelInfo.label}</h2>
          <p className="panel-copy">{selectedModelInfo.provider} model is active for this session.</p>

          <div className="pass-box">
            <p className="box-title">Active Pass</p>
            {pass ? (
              <>
                <p className="id-line">{pass.id}</p>
                <p>Time left: {formatSeconds(remainingSeconds)}</p>
                <p>
                  Tokens: {pass.tokensUsed} / {pass.tokenLimit}
                </p>
                <div className="meter">
                  <span style={{ width: `${tokenUsagePct}%` }} />
                </div>
              </>
            ) : (
              <p>No active pass loaded.</p>
            )}
          </div>

          <button className="outline-btn" onClick={onClearSession}>
            Clear Local Session
          </button>
          <p className="status-line">{status}</p>
        </section>

        <section className="chat-panel">
          <header>
            <h1>Chat Workspace</h1>
            <span className="provider-pill">{selectedModelInfo.provider}</span>
          </header>

          <div className="chat-feed">
            {messages.length === 0 ? (
              <p className="empty-chat">Ask your first prompt to start the session.</p>
            ) : (
              messages.map((message, index) => (
                <article
                  key={`${message.role}-${index}`}
                  className={message.role === "user" ? "bubble bubble-user" : "bubble bubble-assistant"}
                >
                  {message.content || <span className="typing">...</span>}
                </article>
              ))
            )}
          </div>

          <form onSubmit={(event) => void onSubmit(event)} className="composer">
            <input
              value={input}
              onChange={(event) => setInput(event.target.value)}
              disabled={isGenerating}
              placeholder={isGenerating ? "Generating..." : "Type your message"}
            />
            <button type="submit" disabled={isGenerating}>
              Send
            </button>
          </form>
        </section>
      </div>
    </main>
  );
}
