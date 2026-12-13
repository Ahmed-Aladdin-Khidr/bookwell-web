import { CampaignAttribution } from "./campaign";
import { AnalyticsApi } from "@aladdin/bookwell-contract/client";
import { publicConfiguration } from "../api/configuration";
import { UsageCollector } from "./usage";
let storageFailureOptOut = false;
export const analyticsOptOutKey = "bookwell.analytics.optOut";
export const analyticsConsentKey = "bookwell.analytics.consent.v1";
const consentLifetime = 180 * 24 * 60 * 60 * 1000;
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
    if (localStorage.getItem(analyticsOptOutKey) === "1") return false;
    const record = JSON.parse(
      localStorage.getItem(analyticsConsentKey) || "null",
    );
    return (
      record?.version === 1 &&
      record.accepted === true &&
      Object.keys(record).sort().join(",") === "accepted,at,version" &&
      Number.isSafeInteger(record.at) &&
      record.at <= Date.now() &&
      record.at > Date.now() - consentLifetime
    );
  } catch {
    return false;
  }
}
const attribution = new CampaignAttribution(() => sessionStorage);
const api = new AnalyticsApi(publicConfiguration());
export const usage = new UsageCollector(
  {
    allowed: analyticsAllowed,
    campaign: () => attribution.current(analyticsAllowed(), location.search),
    clearCampaign: () => attribution.clear(),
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
    if (
      (event.key === analyticsOptOutKey ||
        event.key === analyticsConsentKey ||
        event.key === null) &&
      !analyticsAllowed()
    )
      usage.clear();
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
    // Block first so a partial write cannot accidentally grant consent.
    localStorage.setItem(analyticsOptOutKey, "1");
    localStorage.setItem(
      analyticsConsentKey,
      JSON.stringify({ version: 1, accepted: enabled, at: Date.now() }),
    );
    if (enabled) localStorage.setItem(analyticsOptOutKey, "0");
    storageFailureOptOut = false;
    if (!enabled) usage.clear();
  } catch (error) {
    storageFailureOptOut = true;
    usage.clear();
    throw error;
  }
}
