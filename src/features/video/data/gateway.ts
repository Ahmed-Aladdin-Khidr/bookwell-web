import {
  VideoApi,
  type VideoSession,
  type VideoSignalCreate,
  type VideoSignalPage,
  type VideoSignalReceipt,
} from "@aladdin/bookwell-contract/client";
import validateSession from "@aladdin/bookwell-contract/validators/video-session";
import validatePage from "@aladdin/bookwell-contract/validators/video-signal-page";
import validateReceipt from "@aladdin/bookwell-contract/validators/video-signal-receipt";
import { privateConfiguration } from "../../../core/api/configuration";
import type { AuthGateway } from "../../../core/auth/gateway";
export type VideoTarget =
  | { appointmentId: string; role: "patient" }
  | { appointmentId: string; role: "clinician"; clinicId: number };
export type VideoGateway = {
  load: (signal: AbortSignal) => Promise<VideoSession | null>;
  request: (requestId: string, signal: AbortSignal) => Promise<VideoSession>;
  admit: (
    epoch: string,
    requestId: string,
    signal: AbortSignal,
  ) => Promise<VideoSession>;
  session: (id: string, signal: AbortSignal) => Promise<VideoSession>;
  signals: (
    id: string,
    epoch: string,
    after: number,
    signal: AbortSignal,
  ) => Promise<VideoSignalPage>;
  send: (
    id: string,
    input: VideoSignalCreate,
    signal: AbortSignal,
  ) => Promise<VideoSignalReceipt>;
  end: (
    id: string,
    epoch: string,
    signal: AbortSignal,
  ) => Promise<VideoSession>;
};
export function videoGateway(
  auth: AuthGateway,
  uid: string,
  target: VideoTarget,
): VideoGateway {
  const api = new VideoApi(privateConfiguration(auth, uid));
  function checked(value: unknown, id?: string, epoch?: string): VideoSession {
    if (
      !validateSession(value) ||
      value.participant !== target.role ||
      (id !== undefined && value.sessionId !== id) ||
      (epoch !== undefined && value.epoch !== epoch)
    )
      throw Error("invalid_video_session");
    // The initial release has no approved relay provider or paid fallback.
    if (
      value.connectivity !== "direct_only" ||
      value.iceServers.some(
        (server) =>
          server.username !== null ||
          server.credential !== null ||
          server.urls.some((url) => url !== "stun:stun.cloudflare.com:3478"),
      ) ||
      (value.state !== "admitted" &&
        (value.canSignal || value.iceServers.length > 0)) ||
      (value.canAdmit &&
        (value.participant !== "clinician" || value.state !== "waiting"))
    )
      throw Error("unsupported_video_configuration");
    return value;
  }
  return {
    async load(signal) {
      try {
        return checked(
          target.role === "patient"
            ? await api.getMyVideoConsultation(
                { appointmentId: target.appointmentId },
                { signal },
              )
            : await api.getClinicVideoConsultation(
                {
                  appointmentId: target.appointmentId,
                  clinicId: target.clinicId,
                },
                { signal },
              ),
        );
      } catch (error) {
        const response = (error as { response?: Response })?.response;
        if (response?.status === 404 && typeof response.clone === "function") {
          try {
            const body = await response.clone().json();
            if (body?.code === "video_not_requested") return null;
          } catch {}
        }
        throw error;
      }
    },
    async request(requestId, signal) {
      if (target.role !== "patient") throw Error("invalid_video_action");
      return checked(
        await api.requestVideoConsultation(
          {
            appointmentId: target.appointmentId,
            videoRequest: { confirmRequest: true, requestId },
          },
          { signal },
        ),
      );
    },
    async admit(epoch, requestId, signal) {
      if (target.role !== "clinician") throw Error("invalid_video_action");
      const value = checked(
        await api.admitVideoConsultation(
          {
            appointmentId: target.appointmentId,
            clinicId: target.clinicId,
            videoAdmission: { confirmAdmission: true, epoch, requestId },
          },
          { signal },
        ),
      );
      if (value.state === "waiting" || value.epoch === epoch)
        throw Error("invalid_video_admission");
      return value;
    },
    async session(id, signal) {
      return checked(
        await api.getVideoSession({ sessionId: id }, { signal }),
        id,
      );
    },
    async signals(id, epoch, after, signal) {
      if (!Number.isSafeInteger(after) || after < 0)
        throw Error("invalid_video_cursor");
      const value = await api.getVideoSignals(
        { sessionId: id, epoch, after },
        { signal },
      );
      if (!validatePage(value)) throw Error("invalid_video_signals");
      let previous = after;
      for (const item of value.signals) {
        if (item.epoch !== epoch || item.id <= previous)
          throw Error("invalid_video_signals");
        previous = item.id;
      }
      if (value.nextAfter !== previous) throw Error("invalid_video_cursor");
      return value;
    },
    async send(id, input, signal) {
      const value = await api.sendVideoSignal(
        { sessionId: id, videoSignalCreate: input },
        { signal },
      );
      if (
        !validateReceipt(value) ||
        value.clientId !== input.clientId ||
        value.epoch !== input.epoch
      )
        throw Error("invalid_video_signal_acknowledgement");
      return value;
    },
    async end(id, epoch, signal) {
      const value = checked(
        await api.endVideoConsultation(
          { sessionId: id, videoEnd: { confirmEnd: true, epoch } },
          { signal },
        ),
        id,
        epoch,
      );
      if (value.state !== "ended" && value.state !== "expired")
        throw Error("invalid_video_end");
      return value;
    },
  };
}
