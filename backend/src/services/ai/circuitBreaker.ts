type CircuitState = {
  failures: number;
  openedAt: number | null;
};

const stateByKey = new Map<string, CircuitState>();

function getState(key: string): CircuitState {
  const existing = stateByKey.get(key);
  if (existing) {
    return existing;
  }

  const created: CircuitState = {
    failures: 0,
    openedAt: null,
  };
  stateByKey.set(key, created);
  return created;
}

export function isCircuitOpen(key: string, cooldownMs: number, nowMs = Date.now()): boolean {
  const state = stateByKey.get(key);
  if (!state || state.openedAt === null) {
    return false;
  }

  if (nowMs - state.openedAt >= cooldownMs) {
    state.openedAt = null;
    state.failures = 0;
    return false;
  }

  return true;
}

export function registerFailure(
  key: string,
  failureThreshold: number,
  nowMs = Date.now()
): { opened: boolean; failures: number } {
  const state = getState(key);
  state.failures += 1;

  if (state.failures >= failureThreshold) {
    state.openedAt = nowMs;
    return { opened: true, failures: state.failures };
  }

  return { opened: false, failures: state.failures };
}

export function registerSuccess(key: string): void {
  const state = getState(key);
  state.failures = 0;
  state.openedAt = null;
}

export function resetCircuits(): void {
  stateByKey.clear();
}
