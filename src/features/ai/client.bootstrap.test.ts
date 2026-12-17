import { afterEach, expect, it, vi } from "vitest";
import { hostedAiClient } from "./client";
import type { AuthGateway } from "../../core/auth/gateway";
afterEach(() => vi.unstubAllGlobals());
it("does not fetch AI configuration when the normal account bootstrap fails", async () => {
  const fetcher = vi.fn(
    async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response("{}", { status: 503 }),
  );
  vi.stubGlobal("fetch", fetcher);
  const auth = {
    accessToken: vi.fn(async () => "synthetic-token"),
  } as unknown as AuthGateway;
  await expect(
    hostedAiClient(
      auth,
      "synthetic-uid",
      "en",
      async () => "synthetic-attestation",
    ).configuration(new AbortController().signal),
  ).rejects.toBeDefined();
  expect(fetcher).toHaveBeenCalledTimes(1);
  expect(String(fetcher.mock.calls[0]?.[0])).toBe(
    "https://api.bookwell.aladdinpop.com/v1/session",
  );
});
