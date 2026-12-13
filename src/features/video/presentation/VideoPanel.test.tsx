import { Profiler } from "react";
import { usage } from "../../../core/analytics/browser";
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { AuthGateway, Identity } from "../../../core/auth/gateway";
import type { VideoSession } from "@aladdin/bookwell-contract/client";
import type { VideoGateway } from "../data/gateway";
import type { PeerFactory } from "../domain/room-controller";
import { VideoPanel } from "./VideoPanel";
const id = "11111111-1111-4111-8111-111111111111",
  epoch = "22222222-2222-4222-8222-222222222222";
const waiting: VideoSession = {
  sessionId: id,
  epoch,
  state: "waiting",
  participant: "patient",
  expiresAt: 1800000900000,
  canAdmit: false,
  canSignal: false,
  connectivity: "direct_only",
  iceServers: [],
  generatedAt: 1800000000000,
  refreshAfterSeconds: 3,
};
function fixture(initial: VideoSession | null) {
  let current = initial,
    subscriber: ((identity: Identity | null) => void) | undefined;
  const auth = {
    subscribe: (fn: (identity: Identity | null) => void) => {
      subscriber = fn;
      fn({
        uid: "synthetic",
        email: "synthetic@example.invalid",
        verified: true,
      });
      return () => {};
    },
    accessToken: async () => "synthetic-token",
  } as unknown as AuthGateway;
  const client = {
    load: vi.fn(async () => {
      return current;
    }),
    request: vi.fn(async () => (current = waiting)),
    admit: vi.fn(
      async () =>
        (current = {
          ...waiting,
          participant: "clinician",
          state: "admitted",
          canSignal: true,
        }),
    ),
    end: vi.fn(async () => (current = { ...waiting, state: "ended" })),
    session: vi.fn(),
    signals: vi.fn(),
    send: vi.fn(),
  } as unknown as VideoGateway;
  const start = vi.fn(
      async (_session: VideoSession, _audioOnly: boolean) => {},
    ),
    stop = vi.fn(),
    peerFactory = vi.fn(() => ({ start, stop })) satisfies PeerFactory;
  return {
    auth,
    client,
    start,
    stop,
    peerFactory,
    revoke: () => subscriber?.(null),
  };
}
beforeEach(() =>
  vi.spyOn(HTMLMediaElement.prototype, "play").mockResolvedValue(),
);
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});
it("opening a private panel does not acquire media and requesting requires confirmation", async () => {
  const f = fixture(null);
  render(
    <VideoPanel
      auth={f.auth}
      uid="synthetic"
      target={{ role: "patient", appointmentId: id }}
      language="en"
      client={f.client}
      peerFactory={f.peerFactory}
    />,
  );
  await screen.findByText("No call has been requested yet.");
  expect(f.peerFactory).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Request this call" }));
  expect(f.client.request).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "Confirm call request" }));
  await screen.findByText("Waiting for the clinician to admit the call.");
  expect(f.client.request).toHaveBeenCalledOnce();
  expect(f.peerFactory).not.toHaveBeenCalled();
});
it("explicit audio join starts one peer, and end stops it before waiting for server acknowledgement", async () => {
  const f = fixture({ ...waiting, state: "admitted", canSignal: true });
  render(
    <VideoPanel
      auth={f.auth}
      uid="synthetic"
      target={{ role: "patient", appointmentId: id }}
      language="en"
      client={f.client}
      peerFactory={f.peerFactory}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Join with audio" }),
  );
  await waitFor(() => expect(f.start).toHaveBeenCalledOnce());
  expect(f.start.mock.calls[0][1]).toBe(true);
  let release!: (value: VideoSession) => void;
  vi.mocked(f.client.end).mockImplementation(
    () => new Promise((resolve) => (release = resolve)),
  );
  fireEvent.click(screen.getByRole("button", { name: "End call" }));
  expect(f.client.end).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "End for everyone" }));
  await waitFor(() => expect(f.client.end).toHaveBeenCalledOnce());
  expect(f.stop).toHaveBeenCalledOnce();
  await act(async () => release({ ...waiting, state: "ended" }));
  await screen.findByText("This call has ended.");
});
it("account revocation clears the room and stops an active join", async () => {
  const f = fixture({ ...waiting, state: "admitted", canSignal: true });
  render(
    <VideoPanel
      auth={f.auth}
      uid="synthetic"
      target={{ role: "patient", appointmentId: id }}
      language="en"
      client={f.client}
      peerFactory={f.peerFactory}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Join with camera" }),
  );
  await waitFor(() => expect(f.start).toHaveBeenCalledOnce());
  act(() => f.revoke());
  await screen.findByText(
    "Your call access has changed. Sign in again or check with the clinic.",
  );
  expect(f.stop).toHaveBeenCalledOnce();
  expect(screen.queryByRole("button", { name: "Join with camera" })).toBeNull();
  expect(
    screen.queryByText("The call is admitted. Join when you are ready."),
  ).toBeNull();
});
it("Arabic clinician admission is explicit and never starts camera access", async () => {
  const f = fixture({ ...waiting, participant: "clinician", canAdmit: true });
  render(
    <VideoPanel
      auth={f.auth}
      uid="synthetic"
      target={{ role: "clinician", appointmentId: id, clinicId: 7 }}
      language="ar"
      client={f.client}
      peerFactory={f.peerFactory}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "السماح للمريض بالدخول" }),
  );
  expect(f.client.admit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "تأكيد السماح" }));
  await screen.findByRole("button", { name: "الانضمام بالصوت" });
  expect(f.client.admit).toHaveBeenCalledOnce();
  expect(f.peerFactory).not.toHaveBeenCalled();
});
it("confirmation keyboard focus and Escape return to the action without submitting", async () => {
  const f = fixture(null);
  render(
    <VideoPanel
      auth={f.auth}
      uid="synthetic"
      target={{ role: "patient", appointmentId: id }}
      language="en"
      client={f.client}
      peerFactory={f.peerFactory}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Request this call" }),
  );
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Confirm call request" }),
  );
  fireEvent.keyDown(screen.getByRole("group", { name: "Request this call" }), {
    key: "Escape",
  });
  expect(document.activeElement).toBe(
    screen.getByRole("button", { name: "Request this call" }),
  );
  expect(f.client.request).not.toHaveBeenCalled();
});

