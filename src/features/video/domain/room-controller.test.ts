import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { VideoSession } from "@aladdin/bookwell-contract/client";
import type { VideoGateway } from "../data/gateway";
import { RoomController, type RoomSnapshot } from "./room-controller";
const session: VideoSession = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  epoch: "22222222-2222-4222-8222-222222222222",
  state: "admitted",
  participant: "patient",
  expiresAt: 1800000900000,
  canAdmit: false,
  canSignal: true,
  connectivity: "direct_only",
  iceServers: [],
  generatedAt: 1800000000000,
  refreshAfterSeconds: 3,
};
function fixture() {
  const snapshots: RoomSnapshot[] = [],
    stop = vi.fn(),
    start = vi.fn(async () => {}),
    gateway = {
      load: vi.fn(async () => session),
      request: vi.fn(async () => session),
      admit: vi.fn(async () => session),
      end: vi.fn(async () => ({
        ...session,
        state: "ended" as const,
        canSignal: false,
      })),
      signals: vi.fn(),
      session: vi.fn(),
      send: vi.fn(),
    } satisfies VideoGateway;
  const room = new RoomController(
    gateway,
    (state) => snapshots.push(state),
    () => {},
    () => ({ start, stop }),
  );
  return {
    room,
    gateway,
    snapshots,
    stop,
    start,
    last: () => snapshots.at(-1)!,
  };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});
it("hiding a joined room stops media and requests end without background polling", async () => {
  const f = fixture(),
    visibility = vi
      .spyOn(document, "visibilityState", "get")
      .mockReturnValue("visible");
  f.room.start();
  await vi.advanceTimersByTimeAsync(0);
  await f.room.join(true);
  visibility.mockReturnValue("hidden");
  document.dispatchEvent(new Event("visibilitychange"));
  expect(f.stop).toHaveBeenCalledOnce();
  expect(f.gateway.end).toHaveBeenCalledOnce();
  const count = f.gateway.load.mock.calls.length;
  await vi.advanceTimersByTimeAsync(30000);
  expect(f.gateway.load.mock.calls.length).toBe(count);
  f.room.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("an old read cannot overwrite a confirmed mutation", async () => {
  const f = fixture();
  let release!: (value: VideoSession) => void;
  f.gateway.load.mockImplementationOnce(
    () => new Promise((resolve) => (release = resolve)),
  );
  f.room.start();
  await f.room.request();
  const confirmed = f.last().session;
  release({ ...session, state: "waiting", canSignal: false });
  await vi.advanceTimersByTimeAsync(0);
  expect(f.last().session).toEqual(confirmed);
  expect(f.last().session?.state).toBe("admitted");
  f.room.dispose();
});
it("late results after revocation never restore private session state", async () => {
  const f = fixture();
  let release!: (value: VideoSession) => void;
  f.gateway.load.mockImplementationOnce(
    () => new Promise((resolve) => (release = resolve)),
  );
  f.room.start();
  f.room.revoke();
  release(session);
  await vi.advanceTimersByTimeAsync(0);
  expect(f.last()).toMatchObject({ session: null, failure: "denied" });
  expect(f.start).not.toHaveBeenCalled();
  f.room.dispose();
  expect(vi.getTimerCount()).toBe(0);
});
it("generic initial404 is denial while an explicitly empty authorized room is not", async () => {
  const f = fixture();
  f.gateway.load.mockRejectedValue({ response: { status: 404 } });
  f.room.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(f.last().failure).toBe("denied");
  f.room.dispose();
  const snapshots: RoomSnapshot[] = [],
    gateway = { ...fixture().gateway, load: vi.fn(async () => null) };
  const other = new RoomController(gateway, (state) => snapshots.push(state));
  other.start();
  await vi.advanceTimersByTimeAsync(0);
  expect(snapshots.at(-1)).toMatchObject({
    session: null,
    failure: null,
    loading: false,
  });
  other.dispose();
});
it("terminal acknowledgement stops automatic status polls and disposal clears the snapshot", async () => {
  const f = fixture();
  f.room.start();
  await vi.advanceTimersByTimeAsync(0);
  await f.room.join(false);
  await f.room.end();
  expect(f.last().session?.state).toBe("ended");
  const count = f.gateway.load.mock.calls.length;
  await vi.advanceTimersByTimeAsync(30000);
  expect(f.gateway.load.mock.calls.length).toBe(count);
  f.room.dispose();
  expect(f.last().session).toBeNull();
  expect(vi.getTimerCount()).toBe(0);
});
