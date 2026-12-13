import type { VideoSession } from "@aladdin/bookwell-contract/client";
import type { VideoGateway } from "../data/gateway";
import { PeerCall, type CallState } from "./peer-call";
export type RoomSnapshot = {
  session: VideoSession | null;
  loading: boolean;
  busy: boolean;
  failure: null | "stale" | "denied";
  actionFailed: boolean;
  call: CallState | null;
  local: MediaStream | null;
  remote: MediaStream | null;
};
export type PeerHandle = Pick<PeerCall, "start" | "stop">;
export type PeerFactory = (
  state: (state: CallState) => void,
  streams: (local: MediaStream | null, remote: MediaStream | null) => void,
) => PeerHandle;
export class RoomController {
  private state: RoomSnapshot = {
    session: null,
    loading: true,
    busy: false,
    failure: null,
    actionFailed: false,
    call: null,
    local: null,
    remote: null,
  };
  private active = false;
  private denied = false;
  private sequence = 0;
  private read: AbortController | null = null;
  private action: AbortController | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private reading = false;
  private peer: PeerHandle | null = null;
  private joined = false;
  private requestId = crypto.randomUUID();
  private admission: { epoch: string; requestId: string } | null = null;
  constructor(
    private gateway: VideoGateway,
    private emit: (state: RoomSnapshot) => void,
    private peerState: (state: CallState) => void = () => {},
    private makePeer: PeerFactory = (state, streams) =>
      new PeerCall(gateway, state, streams),
  ) {}
  private publish(patch: Partial<RoomSnapshot>) {
    this.state = { ...this.state, ...patch };
    this.emit(this.state);
  }
  private visible = () => document.visibilityState !== "hidden";
  private stopMedia() {
    this.joined = false;
    const peer = this.peer;
    this.peer = null;
    peer?.stop();
    this.publish({ local: null, remote: null });
  }
  private bestEffortEnd(session: VideoSession | null) {
    if (session?.state === "admitted")
      void this.gateway
        .end(session.sessionId, session.epoch, AbortSignal.timeout(10000))
        .catch(() => {});
  }
  private visibility = () => {
    if (!this.visible()) {
      clearTimeout(this.timer);
      this.sequence++;
      this.read?.abort();
      if (this.joined) {
        const session = this.state.session;
        this.stopMedia();
        this.bestEffortEnd(session);
      }
    } else this.refresh();
  };
  start() {
    if (this.active) return;
    this.active = true;
    document.addEventListener("visibilitychange", this.visibility);
    if (this.visible()) void this.poll();
  }
  private apply(session: VideoSession) {
    const previous = this.state.session;
    if (
      this.joined &&
      (session.state !== "admitted" ||
        !session.canSignal ||
        previous?.sessionId !== session.sessionId ||
        previous.epoch !== session.epoch)
    )
      this.stopMedia();
    this.publish({ session, loading: false, failure: null });
  }
  private async poll() {
    if (
      !this.active ||
      this.denied ||
      this.state.busy ||
      this.reading ||
      !this.visible()
    )
      return;
    clearTimeout(this.timer);
    const sequence = ++this.sequence,
      controller = new AbortController();
    this.read = controller;
    this.reading = true;
    const current = () =>
      this.active &&
      !this.denied &&
      sequence === this.sequence &&
      !controller.signal.aborted;
    try {
      const session = await this.gateway.load(controller.signal);
      if (current()) {
        if (session) this.apply(session);
        else if (this.state.session) this.revoke();
        else this.publish({ session: null, loading: false, failure: null });
      }
    } catch (error) {
      if (!current()) return;
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 401 || status === 403 || status === 404) {
        this.revoke();
        return;
      }
      this.publish({ loading: false, failure: "stale" });
    } finally {
      this.reading = false;
      if (
        this.active &&
        !this.denied &&
        this.visible() &&
        !this.state.busy &&
        !["ended", "expired"].includes(this.state.session?.state ?? "")
      )
        this.timer = setTimeout(() => void this.poll(), 3000);
    }
  }
  refresh() {
    if (!this.active || this.denied) return;
    clearTimeout(this.timer);
    if (!this.reading) void this.poll();
  }
  private async mutate(
    operation: (signal: AbortSignal) => Promise<VideoSession>,
  ) {
    if (!this.active || this.denied || this.state.busy)
      throw Error("video_action_unavailable");
    clearTimeout(this.timer);
    this.sequence++;
    this.read?.abort();
    const controller = new AbortController();
    this.action = controller;
    this.publish({ busy: true, actionFailed: false });
    try {
      const value = await operation(controller.signal);
      if (!this.active || this.denied || controller.signal.aborted)
        throw new DOMException("Aborted", "AbortError");
      this.apply(value);
      return value;
    } catch (error) {
      if (this.active && !controller.signal.aborted) {
        const status = (error as { response?: { status?: number } })?.response
          ?.status;
        if (status === 401 || status === 403 || status === 404) this.revoke();
        else this.publish({ actionFailed: true });
      }
      throw error;
    } finally {
      if (this.action === controller) {
        this.action = null;
        if (this.active) {
          this.publish({ busy: false });
          if (!["ended", "expired"].includes(this.state.session?.state ?? ""))
            this.refresh();
        }
      }
    }
  }
  request() {
    return this.mutate((signal) =>
      this.gateway.request(this.requestId, signal),
    );
  }
  admit() {
    const session = this.state.session;
    if (!session?.canAdmit) throw Error("video_admission_unavailable");
    if (this.admission?.epoch !== session.epoch)
      this.admission = { epoch: session.epoch, requestId: crypto.randomUUID() };
    const input = this.admission;
    return this.mutate((signal) =>
      this.gateway.admit(input.epoch, input.requestId, signal),
    );
  }
  end() {
    const session = this.state.session;
    if (!session) throw Error("video_end_unavailable");
    this.stopMedia();
    return this.mutate((signal) =>
      this.gateway.end(session.sessionId, session.epoch, signal),
    );
  }
  async join(audioOnly: boolean) {
    const session = this.state.session;
    if (
      !this.active ||
      this.denied ||
      this.state.busy ||
      this.peer ||
      session?.state !== "admitted" ||
      !session.canSignal ||
      this.state.failure ||
      (this.state.call?.phase === "failed" &&
        !["permission", "device"].includes(this.state.call.reason))
    )
      throw Error("video_join_unavailable");
    this.joined = true;
    this.peer = this.makePeer(
      (state) => {
        if (!this.active) return;
        this.publish({ call: state });
        this.peerState(state);
        if (state.phase === "failed") {
          this.peer = null;
          this.publish({ local: null, remote: null });
          if (state.reason === "access") this.revoke();
        }
      },
      (local, remote) => {
        if (this.active) this.publish({ local, remote });
      },
    );
    await this.peer.start(session, audioOnly);
  }
  revoke() {
    if (this.denied) return;
    this.denied = true;
    this.sequence++;
    this.read?.abort();
    this.action?.abort();
    clearTimeout(this.timer);
    this.stopMedia();
    this.publish({
      session: null,
      call: null,
      loading: false,
      busy: false,
      failure: "denied",
    });
  }
  dispose() {
    if (!this.active) return;
    const session = this.joined ? this.state.session : null;
    this.active = false;
    this.sequence++;
    this.read?.abort();
    this.action?.abort();
    clearTimeout(this.timer);
    document.removeEventListener("visibilitychange", this.visibility);
    this.stopMedia();
    this.publish({ session: null, call: null, loading: false, busy: false });
    this.bestEffortEnd(session);
  }
}
