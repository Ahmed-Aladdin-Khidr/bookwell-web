import { afterEach, expect, it, vi } from "vitest";
import { publicConfiguration } from "./configuration";
afterEach(() => vi.unstubAllGlobals());
it("rejects old, marketing, insecure, spoofed and private credential destinations before fetch", async () => {
  const fetcher = vi.fn();
  vi.stubGlobal("fetch", fetcher);
  for (const target of [
    "https://api.booking.aladdinpop.com/v1/health",
    "https://bookwell.aladdinpop.com/v1/health",
    "http://api.bookwell.aladdinpop.com/v1/health",
    "https://api.bookwell.aladdinpop.com.evil.invalid/v1/health",
    "https://api.bookwell.aladdinpop.com:444/v1/health",
    "https://name:secret@api.bookwell.aladdinpop.com/v1/health",
    "https://api.bookwell.aladdinpop.com/v2/health",
  ])
    await expect(publicConfiguration().fetchApi!(target)).rejects.toThrow(
      "invalid_api_destination",
    );
  expect(fetcher).not.toHaveBeenCalled();
});
it("uses only the verified new API with no cookies, redirects or caching", async () => {
  const fetcher = vi.fn(async () => new Response("{}"));
  vi.stubGlobal("fetch", fetcher);
  await publicConfiguration().fetchApi!(
    "https://api.bookwell.aladdinpop.com/v1/health",
    { credentials: "include", redirect: "follow", cache: "force-cache" },
  );
  expect(fetcher).toHaveBeenCalledWith(
    "https://api.bookwell.aladdinpop.com/v1/health",
    expect.objectContaining({
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    }),
  );
});
