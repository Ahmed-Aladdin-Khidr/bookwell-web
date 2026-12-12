import { it, expect, vi, beforeEach, afterEach } from "vitest";
import { analyticsAllowed, analyticsOptOutKey, usage } from "./browser";
beforeEach(() => {
  Reflect.deleteProperty(window, "doNotTrack");
  localStorage.clear();
  usage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: false }));
});
afterEach(() => {
  usage.clear();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(navigator, "doNotTrack");
  Reflect.deleteProperty(navigator, "globalPrivacyControl");
  Reflect.deleteProperty(window, "doNotTrack");
});
it("honors browser privacy signals and explicit persistent opt-out", () => {
  expect(analyticsAllowed()).toBe(true);
  Object.defineProperty(navigator, "doNotTrack", {
    configurable: true,
    value: "1",
  });
  expect(analyticsAllowed()).toBe(false);
  Reflect.deleteProperty(navigator, "doNotTrack");
  Object.defineProperty(navigator, "globalPrivacyControl", {
    configurable: true,
    value: true,
  });
  expect(analyticsAllowed()).toBe(false);
  Reflect.deleteProperty(navigator, "globalPrivacyControl");
  Object.defineProperty(window, "doNotTrack", {
    configurable: true,
    value: "1",
  });
  expect(analyticsAllowed()).toBe(false);
  Reflect.deleteProperty(window, "doNotTrack");
  localStorage.setItem(analyticsOptOutKey, "1");
  expect(analyticsAllowed()).toBe(false);
});
it("delivers telemetry only to the fixed public collector without cookies or authorization", async () => {
  const fetcher = vi.fn(async () => new Response(null, { status: 204 }));
  vi.stubGlobal("fetch", fetcher);
  usage.track("screen_view", "signin");
  await usage.flush();
  const [url, options] = fetcher.mock.calls[0] as unknown as [
    string,
    RequestInit,
  ];
  expect(url).toBe("https://api.booking.aladdinpop.com/v1/events");
  expect(options).toMatchObject({
    method: "POST",
    credentials: "omit",
    redirect: "error",
    cache: "no-store",
    keepalive: true,
  });
  expect(new Headers(options.headers).has("authorization")).toBe(false);
  expect(JSON.parse(String(options.body)).events[0]).toMatchObject({
    event: "screen_view",
    screen: "signin",
    platform: "web",
  });
  expect(localStorage.length).toBe(0);
});
