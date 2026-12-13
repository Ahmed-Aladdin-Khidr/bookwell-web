import type {
  VideoSession,
  VideoSignalCreate,
} from "@aladdin/bookwell-contract/client";
import type { VideoGateway } from "../data/gateway";
export type CallFailure =
  "permission" | "device" | "connection" | "signal" | "access" | "timeout";
export type CallState =
  | { phase: "acquiring" | "connecting" | "connected" | "ended" }
  | { phase: "failed"; reason: CallFailure };
export type PeerDependencies = {
  media: (constraints: MediaStreamConstraints) => Promise<MediaStream>;
  peer: (configuration: RTCConfiguration) => RTCPeerConnection;
  remoteStream: () => MediaStream;
};
const browserDependencies: PeerDependencies = {
  media: (constraints) => navigator.mediaDevices.getUserMedia(constraints),
  peer: (configuration) => new RTCPeerConnection(configuration),
  remoteStream: () => new MediaStream(),
};
/** One explicit local Join attempt. All SDP/ICE stays in memory and in the private
 * generated gateway; this transport never acquires media during construction. */
export class PeerCall {
  private closed = false;
  private started = false;
  private controller = new AbortController();
  private peer: RTCPeerConnection | null = null;
  private local: MediaStream | null = null;
  private remote: MediaStream | null = null;
  private session: VideoSession | null = null;
  private timer: ReturnType<typeof setTimeout> | undefined;
  private watchdog: ReturnType<typeof setTimeout> | undefined;
  private connectTimeout: ReturnType<typeof setTimeout> | undefined;
  private disconnectTimeout: ReturnType<typeof setTimeout> | undefined;
  private sendTail: Promise<void> = Promise.resolve();
  private pendingIce: string[] = [];
  private descriptionSent = false;
  private cursor = 0;
  private receivedDescription = false;
  constructor(
    private gateway: VideoGateway,
    private state: (state: CallState) => void,
    private streams: (
      local: MediaStream | null,
      remote: MediaStream | null,
    ) => void,
    private dependencies: PeerDependencies = browserDependencies,
  ) {}
  async start(session: VideoSession, audioOnly: boolean) {
    if (
      this.started ||
      this.closed ||
      session.state !== "admitted" ||
      !session.canSignal
    )
      throw Error("video_join_unavailable");
    this.started = true;
    this.session = session;
    this.state({ phase: "acquiring" });
    try {
      const stream = await this.dependencies.media({
        audio: true,
        video: !audioOnly,
      });
      if (this.closed) {
        stream.getTracks().forEach((track) => track.stop());
        return;
      }
      this.local = stream;
      this.streams(this.local, this.remote);
      const peer = this.dependencies.peer({
        iceServers: session.iceServers.map((server) => ({
          urls: server.urls,
          ...(server.username ? { username: server.username } : {}),
          ...(server.credential ? { credential: server.credential } : {}),
        })),
      });
      this.peer = peer;
      peer.ontrack = (event) => {
        if (this.closed) return;
        if (event.streams[0]) this.remote = event.streams[0];
        else {
          this.remote ??= this.dependencies.remoteStream();
          this.remote.addTrack(event.track);
        }
        this.streams(this.local, this.remote);
      };
      peer.onicecandidate = (event) => {
        if (this.closed || !event.candidate) return;
        const payload = JSON.stringify(event.candidate.toJSON());
        if (!this.descriptionSent) {
          if (this.pendingIce.length >= 100) {
            this.fail("signal");
            return;
          }
          this.pendingIce.push(payload);
        } else
          void this.send("ice", payload).catch((error) =>
            this.transportFailure(error),
          );
      };
      peer.onconnectionstatechange = () => {
        if (this.closed) return;
        if (peer.connectionState === "connected") {
          clearTimeout(this.connectTimeout);
          clearTimeout(this.disconnectTimeout);
          this.state({ phase: "connected" });
        } else if (peer.connectionState === "disconnected") {
          clearTimeout(this.disconnectTimeout);
          this.disconnectTimeout = setTimeout(
            () => this.fail("connection"),
            5000,
          );
        } else if (peer.connectionState === "failed") this.fail("connection");
      };
      for (const track of stream.getTracks()) peer.addTrack(track, stream);
      this.state({ phase: "connecting" });
      this.connectTimeout = setTimeout(() => this.fail("timeout"), 30000);
      this.authorized();
      if (session.participant === "clinician") {
        const offer = await peer.createOffer();
        if (this.closed) return;
        await peer.setLocalDescription(offer);
        if (this.closed) return;
        if (!peer.localDescription?.sdp)
          throw Error("missing_local_description");
        await this.send("offer", peer.localDescription.sdp);
        if (this.closed) return;
        this.descriptionSent = true;
        this.flushIce();
      }
      if (!this.closed) void this.poll();
    } catch (error) {
      if (this.closed) return;
      const name = (error as { name?: string })?.name;
      this.fail(
        name === "NotAllowedError" || name === "SecurityError"
          ? "permission"
          : name === "NotFoundError" || name === "NotReadableError"
            ? "device"
            : "signal",
      );
    }
  }
  private authorized() {
    clearTimeout(this.watchdog);
    this.watchdog = setTimeout(() => this.fail("access"), 15000);
  }
  private send(
    kind: VideoSignalCreate["kind"],
    payload: string,
  ): Promise<void> {
    const session = this.session!;
    const input = {
      clientId: crypto.randomUUID(),
      epoch: session.epoch,
      kind,
      payload,
    };
    this.sendTail = this.sendTail.then(async () => {
      if (this.closed) return;
      // Exact clientId/body replay avoids duplicated descriptions after a lost ack.
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await this.gateway.send(
            session.sessionId,
            input,
            this.controller.signal,
          );
          return;
        } catch (error) {
          if (this.closed) throw error;
          const status = (error as { response?: { status?: number } })?.response
            ?.status;
          if (
            attempt === 1 ||
            status === 400 ||
            status === 401 ||
            status === 403 ||
            status === 404 ||
            status === 409
          )
            throw error;
          await new Promise<void>((resolve, reject) => {
            const abort = () => {
              clearTimeout(timer);
              reject(new DOMException("Aborted", "AbortError"));
            };
            const timer = setTimeout(() => {
              this.controller.signal.removeEventListener("abort", abort);
              resolve();
            }, 500);
            this.controller.signal.addEventListener("abort", abort, {
              once: true,
            });
          });
        }
      }
    });
    return this.sendTail;
  }
  private flushIce() {
    const pending = this.pendingIce.splice(0);
    for (const payload of pending)
      void this.send("ice", payload).catch((error) =>
        this.transportFailure(error),
      );
  }
  private async poll() {
    if (this.closed || !this.peer || !this.session) return;
    let delay = 3000;
    try {
      const page = await this.gateway.signals(
        this.session.sessionId,
        this.session.epoch,
        this.cursor,
        this.controller.signal,
      );
      if (this.closed) return;
      this.authorized();
      for (const item of page.signals) {
        if (this.closed) return;
        if (item.kind === "ice")
          await this.peer.addIceCandidate(
            JSON.parse(item.payload) as RTCIceCandidateInit,
          );
        else {
          const expected =
            this.session.participant === "clinician" ? "answer" : "offer";
          if (item.kind !== expected || this.receivedDescription)
            throw Error("unexpected_remote_description");
          await this.peer.setRemoteDescription({
            type: expected,
            sdp: item.payload,
          });
          if (this.closed) return;
          this.receivedDescription = true;
          if (expected === "offer") {
            await this.peer.setLocalDescription(await this.peer.createAnswer());
            if (this.closed) return;
            if (!this.peer.localDescription?.sdp)
              throw Error("missing_local_description");
            await this.send("answer", this.peer.localDescription.sdp);
            if (this.closed) return;
            this.descriptionSent = true;
            this.flushIce();
          }
        }
      }
      this.cursor = page.nextAfter;
    } catch (error) {
      if (this.closed) return;
      const status = (error as { response?: { status?: number } })?.response
        ?.status;
      if (status === 409) {
        this.stop();
        return;
      }
      if (status === 401 || status === 403 || status === 404) {
        this.fail("access");
        return;
      }
      // A bounded authorization watchdog prevents retaining media indefinitely offline.
      if (status === undefined && !(error instanceof TypeError)) {
        this.fail("signal");
        return;
      }
      delay = 6000;
    }
    if (!this.closed) this.timer = setTimeout(() => void this.poll(), delay);
  }
  private transportFailure(error: unknown) {
    if (this.closed) return;
    const status = (error as { response?: { status?: number } })?.response
      ?.status;
    this.fail(
      status === 401 || status === 403 || status === 404 || status === 409
        ? "access"
        : "signal",
    );
  }
  private fail(reason: CallFailure) {
    if (this.closed) return;
    this.close();
    this.state({ phase: "failed", reason });
  }
  private close() {
    this.closed = true;
    this.controller.abort();
    clearTimeout(this.timer);
    clearTimeout(this.watchdog);
    clearTimeout(this.connectTimeout);
    clearTimeout(this.disconnectTimeout);
    this.pendingIce = [];
    if (this.peer) {
      this.peer.ontrack = null;
      this.peer.onicecandidate = null;
      this.peer.onconnectionstatechange = null;
      this.peer.close();
      this.peer = null;
    }
    this.local?.getTracks().forEach((track) => track.stop());
    this.remote?.getTracks().forEach((track) => track.stop());
    this.local = null;
    this.remote = null;
    this.session = null;
    this.sendTail = Promise.resolve();
    this.streams(null, null);
  }
  stop() {
    if (this.closed) return;
    this.close();
    this.state({ phase: "ended" });
  }
}
