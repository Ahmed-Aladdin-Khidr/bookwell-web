import { it, expect, vi } from "vitest";
import { render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { TeamPanel } from "./TeamPanel";
import type { StaffGateway } from "./gateway";
const invitation = {
  id: "11111111-1111-4111-8111-111111111111",
  email: "staff@example.invalid",
  role: "receptionist" as const,
  status: "pending" as const,
  expiresAt: Date.now() + 86400000,
};
function gateway(): StaffGateway {
  return {
    members: vi.fn(async () => ({
      members: [
        {
          accountId: 1,
          name: "Owner",
          email: "owner@example.invalid",
          role: "practitioner" as const,
          isOwner: true,
        },
        {
          accountId: 2,
          name: "Synthetic staff",
          email: "staff@example.invalid",
          role: "receptionist" as const,
          isOwner: false,
        },
      ],
      nextAfter: null,
    })),
    invitations: vi.fn(async () => ({
      invitations: [invitation],
      nextAfter: null,
    })),
    invite: vi.fn(async () => ({ invitation, token: "a".repeat(43) })),
    revoke: vi.fn(async () => ({ done: true })),
    remove: vi.fn(async () => ({ done: true })),
  };
}
async function setup(client = gateway(), language: "en" | "ar" = "en") {
  const view = render(
    <TeamPanel clinicId={12} language={language} client={client} />,
  );
  await screen.findByText("Synthetic staff", { selector: "strong" });
  return { actor: userEvent.setup(), client, ...view };
}
it("binds owner actions to the clinic and requires explicit confirmation before removing staff", async () => {
  const { actor, client } = await setup();
  expect(
    screen.queryByRole("button", { name: "Remove access Owner" }),
  ).not.toBeInTheDocument();
  await actor.click(
    screen.getByRole("button", { name: "Remove access Synthetic staff" }),
  );
  expect(client.remove).not.toHaveBeenCalled();
  await actor.click(screen.getByRole("button", { name: "Cancel" }));
  expect(client.remove).not.toHaveBeenCalled();
  await actor.click(
    screen.getByRole("button", { name: "Remove access Synthetic staff" }),
  );
  await actor.click(screen.getByRole("button", { name: "Confirm" }));
  expect(client.remove).toHaveBeenCalledWith(12, 2, expect.any(AbortSignal));
  await screen.findByText("Team updated.");
});
it("keeps invitation retry intent stable and only exposes the private token in a fragment", async () => {
  const client = gateway();
  vi.mocked(client.invite).mockRejectedValueOnce(
    Error("private provider detail"),
  );
  const { actor } = await setup(client);
  await actor.type(
    screen.getByLabelText("Staff email"),
    "staff@example.invalid",
  );
  await actor.selectOptions(screen.getByLabelText("Role"), "receptionist");
  await actor.click(screen.getByRole("button", { name: "Create invitation" }));
  await screen.findByRole("alert");
  expect(screen.queryByText("private provider detail")).not.toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Create invitation" }));
  const link = await screen.findByLabelText("Private invitation link");
  expect(link).toHaveValue(
    `https://app.bookwell.aladdinpop.com/app/#invite=${"a".repeat(43)}`,
  );
  expect(vi.mocked(client.invite).mock.calls[0][1]).toEqual(
    vi.mocked(client.invite).mock.calls[1][1],
  );
  expect(location.hash).toBe("");
  expect(localStorage.length).toBe(0);
});
it("revokes only after confirmation and clears any shared link", async () => {
  const { actor, client } = await setup();
  await actor.click(
    screen.getByRole("button", {
      name: "Revoke invitation staff@example.invalid",
    }),
  );
  expect(client.revoke).not.toHaveBeenCalled();
  const group = screen.getByRole("group", { name: "Revoke invitation" });
  await actor.click(within(group).getByRole("button", { name: "Confirm" }));
  expect(client.revoke).toHaveBeenCalledWith(
    12,
    invitation.id,
    expect.any(AbortSignal),
  );
  await screen.findByText("Team updated.");
});
it("cancels pending team requests on unmount and offers safe initial-load retry", async () => {
  const client = gateway();
  vi.mocked(client.members).mockRejectedValueOnce(Error("private"));
  const view = render(
    <TeamPanel clinicId={12} language="en" client={client} />,
  );
  await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("Synthetic staff", { selector: "strong" });
  const signal = vi.mocked(client.members).mock.calls[1][2];
  view.unmount();
  expect(signal.aborted).toBe(true);
});
it("uses Arabic roles and invitation controls", async () => {
  await setup(gateway(), "ar");
  expect(screen.getByRole("heading", { name: "فريق العيادة" })).toBeVisible();
  expect(screen.getByLabelText("بريد الموظف")).toBeVisible();
  expect(screen.getByRole("button", { name: "إنشاء دعوة" })).toBeVisible();
});

it("opens Arabic invitations directly on the private app with a fragment-only token", async () => {
  const { actor } = await setup(gateway(), "ar");
  await actor.type(
    screen.getByLabelText("بريد الموظف"),
    "staff@example.invalid",
  );
  await actor.click(screen.getByRole("button", { name: "إنشاء دعوة" }));
  const field = await screen.findByLabelText("رابط دعوة خاص");
  const url = new URL((field as HTMLInputElement).value);
  expect(url.origin).toBe("https://app.bookwell.aladdinpop.com");
  expect(url.pathname).toBe("/ar/app/");
  expect(url.search).toBe("");
  expect(url.hash).toBe(`#invite=${"a".repeat(43)}`);
});
