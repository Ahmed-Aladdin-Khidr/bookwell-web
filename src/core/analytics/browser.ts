import { AnalyticsApi } from "@aladdin/bookwell-contract/client";
import { publicConfiguration } from "../api/configuration";
import { UsageCollector } from "./usage";
let storageFailureOptOut = false;
export const analyticsOptOutKey = "bookwell.analytics.optOut";
export function privacySignalDetected() {
  if (typeof window === "undefined") return true;
  return (
    navigator.doNotTrack === "1" ||
    (navigator as Navigator & { globalPrivacyControl?: boolean })
      .globalPrivacyControl === true ||
    (window as Window & { doNotTrack?: string }).doNotTrack === "1"
  );
}
export function analyticsAllowed() {
  if (storageFailureOptOut || privacySignalDetected()) return false;
  try {
    return localStorage.getItem(analyticsOptOutKey) !== "1";
  } catch {
    return false;
  }
}
const api = new AnalyticsApi(publicConfiguration());
export const usage = new UsageCollector(
  {
    allowed: analyticsAllowed,
    language: () => (document.documentElement.lang === "ar" ? "ar" : "en"),
    device: () =>
      innerWidth < 600 ? "mobile" : innerWidth < 1024 ? "tablet" : "desktop",
    mode: () =>
      typeof matchMedia === "function" &&
      matchMedia("(display-mode: standalone)").matches
        ? "pwa"
        : "browser",
  },
  (batch) => api.submitEvents({ usageBatch: batch }, { keepalive: true }),
);
export function installUsageLifecycle(
  onExit: () => void = () => {},
  onUnexpectedError: () => void = () => {},
) {
  const hidden = () => {
    if (document.visibilityState === "hidden") void usage.flush();
  };
  const flush = () => {
    onExit();
    void usage.flush();
  };
  const preferences = (event: StorageEvent) => {
    if (event.key === analyticsOptOutKey && !analyticsAllowed()) usage.clear();
  };
  document.addEventListener("visibilitychange", hidden);
  window.addEventListener("pagehide", flush);
  window.addEventListener("storage", preferences);
  const unexpected = () => onUnexpectedError();
  window.addEventListener("error", unexpected);
  window.addEventListener("unhandledrejection", unexpected);
  return () => {
    document.removeEventListener("visibilitychange", hidden);
    window.removeEventListener("pagehide", flush);
    window.removeEventListener("storage", preferences);
    window.removeEventListener("error", unexpected);
    window.removeEventListener("unhandledrejection", unexpected);
    usage.clear();
  };
}

export function setAnalyticsPreference(enabled: boolean) {
  try {
    localStorage.setItem(analyticsOptOutKey, enabled ? "0" : "1");
    storageFailureOptOut = false;
    if (!enabled) usage.clear();
  } catch (error) {
    storageFailureOptOut = true;
    usage.clear();
    throw error;
  }
}
