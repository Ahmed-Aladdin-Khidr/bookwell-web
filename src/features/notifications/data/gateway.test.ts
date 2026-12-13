import { it, expect, vi, afterEach } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import { notificationGateway } from "./gateway";
import { page, item } from "../presentation/fixtures.test-support";
afterEach(() => vi.unstubAllGlobals());
it("binds inbox requests to the current UID, bounds paging and sends explicit read consent only", async () => {
  let reads = 0;
  const token = vi.fn(async (_uid: string) => "synthetic-token"),
    fetcher = vi.fn(
      async (_url: string, init: RequestInit) =>
        new Response(
          JSON.stringify(
            init.method === "GET"
              ? { ...page, nextAfter: ++reads % 2 ? "opaque-cursor" : null }
              : { ...item, readAt: 1800000000100 },
          ),
        ),
    );
  vi.stubGlobal("fetch", fetcher);
  const api = notificationGateway(
      { accessToken: token } as unknown as AuthGateway,
      "expected-user",
    ),
    signal = new AbortController().signal;
  expect((await api.load(2, true, signal)).notifications).toHaveLength(1);
  await api.load(1, false, signal);
  await api.read(7, signal);
  const calls = fetcher.mock.calls;
  for (const [, init] of calls) {
    expect(init).toMatchObject({
      cache: "no-store",
      credentials: "omit",
      redirect: "error",
    });
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer synthetic-token",
    );
  }
  expect(token.mock.calls.every(([uid]) => uid === "expected-user")).toBe(true);
  expect(new URL(calls[0][0]).searchParams.get("limit")).toBe("20");
  expect(new URL(calls[0][0]).searchParams.get("unreadOnly")).toBe("true");
  expect(new URL(calls[1][0]).searchParams.get("after")).toBe("opaque-cursor");
  expect(new URL(calls[2][0]).searchParams.has("after")).toBe(false);
  expect(calls[3][0]).toBe(
    "https://api.bookwell.aladdinpop.com/v1/me/notifications/7/read",
  );
  expect(JSON.parse(calls[3][1].body as string)).toEqual({ confirmRead: true });
});
it("rejects malformed inbox content and acknowledgements without persisted matching read state", async () => {
  const api = notificationGateway(
      { accessToken: async () => "synthetic-token" } as unknown as AuthGateway,
      "user",
    ),
    signal = new AbortController().signal;
  for (const body of [
    {
      ...page,
      notifications: [{ ...item, kind: "invalid_notification_kind" }],
    },
    { ...page, notifications: Array(51).fill(item) },
  ]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body))),
    );
    await expect(api.load(1, false, signal)).rejects.toThrow();
  }
  for (const body of [
    item,
    { ...item, id: 8, readAt: 1800000000100 },
    { ...item, readAt: 0 },
  ]) {
    vi.stubGlobal(
      "fetch",
      vi.fn(async () => new Response(JSON.stringify(body))),
    );
    await expect(api.read(7, signal)).rejects.toThrow();
  }
});

for (const kind of ["video_requested", "video_admitted"] as const) {
  it(`accepts typed ${kind} through the generated private inbox client`, async () => {
    const notification = { ...item, kind };
    vi.stubGlobal(
      "fetch",
      vi.fn(
        async () =>
          new Response(
            JSON.stringify({ ...page, notifications: [notification] }),
          ),
      ),
    );
    const api = notificationGateway(
      { accessToken: async () => "synthetic-token" } as unknown as AuthGateway,
      "user",
    );
    expect(
      (await api.load(1, false, new AbortController().signal)).notifications[0]
        .kind,
    ).toBe(kind);
  });
}
