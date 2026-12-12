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
  if (value?.response?.status === 503) return "unavailable";
  return "unknown";
}
export function startUsageAction(
  screen: UsageEvent["screen"],
  action: NonNullable<UsageEvent["action"]>,
) {
  const started = performance.now();
  let finished = false;
  recordUsage("action_attempt", screen, { action });
  return (outcome: UsageEvent["outcome"]) => {
    if (finished) return;
    finished = true;
    recordUsage(
      outcome === "success" ? "action_success" : "action_failure",
      screen,
      { action, outcome, duration: performance.now() - started },
    );
  };
}
