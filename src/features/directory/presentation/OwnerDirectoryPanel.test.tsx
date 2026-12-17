import { it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { OwnerDirectoryPanel, emptyPublicProfile } from "./OwnerDirectoryPanel";
import type { DirectoryOwnerGateway } from "../data/owner-gateway";
const profile = {
  ...emptyPublicProfile(),
  name: "Synthetic public clinic",
  specialty: "General medicine",
  location: "Synthetic city",
};
function setup(
  published = false,
  overrides: Partial<DirectoryOwnerGateway> = {},
) {
  const client = {
    load: vi.fn(async () => ({ published, profile })),
    save: vi.fn(async (_id, input) => ({
      published: input.published,
      profile: input.profile ?? profile,
    })),
    ...overrides,
  } satisfies DirectoryOwnerGateway;
  const view = render(
    <OwnerDirectoryPanel
      clinicId={7}
      clinicName="Private internal name"
      slug="clinic-synthetic"
      language="en"
      client={client}
    />,
  );
  return { client, view, actor: userEvent.setup() };
}
it("starts with no inherited account or clinic details and requires fresh publication consent after edits", async () => {
  const { client, actor } = setup(false, {
    load: vi.fn(async () => ({ published: false })),
  });
  const name = await screen.findByLabelText("Public clinic name");
  expect(name).toHaveValue("");
  expect(screen.getByLabelText("Public email (optional)")).toHaveValue("");
  const publish = screen.getByRole("button", { name: "Publish profile" });
  expect(publish).toBeDisabled();
  await actor.type(name, profile.name);
  await actor.type(screen.getByLabelText("Specialty"), profile.specialty);
  await actor.type(screen.getByLabelText("City or area"), profile.location);
  const consent = screen.getByRole("checkbox");
  await actor.click(consent);
  await actor.type(name, " edited");
  expect(consent).not.toBeChecked();
  expect(publish).toBeDisabled();
  await actor.click(consent);
  await actor.click(publish);
  expect(client.save).toHaveBeenCalledWith(
    7,
    {
      published: true,
      confirmPublic: true,
      profile: {
        ...profile,
        name: profile.name + " edited",
        additionalPublicPhones: new Set(),
      },
    },
    expect.any(AbortSignal),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Public profile saved",
  );
  expect(consent).not.toBeChecked();
});
it("saves a private draft without publication consent and normalizes Arabic and Persian phone digits", async () => {
  const { client, actor } = setup();
  await screen.findByLabelText("Public clinic name");
  await actor.type(screen.getByLabelText("Public phone (optional)"), "+٢٠ ۱۲۳");
  await actor.click(screen.getByRole("button", { name: "Save privately" }));
  expect(client.save).toHaveBeenCalledWith(
    7,
    {
      published: false,
      profile: {
        ...profile,
        publicPhone: "+20 123",
        additionalPublicPhones: new Set(),
      },
    },
    expect.any(AbortSignal),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Profile saved privately",
  );
  expect(
    screen.queryByRole("link", { name: "View published profile" }),
  ).not.toBeInTheDocument();
});
it("withdraws only after confirmation and does not publish unsaved edits in the withdrawal payload", async () => {
  const { client, actor } = setup(true);
  await screen.findByLabelText("Public clinic name");
  await actor.type(screen.getByLabelText("Public clinic name"), " unsaved");
  await actor.click(screen.getByRole("button", { name: "Withdraw listing" }));
  expect(client.save).not.toHaveBeenCalled();
  await actor.click(screen.getByRole("button", { name: "Cancel" }));
  expect(client.save).not.toHaveBeenCalled();
  await actor.click(screen.getByRole("button", { name: "Withdraw listing" }));
  await actor.click(screen.getByRole("button", { name: "Confirm withdrawal" }));
  expect(client.save).toHaveBeenCalledWith(
    7,
    { published: false },
    expect.any(AbortSignal),
  );
  expect(await screen.findByRole("status")).toHaveTextContent(
    "Listing withdrawn",
  );
  expect(screen.getByLabelText("Public clinic name")).toHaveValue(
    profile.name + " unsaved",
  );
});
it("keeps private provider details out of errors and permits retry after load failure", async () => {
  const load = vi
    .fn()
    .mockRejectedValueOnce(new Error("private account data"))
    .mockResolvedValue({ published: false, profile });
  const { actor } = setup(false, { load });
  await screen.findByRole("alert");
  expect(screen.queryByText("private account data")).not.toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByLabelText("Public clinic name")).toHaveValue(
    profile.name,
  );
});
it("blocks duplicate mutation and cancels the pending request when the panel is closed", async () => {
  const save = vi.fn((_id, _input, _signal) => new Promise<never>(() => {}));
  const { actor, view } = setup(false, { save });
  await screen.findByLabelText("Public clinic name");
  await actor.click(screen.getByRole("button", { name: "Save privately" }));
  await waitFor(() => expect(save).toHaveBeenCalledTimes(1));
  expect(screen.getByRole("checkbox")).toBeDisabled();
  view.unmount();
  expect(save.mock.calls[0][2].aborted).toBe(true);
});
it("uses the shared contract to reject an invalid public telephone without sending the draft", async () => {
  const { actor, client } = setup();
  await screen.findByLabelText("Public clinic name");
  await actor.type(
    screen.getByLabelText("Public phone (optional)"),
    "invalid-number",
  );
  await actor.click(screen.getByRole("button", { name: "Save privately" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "valid public phone",
  );
  expect(client.save).not.toHaveBeenCalled();
});
it("publishes additional numbers deliberately and clears them when removed", async () => {
  const { client, actor } = setup();
  await screen.findByLabelText("Public clinic name");
  await actor.click(screen.getByRole("button", { name: "Add another number" }));
  await actor.type(
    screen.getByLabelText("Additional clinic phone 1"),
    "+٢٠ ٤٥٦",
  );
  await actor.click(screen.getByRole("button", { name: "Save privately" }));
  expect(client.save).toHaveBeenLastCalledWith(
    7,
    {
      published: false,
      profile: { ...profile, additionalPublicPhones: new Set(["+20 456"]) },
    },
    expect.any(AbortSignal),
  );
  await screen.findByText("Profile saved privately.");
  await actor.click(screen.getByRole("button", { name: "Remove phone 1" }));
  await actor.click(screen.getByRole("button", { name: "Save privately" }));
  expect(client.save).toHaveBeenLastCalledWith(
    7,
    {
      published: false,
      profile: { ...profile, additionalPublicPhones: new Set() },
    },
    expect.any(AbortSignal),
  );
});
