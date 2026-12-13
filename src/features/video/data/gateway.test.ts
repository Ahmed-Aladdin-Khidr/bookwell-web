import { afterEach, expect, it, vi } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import { videoGateway } from "./gateway";
const id = "11111111-1111-4111-8111-111111111111",
  epoch = "22222222-2222-4222-8222-222222222222",
  admittedEpoch = "33333333-3333-4333-8333-333333333333";
const state = (role: "patient" | "clinician" = "patient") => ({
  sessionId: id,
  epoch,
  state: "waiting",
  participant: role,
  expiresAt: 1800000900000,
  canAdmit: role === "clinician",
  canSignal: false,
  connectivity: "direct_only",
  iceServers: [],
  generatedAt: 1800000000000,
  refreshAfterSeconds: 3,
});
const signal = new AbortController().signal;
afterEach(() => vi.unstubAllGlobals());
it("binds patient operations to the selected identity and sends explicit request/end consent", async () => {
  const token = vi.fn(async (_uid: string) => "synthetic-token"),
    calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json({
      ...state(),
      ...(url.endsWith("/end") ? { state: "ended" } : {}),
    });
  });
  const client = videoGateway(
    { accessToken: token } as unknown as AuthGateway,
    "expected-user",
    { role: "patient", appointmentId: id },
  );
  await client.load(signal);
  await client.request("synthetic-request-1", signal);
  await client.session(id, signal);
  await client.end(id, epoch, signal);
  expect(calls.map((call) => call.url)).toEqual([
    `https://api.bookwell.aladdinpop.com/v1/me/appointments/${id}/video`,
    `https://api.bookwell.aladdinpop.com/v1/me/appointments/${id}/video`,
    `https://api.bookwell.aladdinpop.com/v1/video/${id}`,
    `https://api.bookwell.aladdinpop.com/v1/video/${id}/end`,
  ]);
  expect(JSON.parse(calls[1].init.body as string)).toEqual({
    confirmRequest: true,
    requestId: "synthetic-request-1",
  });
  expect(JSON.parse(calls[3].init.body as string)).toEqual({
    confirmEnd: true,
    epoch,
  });
  expect(token.mock.calls.every(([uid]) => uid === "expected-user")).toBe(true);
  for (const call of calls) {
    expect(call.init).toMatchObject({
      credentials: "omit",
      cache: "no-store",
      redirect: "error",
    });
    expect(new Headers(call.init.headers).get("authorization")).toBe(
      "Bearer synthetic-token",
    );
  }
  await expect(
    client.admit(epoch, "synthetic-admit-1", signal),
  ).rejects.toThrow("invalid_video_action");
});
it("clinician admission uses the assigned appointment route and verifies epoch rotation", async () => {
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json({
      ...state("clinician"),
      epoch: admittedEpoch,
      state: "admitted",
      canAdmit: false,
      canSignal: true,
      iceServers: [
        {
          urls: ["stun:stun.cloudflare.com:3478"],
          username: null,
          credential: null,
        },
      ],
    });
  });
  const client = videoGateway(
    { accessToken: async () => "token" } as unknown as AuthGateway,
    "user",
    { role: "clinician", clinicId: 7, appointmentId: id },
  );
  await client.load(signal);
  const admitted = await client.admit(epoch, "synthetic-admit-1", signal);
  expect(admitted.epoch).toBe(admittedEpoch);
  expect(calls[1].url).toBe(
    `https://api.bookwell.aladdinpop.com/v1/clinics/7/appointments/${id}/video/admit`,
  );
  expect(JSON.parse(calls[1].init.body as string)).toEqual({
    confirmAdmission: true,
    epoch,
    requestId: "synthetic-admit-1",
  });
  await expect(client.request("synthetic-request-1", signal)).rejects.toThrow(
    "invalid_video_action",
  );
});
it("rejects unexpected peers, session IDs, unapproved relays and impossible capabilities", async () => {
  const client = videoGateway(
    { accessToken: async () => "token" } as unknown as AuthGateway,
    "user",
    { role: "patient", appointmentId: id },
  );
  for (const body of [
    { ...state(), participant: "clinician" },
    { ...state(), sessionId: admittedEpoch },
    { ...state(), connectivity: "relay_available" },
    { ...state(), canSignal: true },
    { ...state(), canAdmit: true },
    {
      ...state(),
      iceServers: [
        { urls: ["stun:unapproved.invalid"], username: null, credential: null },
      ],
    },
  ]) {
    vi.stubGlobal("fetch", async () => Response.json(body));
    await expect(client.session(id, signal)).rejects.toThrow();
  }
  // Generated wire projections discard fields outside the public contract.
  vi.stubGlobal("fetch", async () =>
    Response.json({ ...state(), patientEmail: "private@example.invalid" }),
  );
  expect(await client.session(id, signal)).not.toHaveProperty("patientEmail");
});
it("validates ordered epoch-bound signaling windows and matching acknowledgements", async () => {
  let body: unknown = {
    signals: [
      { id: 9, clientId: id, epoch, kind: "offer", payload: "v=0\r\n" },
    ],
    nextAfter: 9,
    generatedAt: 1800000000000,
  };
  const calls: Array<{ url: string; init: RequestInit }> = [];
  vi.stubGlobal("fetch", async (url: string, init: RequestInit) => {
    calls.push({ url, init });
    return Response.json(body);
  });
  const client = videoGateway(
    { accessToken: async () => "token" } as unknown as AuthGateway,
    "user",
    { role: "patient", appointmentId: id },
  );
  expect((await client.signals(id, epoch, 8, signal)).signals).toHaveLength(1);
  const url = new URL(calls[0].url);
  expect(url.searchParams.get("after")).toBe("8");
  expect(url.searchParams.get("epoch")).toBe(epoch);
  for (const invalid of [
    {
      signals: [{ id: 8, clientId: id, epoch, kind: "offer", payload: "v=0" }],
      nextAfter: 8,
      generatedAt: 1800000000000,
    },
    { signals: [], nextAfter: 10, generatedAt: 1800000000000 },
    {
      signals: [
        {
          id: 9,
          clientId: id,
          epoch: admittedEpoch,
          kind: "offer",
          payload: "v=0",
        },
      ],
      nextAfter: 9,
      generatedAt: 1800000000000,
    },
  ]) {
    body = invalid;
    await expect(client.signals(id, epoch, 8, signal)).rejects.toThrow();
  }
  const input = {
    clientId: id,
    epoch,
    kind: "offer" as const,
    payload: "v=0\r\n",
  };
  body = { id: 1, clientId: id, epoch };
  await client.send(id, input, signal);
  expect(JSON.parse(calls.at(-1)!.init.body as string)).toEqual(input);
  body = { id: 1, clientId: admittedEpoch, epoch };
  await expect(client.send(id, input, signal)).rejects.toThrow(
    "invalid_video_signal_acknowledgement",
  );
  body = { ...state(), state: "admitted", canSignal: true };
  await expect(client.end(id, epoch, signal)).rejects.toThrow(
    "invalid_video_end",
  );
});
it("treats only an explicitly authorized no-request response as an empty room", async () => {
  const client = videoGateway(
    { accessToken: async () => "token" } as unknown as AuthGateway,
    "user",
    { role: "patient", appointmentId: id },
  );
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { code: "video_not_requested", requestId: "synthetic" },
      { status: 404 },
    ),
  );
  expect(await client.load(signal)).toBeNull();
  vi.stubGlobal("fetch", async () =>
    Response.json(
      { code: "video_not_found", requestId: "synthetic" },
      { status: 404 },
    ),
  );
  await expect(client.load(signal)).rejects.toMatchObject({
    response: { status: 404 },
  });
});
