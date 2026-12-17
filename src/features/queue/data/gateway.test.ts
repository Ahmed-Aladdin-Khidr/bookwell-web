import { it, expect, vi, afterEach } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import { publicQueueGateway, patientQueueGateway } from "./gateway";
import { staffQueueGateway } from "./staff-gateway";
import { appointment } from "../../appointments/presentation/fixtures.test-support";
afterEach(() => vi.unstubAllGlobals());
const totals = {
  clinicDay: "2026-12-13",
  waiting: 0,
  inConsultation: 0,
  generatedAt: 1800000000000,
  refreshAfterSeconds: 15,
};
const row = {
  appointment: {
    ...appointment,
    status: "checked_in",
    checkedInAt: 1800000000000,
  },
  patient: {
    name: "PRIVATE patient",
    email: "patient@example.invalid",
    phone: "",
  },
  canManageConsultation: true,
};
it("keeps public reads bearer-free and private positions bound to the expected identity", async () => {
  const accessToken = vi.fn(async (_uid: string) => "synthetic-token"),
    fetcher = vi.fn(
      async (url: string) =>
        new Response(
          JSON.stringify(
            url.includes("/directory/")
              ? totals
              : {
                  queue: totals,
                  status: "checked_in",
                  position: 1,
                  practitionerAvailable: true,
                  clinicianInConsultation: false,
                  isCurrentClinicDay: true,
                },
          ),
        ),
    );
  vi.stubGlobal("fetch", fetcher);
  const signal = new AbortController().signal;
  await publicQueueGateway(appointment.clinic.slug).load(signal);
  await patientQueueGateway(
    { accessToken } as unknown as AuthGateway,
    "expected-patient",
    appointment.id,
  ).load(signal);
  expect(accessToken).toHaveBeenCalledExactlyOnceWith("expected-patient");
  const calls = fetcher.mock.calls as unknown as [string, RequestInit][];
  expect(new Headers(calls[0][1].headers).has("authorization")).toBe(false);
  expect(new Headers(calls[1][1].headers).get("authorization")).toBe(
    "Bearer synthetic-token",
  );
  for (const [, options] of calls)
    expect(options).toMatchObject({
      credentials: "omit",
      redirect: "error",
      cache: "no-store",
    });
});
it("refreshes requested staff windows from the first page, bounds each request and sends exact clinical consent bodies", async () => {
  let page = 0;
  const accessToken = vi.fn(async (_uid: string) => "synthetic-token"),
    fetcher = vi.fn(async (url: string, init: RequestInit) => {
      if (init.method === "GET") {
        page++;
        return new Response(
          JSON.stringify({
            queue: totals,
            arrivalRequests: 0,
            appointments: [row],
            nextAfter: page % 2 ? "opaque-cursor" : null,
          }),
        );
      }
      return new Response(JSON.stringify(row));
    });
  vi.stubGlobal("fetch", fetcher);
  const client = staffQueueGateway(
      { accessToken } as unknown as AuthGateway,
      "expected-doc",
      7,
    ),
    signal = new AbortController().signal;
  expect((await client.load(2, signal)).appointments).toHaveLength(1);
  await client.load(2, signal);
  for (const action of [
    "start_consultation",
    "complete_consultation",
    "confirm_arrival",
  ] as const)
    await client.act(
      action,
      appointment.id,
      signal,
      action === "confirm_arrival" ? "+12025550100" : undefined,
    );
  const calls = fetcher.mock.calls;
  expect(new URL(calls[0][0]).searchParams.get("after")).toBe(null);
  expect(new URL(calls[1][0]).searchParams.get("after")).toBe("opaque-cursor");
  expect(new URL(calls[2][0]).searchParams.get("after")).toBe(null);
  for (const [url, init] of calls) {
    expect(new Headers(init.headers).get("authorization")).toBe(
      "Bearer synthetic-token",
    );
    if (init.method === "GET")
      expect(new URL(url).searchParams.get("limit")).toBe("20");
  }
  expect(
    calls.slice(4).map(([, init]) => JSON.parse(init.body as string)),
  ).toEqual([
    { confirmStart: true },
    { confirmComplete: true },
    { confirmPresent: true, patientPhone: "+12025550100" },
  ]);
  expect(accessToken.mock.calls.every(([uid]) => uid === "expected-doc")).toBe(
    true,
  );
});
it("rejects malformed private queue projections before contacts can reach the UI", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(
      async () =>
        new Response(
          JSON.stringify({
            queue: totals,
            arrivalRequests: 0,
            appointments: [{ ...row, patient: { name: "PRIVATE" } }],
            nextAfter: null,
          }),
        ),
    ),
  );
  const client = staffQueueGateway(
    { accessToken: async () => "synthetic-token" } as unknown as AuthGateway,
    "staff",
    7,
  );
  await expect(client.load(1, new AbortController().signal)).rejects.toThrow();
});
