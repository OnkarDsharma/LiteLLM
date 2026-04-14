type LogLevel = "info" | "warn" | "error";

function write(level: LogLevel, event: string, data?: Record<string, unknown>): void {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...data,
  };

  const line = JSON.stringify(payload);
  if (level === "error") {
    console.error(line);
    return;
  }

  if (level === "warn") {
    console.warn(line);
    return;
  }

  console.log(line);
}

export function logInfo(event: string, data?: Record<string, unknown>): void {
  write("info", event, data);
}

export function logWarn(event: string, data?: Record<string, unknown>): void {
  write("warn", event, data);
}

export function logError(event: string, data?: Record<string, unknown>): void {
  write("error", event, data);
}
