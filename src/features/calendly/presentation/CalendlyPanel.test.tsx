import { render, screen, waitFor, cleanup } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, expect, it, vi } from "vitest";
import type { AuthGateway } from "../../../core/auth/gateway";
import type { CalendlyConnection } from "@aladdin/bookwell-contract/client";
import type { CalendlyGateway } from "../data/gateway";
import { CalendlyPanel } from "./CalendlyPanel";
afterEach(cleanup);
const auth = {} as AuthGateway;
const disconnected: CalendlyConnection = {
  status: "not_connected",
  version: 0,
  providerName: null,
  providerEmail: null,
  connectedAt: null,
  authorizationExpiresAt: null,
  revocationPending: false,
};
const connected: CalendlyConnection = {
  ...disconnected,
  status: "connected",
  version: 2,
  providerName: "Synthetic clinician",
  providerEmail: "synthetic@example.test",
  connectedAt: 1800000000000,
};
function gateway(value = connected): CalendlyGateway {
  return {
    load: vi.fn(async () => value),
    begin: vi.fn(),
    complete: vi.fn(async () => connected),
    disconnect: vi.fn(async () => ({ ...disconnected, version: 3 })),
  };
}
it("does not exchange provider consent until the clinician explicitly confirms", async () => {
  const client = gateway({
    ...disconnected,
    status: "pending_confirmation",
    version: 1,
  });
  const user = userEvent.setup();
  render(
    <CalendlyPanel
      auth={auth}
      uid="one"
      clinicId={1}
      language="en"
      client={client}
    />,
  );
  await screen.findByText("Ready for your confirmation");
  expect(client.complete).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Finish connecting" }));
  await screen.findByText("Connected");
  expect(client.complete).toHaveBeenCalledWith(
    { confirmConnection: true, requestId: expect.any(String) },
    expect.any(AbortSignal),
  );
});
it("requires a separate, version-bound disconnect confirmation", async () => {
  const client = gateway();
  const user = userEvent.setup();
  render(
    <CalendlyPanel
      auth={auth}
      uid="one"
      clinicId={1}
      language="en"
      client={client}
    />,
  );
  await screen.findByText("synthetic@example.test");
  await user.click(screen.getByRole("button", { name: "Disconnect Calendly" }));
  expect(client.disconnect).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Keep connection" }));
  expect(client.disconnect).not.toHaveBeenCalled();
  await user.click(screen.getByRole("button", { name: "Disconnect Calendly" }));
  await user.click(screen.getByRole("button", { name: "Confirm disconnect" }));
  await screen.findByText("Not connected");
  expect(client.disconnect).toHaveBeenCalledWith(
    {
      confirmDisconnect: true,
      expectedVersion: 2,
      requestId: expect.any(String),
    },
    expect.any(AbortSignal),
  );
});
it("hides old private provider details immediately on client replacement and ignores its late response", async () => {
  let resolve!: (value: CalendlyConnection) => void;
  const old = gateway();
  old.load = vi.fn(
    () =>
      new Promise<CalendlyConnection>((r) => {
        resolve = r;
      }),
  );
  const next = gateway(disconnected);
  const view = render(
    <CalendlyPanel
      auth={auth}
      uid="one"
      clinicId={1}
      language="en"
      client={old}
    />,
  );
  view.rerender(
    <CalendlyPanel
      auth={auth}
      uid="two"
      clinicId={1}
      language="en"
      client={next}
    />,
  );
  await screen.findByText("Not connected");
  resolve(connected);
  await waitFor(() =>
    expect(screen.queryByText("synthetic@example.test")).toBeNull(),
  );
});
it("clears private data and blocks actions after a failed command until a fresh status load", async () => {
  const client = gateway({
    ...disconnected,
    status: "pending_confirmation",
    version: 1,
  });
  client.complete = vi.fn(async () => {
    throw Error("synthetic unauthorized");
  });
  const user = userEvent.setup();
  render(
    <CalendlyPanel
      auth={auth}
      uid="one"
      clinicId={1}
      language="en"
      client={client}
    />,
  );
  await user.click(
    await screen.findByRole("button", { name: "Finish connecting" }),
  );
  await screen.findByRole("alert");
  expect(
    screen.queryByRole("button", { name: "Finish connecting" }),
  ).toBeNull();
  expect(
    screen.queryByRole("button", { name: "Disconnect Calendly" }),
  ).toBeNull();
  await user.click(screen.getByRole("button", { name: "Refresh status" }));
  await screen.findByRole("button", { name: "Finish connecting" });
});
it("rejects untrusted provider navigation even from an injected gateway", async () => {
  const client = gateway(disconnected);
  client.begin = vi.fn(async () => ({
    authorizationUrl: "https://evil.example/",
    expiresAt: 1800000000000,
  }));
  const navigate = vi.fn(),
    user = userEvent.setup();
  render(
    <CalendlyPanel
      auth={auth}
      uid="one"
      clinicId={1}
      language="ar"
      client={client}
      navigate={navigate}
    />,
  );
  await user.click(await screen.findByRole("button", { name: "ربط Calendly" }));
  await screen.findByRole("alert");
  expect(navigate).not.toHaveBeenCalled();
});