it("live media controls report fixed actions after changing the actual local tracks", async () => {
  const f = fixture({ ...waiting, state: "admitted", canSignal: true });
  const audio = { enabled: true },
    video = { enabled: true };
  const local = {
    getAudioTracks: () => [audio],
    getVideoTracks: () => [video],
  } as unknown as MediaStream;
  const track = vi.spyOn(usage, "track").mockImplementation(() => {});
  const peerFactory: PeerFactory = (report, streams) => ({
    start: async () => {
      streams(local, null);
      report({ phase: "connected" });
    },
    stop: vi.fn(),
  });
  render(
    <VideoPanel
      auth={f.auth}
      uid="synthetic"
      target={{ role: "patient", appointmentId: id }}
      language="en"
      client={f.client}
      peerFactory={peerFactory}
    />,
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Join with camera" }),
  );
  fireEvent.click(
    await screen.findByRole("button", { name: "Mute microphone" }),
  );
  expect(audio.enabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Unmute microphone" }));
  expect(audio.enabled).toBe(true);
  fireEvent.click(screen.getByRole("button", { name: "Pause camera" }));
  expect(video.enabled).toBe(false);
  fireEvent.click(screen.getByRole("button", { name: "Resume camera" }));
  expect(video.enabled).toBe(true);
  const controls = track.mock.calls.filter(
    ([event, , details]) =>
      event === "action_success" &&
      [
        "mute_microphone",
        "unmute_microphone",
        "pause_camera",
        "resume_camera",
      ].includes(details?.action || ""),
  );
  expect(
    controls.map(([, screen, details]) => ({
      screen,
      action: details?.action,
      outcome: details?.outcome,
    })),
  ).toEqual([
    { screen: "video", action: "mute_microphone", outcome: "success" },
    { screen: "video", action: "unmute_microphone", outcome: "success" },
    { screen: "video", action: "pause_camera", outcome: "success" },
    { screen: "video", action: "resume_camera", outcome: "success" },
  ]);
  expect(JSON.stringify(controls)).not.toContain(id);
});

it("a confirmation opened at the session-load commit survives that load effect without admitting implicitly", async () => {
  const f = fixture({ ...waiting, participant: "clinician", canAdmit: true });
  let clicked = false;
  render(
    <Profiler
      id="video-ready"
      onRender={() => {
        const button = document.querySelector<HTMLButtonElement>(
          '[data-video-trigger="admit"]',
        );
        if (button && !clicked) {
          clicked = true;
          button.click();
        }
      }}
    >
      <VideoPanel
        auth={f.auth}
        uid="synthetic"
        target={{ role: "clinician", appointmentId: id, clinicId: 7 }}
        language="en"
        client={f.client}
        peerFactory={f.peerFactory}
      />
    </Profiler>,
  );
  await screen.findByRole("button", { name: "Confirm admission" });
  expect(clicked).toBe(true);
  expect(f.client.admit).not.toHaveBeenCalled();
  expect(f.peerFactory).not.toHaveBeenCalled();
});

for (const change of ["epoch", "revoked"] as const) {
  it(`invalidates an open confirmation on a genuine ${change} context change`, async () => {
    const f = fixture({ ...waiting, participant: "clinician", canAdmit: true });
    render(
      <VideoPanel
        auth={f.auth}
        uid="synthetic"
        target={{ role: "clinician", appointmentId: id, clinicId: 7 }}
        language="en"
        client={f.client}
        peerFactory={f.peerFactory}
      />,
    );
    fireEvent.click(
      await screen.findByRole("button", { name: "Admit patient" }),
    );
    await screen.findByRole("button", { name: "Confirm admission" });
    if (change === "revoked") {
      act(() => f.revoke());
      await screen.findByText(
        "Your call access has changed. Sign in again or check with the clinic.",
      );
    } else {
      vi.mocked(f.client.load).mockResolvedValue({
        ...waiting,
        participant: "clinician",
        canAdmit: true,
        epoch: "33333333-3333-4333-8333-333333333333",
      });
      act(() => document.dispatchEvent(new Event("visibilitychange")));
      await waitFor(() => expect(f.client.load).toHaveBeenCalledTimes(2));
    }
    await waitFor(() =>
      expect(
        screen.queryByRole("button", { name: "Confirm admission" }),
      ).not.toBeInTheDocument(),
    );
    expect(f.client.admit).not.toHaveBeenCalled();
    expect(f.peerFactory).not.toHaveBeenCalled();
  });
}
