import type { UsageEvent } from "@aladdin/bookwell-contract/client";
import { usage } from "./browser";
export function recordUsage(
  event: UsageEvent["event"],
  screen: UsageEvent["screen"],
  details: Parameters<typeof usage.track>[2] = {},
) {
  try {
    usage.track(event, screen, details);
  } catch {
    /* telemetry never blocks the product */
  }
}
export function safeOutcome(error: unknown): UsageEvent["outcome"] {
  const value = error as {
    name?: unknown;
    code?: unknown;
    response?: { status?: unknown };
  } | null;
  const code = typeof value?.code === "string" ? value.code : "";
  if (
    value?.name === "AbortError" ||
    /cancelled|canceled|popup-closed/.test(code)
  )
    return "cancelled";
  if (value?.name === "TimeoutError") return "timeout";
  if (
    code === "auth/network-request-failed" ||
    (typeof navigator !== "undefined" && navigator.onLine === false)
  )
    return "network";
  if (value?.response?.status === 401 || value?.response?.status === 403)
    return "permission";
  if (value?.response?.status === 409) return "conflict";
  if (value?.response?.status === 400) return "validation";
  if (value?.response?.status === 503 || value?.response?.status === 429)
    return "unavailable";
  return "unknown";
}
const activeActions = new Set<() => void>();
export function abandonUsageActions() {
  for (const abandon of [...activeActions]) abandon();
}

export function startUsageAction(
  screen: UsageEvent["screen"],
  action: NonNullable<UsageEvent["action"]>,
) {
  const epoch = usage.epoch;
  const started = performance.now();
  let finished = false;
  recordUsage("action_attempt", screen, { action });
  const finish = (
    outcome: UsageEvent["outcome"],
    event?: UsageEvent["event"],
  ) => {
    if (finished) return;
    finished = true;
    activeActions.delete(abandon);
    if (epoch !== usage.epoch) return;
    recordUsage(
      event ?? (outcome === "success" ? "action_success" : "action_failure"),
      screen,
      { action, outcome, duration: performance.now() - started },
    );
  };
  const abandon = () => finish("cancelled", "flow_abandon");
  activeActions.add(abandon);
  return (outcome: UsageEvent["outcome"]) => finish(outcome);
}

export async function measureUsage<T>(
  screen: UsageEvent["screen"],
  action: NonNullable<UsageEvent["action"]>,
  operation: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const finish = startUsageAction(screen, action);
  try {
    const result = await operation();
    finish(signal?.aborted ? "cancelled" : "success");
    return result;
  } catch (error) {
    finish(signal?.aborted ? "cancelled" : safeOutcome(error));
    throw error;
  }
}
export async function measureLoad<T>(
  screen: UsageEvent["screen"],
  operation: () => Promise<T>,
  signal?: AbortSignal,
): Promise<T> {
  const epoch = usage.epoch,
    allowed = usage.allowed;
  const started = performance.now();
  try {
    const result = await operation();
    if (allowed && epoch === usage.epoch && !signal?.aborted)
      recordUsage("load_complete", screen, {
        outcome: "success",
        duration: performance.now() - started,
      });
    return result;
  } catch (error) {
    const outcome = safeOutcome(error);
    if (
      allowed &&
      epoch === usage.epoch &&
      !signal?.aborted &&
      outcome !== "cancelled"
    )
      recordUsage("app_error", screen, {
        outcome,
        duration: performance.now() - started,
      });
    throw error;
  }
}
