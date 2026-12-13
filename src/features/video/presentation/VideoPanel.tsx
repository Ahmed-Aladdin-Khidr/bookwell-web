import { useUsageScreen } from "../../../core/analytics/use-screen";
import { useEffect, useMemo, useRef, useState } from "react";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { Language } from "../../../core/i18n/messages";
import {
  recordUsage,
  safeOutcome,
  startUsageAction,
} from "../../../core/analytics/actions";
import { usage } from "../../../core/analytics/browser";
import {
  videoGateway,
  type VideoGateway,
  type VideoTarget,
} from "../data/gateway";
import {
  RoomController,
  type RoomSnapshot,
  type PeerFactory,
} from "../domain/room-controller";
import type { CallState } from "../domain/peer-call";
import { videoCopy } from "./messages";
import "./video.css";
const initial: RoomSnapshot = {
  session: null,
  loading: true,
  busy: false,
  failure: null,
  actionFailed: false,
  call: null,
  local: null,
  remote: null,
};
export type VideoPanelProps = {
  auth: AuthGateway;
  uid: string;
  target: VideoTarget;
  language: Language;
  client?: VideoGateway;
  peerFactory?: PeerFactory;
  onAccessDenied?: () => void;
  onFinished?: (status: "completed" | "cancelled") => void;
};
export function VideoPanel(props: VideoPanelProps) {
  return (
    <VideoRoom
      key={JSON.stringify([
        props.uid,
        props.target.role,
        props.target.appointmentId,
        "clinicId" in props.target ? props.target.clinicId : null,
      ])}
      {...props}
    />
  );
}
function VideoRoom({
  auth,
  uid,
  target,
  language,
  client: supplied,
  peerFactory,
  onAccessDenied,
  onFinished,
}: VideoPanelProps) {
  const clinicId = "clinicId" in target ? target.clinicId : null;
  const client = useMemo(
    () => supplied ?? videoGateway(auth, uid, target),
    [supplied, auth, uid, target.role, target.appointmentId, clinicId],
  );
  const [state, setState] = useState<RoomSnapshot>(initial),
    [confirm, setConfirm] = useState<"request" | "admit" | "end" | null>(null),
    [muted, setMuted] = useState(false),
    [paused, setPaused] = useState(false),
    [playBlocked, setPlayBlocked] = useState(false);
  const controller = useRef<RoomController | null>(null),
    localVideo = useRef<HTMLVideoElement>(null),
    remoteVideo = useRef<HTMLVideoElement>(null),
    alive = useRef(true);
  const joining = useRef<{
    finish: ReturnType<typeof startUsageAction>;
    epoch: number;
    enabled: boolean;
    connected: boolean;
  } | null>(null);
  const root = useRef<HTMLElement>(null),
    heading = useRef<HTMLHeadingElement>(null),
    confirmation = useRef<HTMLDivElement>(null);
  const focusAfterConfirm = useRef<"request" | "admit" | "end" | null>(null),
    confirmFinish = useRef<ReturnType<typeof startUsageAction> | null>(null);
  const confirmationContext = useRef<string | null>(null);
  const contextKey = JSON.stringify([
    state.session?.sessionId,
    state.session?.epoch,
    state.session?.state,
    state.failure === "denied",
  ]);
  function openConfirmation(kind: "request" | "admit" | "end") {
    confirmFinish.current?.("cancelled");
    confirmFinish.current = startUsageAction(
      "video",
      kind === "request"
        ? "request_video"
        : kind === "admit"
          ? "admit_video"
          : "leave_video",
    );
    focusAfterConfirm.current = kind;
    confirmationContext.current = contextKey;
    setConfirm(kind);
  }
  function cancelConfirmation() {
    confirmationContext.current = null;
    confirmFinish.current?.("cancelled");
    confirmFinish.current = null;
    setConfirm(null);
  }
  useEffect(() => {
    if (confirm)
      confirmation.current?.querySelector<HTMLButtonElement>("button")?.focus();
    else if (focusAfterConfirm.current) {
      const trigger = root.current?.querySelector<HTMLButtonElement>(
        `[data-video-trigger="${focusAfterConfirm.current}"]`,
      );
      (trigger ?? heading.current)?.focus();
      focusAfterConfirm.current = null;
    }
  }, [confirm]);
  const t = videoCopy[language];
  useUsageScreen("video");
  const callbacks = useRef({ onAccessDenied, onFinished }),
    admittedSeen = useRef(false),
    finishedReported = useRef(false);
  callbacks.current = { onAccessDenied, onFinished };
  useEffect(() => {
    if (state.failure === "denied") callbacks.current.onAccessDenied?.();
    if (state.session?.state === "admitted") admittedSeen.current = true;
    if (
      admittedSeen.current &&
      !finishedReported.current &&
      state.session &&
      ["ended", "expired"].includes(state.session.state)
    ) {
      finishedReported.current = true;
      callbacks.current.onFinished?.(
        state.session.state === "ended" ? "completed" : "cancelled",
      );
    }
  }, [state.failure, state.session?.state]);
  useEffect(() => {
    alive.current = true;
    function callState(value: CallState) {
      const action = joining.current;
      if (!action) return;
      const outcome =
        value.phase === "connected"
          ? "success"
          : value.phase === "ended"
            ? "cancelled"
            : value.phase === "failed"
              ? value.reason === "permission"
                ? "permission"
                : value.reason === "device"
                  ? "unavailable"
                  : value.reason === "timeout"
                    ? "timeout"
                    : "network"
              : null;
      if (outcome) action.finish(outcome);
      if (
        (value.phase === "connected" && !action.connected) ||
        value.phase === "failed"
      ) {
        if (action.enabled && action.epoch === usage.epoch)
          recordUsage("video_connection", "video", {
            action: "join_video",
            outcome: outcome ?? "none",
          });
        if (value.phase === "connected") action.connected = true;
      }
    }
    const room = new RoomController(
      client,
      (snapshot) => {
        if (alive.current) setState(snapshot);
      },
      callState,
      peerFactory,
    );
    controller.current = room;
    room.start();
    const unsubscribe = auth.subscribe((identity) => {
      if (identity?.uid !== uid || identity.verified !== true) room.revoke();
    });
    return () => {
      alive.current = false;
      confirmFinish.current?.("cancelled");
      confirmFinish.current = null;
      joining.current?.finish("cancelled");
      joining.current = null;
      unsubscribe();
      room.dispose();
      controller.current = null;
    };
  }, [client, auth, uid, peerFactory]);
  useEffect(() => {
    const element = localVideo.current;
    if (element) {
      element.srcObject = state.local;
      if (state.local) void element.play().catch(() => {});
    }
    setMuted(false);
    setPaused(false);
    return () => {
      if (element) element.srcObject = null;
    };
  }, [state.local]);
  useEffect(() => {
    const element = remoteVideo.current;
    setPlayBlocked(false);
    if (element) {
      element.srcObject = state.remote;
      if (state.remote)
        void element.play().catch(() => {
          if (alive.current) setPlayBlocked(true);
        });
    }
    return () => {
      if (element) element.srcObject = null;
    };
  }, [state.remote]);
  useEffect(() => {
    // A pending load effect must not cancel confirmation for the same visible session.
    if (
      confirmationContext.current !== null &&
      confirmationContext.current !== contextKey
    )
      cancelConfirmation();
  }, [contextKey]);
  async function action(kind: "request" | "admit" | "end") {
    const room = controller.current;
    if (!room || state.busy) return;
    const finish =
      confirmFinish.current ??
      startUsageAction(
        "video",
        kind === "request"
          ? "request_video"
          : kind === "admit"
            ? "admit_video"
            : "leave_video",
      );
    confirmFinish.current = null;
    try {
      const value = await (kind === "request"
        ? room.request()
        : kind === "admit"
          ? room.admit()
          : room.end());
      finish(
        kind === "admit" && value.state !== "admitted" ? "conflict" : "success",
      );
    } catch (error) {
      finish(safeOutcome(error));
    } finally {
      if (alive.current) setConfirm(null);
    }
  }
  async function join(audioOnly: boolean) {
    if (!controller.current) return;
    joining.current = {
      finish: startUsageAction("video", "join_video"),
      epoch: usage.epoch,
      enabled: usage.allowed,
      connected: false,
    };
    try {
      await controller.current.join(audioOnly);
    } catch (error) {
      joining.current?.finish(safeOutcome(error));
    }
  }
  const session = state.session,
    phase = state.call?.phase;
  const canJoin =
    session?.state === "admitted" &&
    session.canSignal &&
    !state.failure &&
    !state.busy &&
    (!phase ||
      (phase === "failed" &&
        state.call?.phase === "failed" &&
        ["permission", "device"].includes(state.call.reason)));
  const live = !!state.local;
  return (
    <section
      ref={root}
      aria-busy={state.busy}
      className="video-room"
      aria-label={t.title}
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <h4 ref={heading} tabIndex={-1}>
        {t.title}
      </h4>
      <p className="video-badge">{t.direct}</p>
      <div aria-live="polite" role="status">
        {state.loading
          ? t.loading
          : session
            ? session.state === "admitted" &&
              ["acquiring", "connecting", "connected"].includes(phase ?? "")
              ? null
              : t[session.state]
            : !state.failure
              ? t.noRequest
              : ""}
      </div>
      {state.failure && (
        <p role="alert">
          {state.failure === "denied" ? t.denied : t.unavailable}
        </p>
      )}
      {state.actionFailed && <p role="alert">{t.actionFailed}</p>}
      {state.call && (
        <p role={state.call.phase === "failed" ? "alert" : "status"}>
          {state.call.phase === "failed"
            ? t[state.call.reason]
            : state.call.phase === "ended"
              ? t.mediaStopped
              : t[state.call.phase]}
        </p>
      )}
      {state.remote || state.local ? (
        <div className="video-streams">
          <div>
            <p>{t.remote}</p>
            <video
              ref={remoteVideo}
              autoPlay
              playsInline
              aria-label={t.remote}
              hidden={!!state.remote && !state.remote.getVideoTracks().length}
            />
            {state.remote && !state.remote.getVideoTracks().length && (
              <AudioTile label={t.audioOnly} />
            )}
            {!state.remote && <p>{t.waitingMedia}</p>}
          </div>
          <div>
            <p>{t.local}</p>
            {state.local?.getVideoTracks().length ? (
              <video
                ref={localVideo}
                autoPlay
                playsInline
                muted
                aria-label={t.local}
              />
            ) : (
              <AudioTile label={t.audioOnly} />
            )}
          </div>
        </div>
      ) : null}
      {playBlocked && (
        <button
          type="button"
          className="secondary"
          onClick={() => {
            void remoteVideo.current
              ?.play()
              .then(() => setPlayBlocked(false))
              .catch(() => setPlayBlocked(true));
          }}
        >
          {t.playAudio}
        </button>
      )}
      {live && (
        <div className="video-actions">
          <button
            type="button"
            className="secondary"
            aria-pressed={muted}
            onClick={() => {
              const finish = startUsageAction(
                "video",
                muted ? "unmute_microphone" : "mute_microphone",
              );
              try {
                state.local
                  ?.getAudioTracks()
                  .forEach((track) => (track.enabled = muted));
                setMuted(!muted);
                finish("success");
              } catch {
                finish("unknown");
              }
            }}
          >
            {muted ? t.unmute : t.mute}
          </button>
          {!!state.local?.getVideoTracks().length && (
            <button
              type="button"
              className="secondary"
              aria-pressed={paused}
              onClick={() => {
                const finish = startUsageAction(
                  "video",
                  paused ? "resume_camera" : "pause_camera",
                );
                try {
                  state.local
                    ?.getVideoTracks()
                    .forEach((track) => (track.enabled = paused));
                  setPaused(!paused);
                  finish("success");
                } catch {
                  finish("unknown");
                }
              }}
            >
              {paused ? t.resumeCamera : t.pauseCamera}
            </button>
          )}
        </div>
      )}
      {confirm ? (
        <div
          ref={confirmation}
          onKeyDown={(event) => {
            if (event.key === "Escape" && !state.busy) {
              event.stopPropagation();
              cancelConfirmation();
            }
          }}
          className="video-confirmation"
          role="group"
          aria-label={
            confirm === "request"
              ? t.request
              : confirm === "admit"
                ? t.admit
                : t.end
          }
        >
          <p>
            {confirm === "request"
              ? t.requestConfirm
              : confirm === "admit"
                ? t.admitConfirm
                : t.endConfirm}
          </p>
          <div className="video-actions">
            <button
              type="button"
              disabled={state.busy}
              onClick={() => void action(confirm)}
            >
              {confirm === "request"
                ? t.confirmRequest
                : confirm === "admit"
                  ? t.confirmAdmission
                  : t.confirmEnd}
            </button>
            <button
              type="button"
              className="secondary"
              disabled={state.busy}
              onClick={cancelConfirmation}
            >
              {t.cancel}
            </button>
          </div>
        </div>
      ) : (
        <>
          {!state.loading &&
            !state.failure &&
            !session &&
            target.role === "patient" && (
              <>
                <p>{t.requestHint}</p>
                <button
                  type="button"
                  disabled={state.busy}
                  data-video-trigger="request"
                  onClick={() => openConfirmation("request")}
                >
                  {t.request}
                </button>
              </>
            )}
          {session?.canAdmit && !state.failure && (
            <button
              type="button"
              disabled={state.busy}
              data-video-trigger="admit"
              onClick={() => openConfirmation("admit")}
            >
              {t.admit}
            </button>
          )}
          {canJoin && (
            <>
              <p className="video-consent">{t.consent}</p>
              <div className="video-actions">
                <button type="button" onClick={() => void join(true)}>
                  {t.joinAudio}
                </button>
                <button
                  type="button"
                  className="secondary"
                  onClick={() => void join(false)}
                >
                  {t.joinVideo}
                </button>
              </div>
            </>
          )}
          {session &&
            ["waiting", "admitted"].includes(session.state) &&
            !state.failure && (
              <button
                type="button"
                className="secondary"
                disabled={state.busy}
                data-video-trigger="end"
                onClick={() => openConfirmation("end")}
              >
                {t.end}
              </button>
            )}
        </>
      )}
      <button
        type="button"
        className="text-button"
        disabled={state.busy || state.failure === "denied"}
        onClick={() => controller.current?.refresh()}
      >
        {t.refresh}
      </button>
    </section>
  );
}

function AudioTile({ label }: { label: string }) {
  return (
    <div className="video-audio-tile">
      <svg
        width="36"
        height="36"
        viewBox="0 0 24 24"
        fill="none"
        stroke="currentColor"
        strokeWidth="1.7"
        aria-hidden="true"
      >
        <rect x="8" y="2" width="8" height="13" rx="4" />
        <path d="M5 10v2a7 7 0 0 0 14 0v-2M12 19v3M8 22h8" />
      </svg>
      <span>{label}</span>
    </div>
  );
}
