import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { AuthGateway } from "../../core/auth/gateway";
import { InvitationPanel } from "./InvitationPanel";
import type { InvitationGateway } from "./gateway";
const token = "a".repeat(43),
  preview = {
    clinicId: 12,
    clinicName: "Synthetic clinic",
    role: "receptionist" as const,
    expiresAt: Date.now() + 86400000,
    status: "pending" as const,
  };
function gateway(): InvitationGateway {
  return {
    preview: vi.fn(async () => preview),
    accept: vi.fn(async () => ({
      clinicId: 12,
      name: "Synthetic clinic",
      slug: "synthetic",
      timezone: "UTC",
      role: "receptionist" as const,
      isOwner: false,
    })),
  };
}
function view(client = gateway(), language: "en" | "ar" = "en") {
  const onJoined = vi.fn(),
    onDismiss = vi.fn();
  return {
    ...render(
      <InvitationPanel
        auth={{} as AuthGateway}
        uid="recipient"
        language={language}
        token={token}
        client={client}
        onJoined={onJoined}
        onDismiss={onDismiss}
      />,
    ),
    client,
    onJoined,
    onDismiss,
    actor: userEvent.setup(),
  };
}
it("shows the actual clinic and role without joining until explicit confirmation", async () => {
  const { client, actor, onJoined } = view();
  await screen.findByRole("heading", { name: "Synthetic clinic" });
  expect(screen.getByText("Your role: Office assistant")).toBeVisible();
  expect(client.accept).not.toHaveBeenCalled();
  await actor.click(screen.getByRole("button", { name: "Join this clinic" }));
  expect(client.accept).toHaveBeenCalledWith(token, expect.any(AbortSignal));
  expect(onJoined).toHaveBeenCalledWith(
    expect.objectContaining({ clinicId: 12, isOwner: false }),
  );
});
it("dismisses without accepting", async () => {
  const { client, actor, onDismiss } = view();
  await screen.findByText("Synthetic clinic");
  await actor.click(screen.getByRole("button", { name: "Dismiss invitation" }));
  expect(onDismiss).toHaveBeenCalledOnce();
  expect(client.accept).not.toHaveBeenCalled();
});
it("shows a safe wrong-account or expired-link error and retries preview", async () => {
  const client = gateway();
  vi.mocked(client.preview).mockRejectedValueOnce(
    Error("private email or provider detail"),
  );
  const { actor } = view(client);
  await screen.findByRole("alert");
  expect(
    screen.queryByText("private email or provider detail"),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("button", { name: "Join this clinic" }),
  ).not.toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("Synthetic clinic");
  expect(client.preview).toHaveBeenCalledTimes(2);
});
it("retries uncertain acceptance with the same private token and blocks duplicate activation", async () => {
  const client = gateway();
  vi.mocked(client.accept).mockRejectedValueOnce(Error("uncertain"));
  const { actor, onJoined } = view(client);
  await screen.findByText("Synthetic clinic");
  await actor.click(screen.getByRole("button", { name: "Join this clinic" }));
  await screen.findByRole("alert");
  await actor.click(screen.getByRole("button", { name: "Join this clinic" }));
  expect(vi.mocked(client.accept).mock.calls.map((c) => c[0])).toEqual([
    token,
    token,
  ]);
  expect(onJoined).toHaveBeenCalledOnce();
});
it("does not reaccept an already joined invitation", async () => {
  const client = gateway();
  vi.mocked(client.preview).mockResolvedValue({
    ...preview,
    status: "accepted",
  });
  const { actor, onJoined } = view(client);
  await screen.findByText("You already joined this clinic.");
  expect(
    screen.queryByRole("button", { name: "Join this clinic" }),
  ).not.toBeInTheDocument();
  await actor.click(
    screen.getByRole("button", { name: "Continue to your clinics" }),
  );
  expect(client.accept).not.toHaveBeenCalled();
  expect(onJoined).toHaveBeenCalledOnce();
});
it("cancels work on unmount and uses Arabic labels", async () => {
  const { client, unmount } = view(gateway(), "ar");
  await screen.findByText("Synthetic clinic");
  expect(
    screen.getByRole("button", { name: "الانضمام لهذه العيادة" }),
  ).toBeVisible();
  const signal = vi.mocked(client.preview).mock.calls[0][1];
  unmount();
  expect(signal.aborted).toBe(true);
});
