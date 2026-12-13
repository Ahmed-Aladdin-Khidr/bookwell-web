import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { VideoSession } from "@aladdin/bookwell-contract/client";
import type { VideoGateway } from "../data/gateway";
import { PeerCall, type PeerDependencies, type CallState } from "./peer-call";
const session: VideoSession = {
  sessionId: "11111111-1111-4111-8111-111111111111",
  epoch: "22222222-2222-4222-8222-222222222222",
  state: "admitted",
  participant: "clinician",
  expiresAt: 1800000900000,
  canAdmit: false,
  canSignal: true,
  connectivity: "direct_only",
  iceServers: [],
  generatedAt: 1800000000000,
  refreshAfterSeconds: 3,
};
class FakePeer {
  localDescription: RTCSessionDescriptionInit | null = null;
  connectionState: RTCPeerConnectionState = "new";
  ontrack: ((event: unknown) => void) | null = null;
  onicecandidate:
    ((event: { candidate: { toJSON: () => unknown } }) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  addTrack = vi.fn();
  createOffer = vi.fn(async () => ({ type: "offer" as const, sdp: "v=0\r\n" }));
  createAnswer = vi.fn(async () => ({
    type: "answer" as const,
    sdp: "v=0\r\n",
  }));
  setLocalDescription = vi.fn(async (value: RTCSessionDescriptionInit) => {
    this.localDescription = value;
    this.onicecandidate?.({
      candidate: {
        toJSON: () => ({
          candidate: "candidate:synthetic",
          sdpMid: "0",
          sdpMLineIndex: 0,
        }),
      },
    });
  });
  setRemoteDescription = vi.fn(async () => {});
  addIceCandidate = vi.fn(async () => {});
  close = vi.fn(() => {
    this.connectionState = "closed";
  });
}
function setup() {
  const track = { stop: vi.fn() },
    stream = { getTracks: () => [track] } as unknown as MediaStream,
    peer = new FakePeer(),
    states: CallState[] = [],
    streams = vi.fn();
  const gateway = {
    send: vi.fn(
      async (_id: string, input: { clientId: string; epoch: string }) => ({
        id: 1,
        clientId: input.clientId,
        epoch: input.epoch,
      }),
    ),
    signals: vi.fn(async () => ({
      signals: [],
      nextAfter: 0,
      generatedAt: 1800000000000,
    })),
  } as unknown as VideoGateway;
  const dependencies = {
    media: vi.fn(async () => stream),
    peer: vi.fn(() => peer as unknown as RTCPeerConnection),
    remoteStream: () => stream,
  } satisfies PeerDependencies;
  const call = new PeerCall(
    gateway,
    (state) => states.push(state),
    streams,
    dependencies,
  );
  return { call, track, stream, peer, states, streams, gateway, dependencies };
}
beforeEach(() => vi.useFakeTimers());
afterEach(() => vi.useRealTimers());
it("never acquires media on construction or a non-admitted join", async () => {
  const f = setup();
  expect(f.dependencies.media).not.toHaveBeenCalled();
  await expect(
    f.call.start({ ...session, state: "waiting", canSignal: false }, false),
  ).rejects.toThrow("video_join_unavailable");
  expect(f.dependencies.media).not.toHaveBeenCalled();
  f.call.stop();
});
it("queues local description before ICE and stops every local resource when leaving", async () => {
  const f = setup();
  await f.call.start(session, true);
  await vi.advanceTimersByTimeAsync(0);
  expect(f.dependencies.media).toHaveBeenCalledWith({
    audio: true,
    video: false,
  });
  const send = vi.mocked(f.gateway.send);
  expect(send.mock.calls.map(([, input]) => input.kind)).toEqual([
    "offer",
    "ice",
  ]);
  f.peer.connectionState = "connected";
  f.peer.onconnectionstatechange?.();
  expect(f.states.at(-1)).toEqual({ phase: "connected" });
  f.call.stop();
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(f.peer.close).toHaveBeenCalledOnce();
  expect(f.streams).toHaveBeenLastCalledWith(null, null);
  expect(vi.getTimerCount()).toBe(0);
});
it("stops a late media acquisition after disposal without creating a peer", async () => {
  const f = setup();
  let release!: (stream: MediaStream) => void;
  f.dependencies.media.mockImplementation(
    () => new Promise((resolve) => (release = resolve)),
  );
  const pending = f.call.start(session, false);
  f.call.stop();
  release(f.stream);
  await pending;
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(f.dependencies.peer).not.toHaveBeenCalled();
});
it("permission denial reports a fixed state and does not signal", async () => {
  const f = setup();
  f.dependencies.media.mockRejectedValue(
    new DOMException("PRIVATE device detail", "NotAllowedError"),
  );
  await f.call.start(session, false);
  expect(f.states.at(-1)).toEqual({ phase: "failed", reason: "permission" });
  expect(f.gateway.send).not.toHaveBeenCalled();
  expect(f.dependencies.peer).not.toHaveBeenCalled();
  expect(JSON.stringify(f.states)).not.toContain("PRIVATE");
});
it("permission loss or an unanswered authorization poll stops media within its bounded window", async () => {
  const f = setup();
  vi.mocked(f.gateway.signals).mockRejectedValue({ response: { status: 403 } });
  await f.call.start(session, false);
  await vi.advanceTimersByTimeAsync(0);
  expect(f.states.at(-1)).toEqual({ phase: "failed", reason: "access" });
  expect(f.track.stop).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
  const other = setup();
  vi.mocked(other.gateway.signals).mockImplementation(
    () => new Promise(() => {}),
  );
  await other.call.start(session, false);
  await vi.advanceTimersByTimeAsync(15000);
  expect(other.states.at(-1)).toEqual({ phase: "failed", reason: "access" });
  expect(other.track.stop).toHaveBeenCalledOnce();
  expect(vi.getTimerCount()).toBe(0);
});
it("retries a lost acknowledgement with the identical client message identity", async () => {
  const f = setup();
  vi.mocked(f.gateway.send).mockRejectedValueOnce(
    new TypeError("synthetic network"),
  );
  const pending = f.call.start(session, false);
  await vi.advanceTimersByTimeAsync(500);
  await pending;
  await vi.advanceTimersByTimeAsync(0);
  const send = vi.mocked(f.gateway.send);
  expect(send.mock.calls[0][1]).toEqual(send.mock.calls[1][1]);
  expect(send.mock.calls[0][1].kind).toBe("offer");
  f.call.stop();
});
