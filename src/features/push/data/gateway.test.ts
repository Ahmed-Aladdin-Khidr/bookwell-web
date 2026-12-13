import { afterEach, it, expect, vi } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import { pushGateway } from "./gateway";
const id = "12345678-1234-4234-8234-123456789abc";
const installation = {
  installationId: id,
  version: 1,
  enabled: true,
  transport: "webpush",
  language: "en",
  updatedAt: 1800000000000,
};
afterEach(() => vi.unstubAllGlobals());
it("sends private delivery material only in authenticated bodies and validates scoped status", async () => {
  const token = vi.fn(async (_uid: string) => "synthetic-token"),
    calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string, init: RequestInit) => {
      calls.push({ url, init });
      return Response.json(
        url.endsWith("/configuration")
          ? {
              webAvailable: true,
              androidAvailable: false,
              vapidPublicKey: "x".repeat(87),
            }
          : url.endsWith("/test")
            ? { queued: true }
            : installation,
      );
    }),
  );
  const client = pushGateway(
      { accessToken: token } as unknown as AuthGateway,
      "expected-user",
    ),
    signal = new AbortController().signal;
  await client.configuration(signal);
  await client.load(id, signal);
  await client.register(
    {
      installationId: id,
      requestId: "11111111-1111-4111-8111-111111111111",
      expectedVersion: 0,
      confirmPermission: true,
      language: "en",
      endpoint: "https://fcm.googleapis.com/fcm/send/PRIVATE_SYNTHETIC",
      p256dh: "x".repeat(87),
      auth: "a".repeat(22),
    },
    signal,
  );
  await client.test(id, signal);
  await client.disable(id, 1, signal);
  for (const call of calls) {
    expect(call.init).toMatchObject({
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
    expect(new Headers(call.init.headers).get("authorization")).toBe(
      "Bearer synthetic-token",
    );
    expect(call.url).not.toContain("PRIVATE_SYNTHETIC");
    expect(new URL(call.url).search).toBe("");
  }
  expect(token.mock.calls.every(([uid]) => uid === "expected-user")).toBe(true);
  expect(JSON.parse(calls[2].init.body as string).endpoint).toContain(
    "PRIVATE_SYNTHETIC",
  );
  expect(JSON.parse(calls[4].init.body as string)).toMatchObject({
    confirmDisable: true,
    expectedVersion: 1,
  });
});
it("rejects malformed configuration, another installation, and false delivery receipts", async () => {
  const client = pushGateway(
      { accessToken: async () => "synthetic" } as unknown as AuthGateway,
      "synthetic",
    ),
    signal = new AbortController().signal;
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        webAvailable: true,
        androidAvailable: false,
        vapidPublicKey: null,
        privateKey: "MUST_NOT_PASS",
      }),
    ),
  );
  await expect(client.configuration(signal)).rejects.toThrow(
    "invalid_push_response",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () =>
      Response.json({
        ...installation,
        installationId: "11111111-1111-4111-8111-111111111111",
      }),
    ),
  );
  await expect(client.load(id, signal)).rejects.toThrow(
    "invalid_push_response",
  );
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({ queued: false })),
  );
  await expect(client.test(id, signal)).rejects.toThrow(
    "invalid_push_response",
  );
});
