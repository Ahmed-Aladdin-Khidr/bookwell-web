import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ClinicWorkspace } from "./ClinicWorkspace";
const clinic = {
  clinicId: 1,
  name: "Synthetic clinic",
  slug: "clinic-synthetic",
  timezone: "UTC",
  role: "practitioner" as const,
  isOwner: true,
};
async function fill() {
  const actor = userEvent.setup();
  await actor.click(
    screen.getByText("Create a clinic", { selector: "summary" }),
  );
  await actor.type(screen.getByLabelText("Clinic name"), "Synthetic clinic");
  await actor.clear(screen.getByLabelText("Clinic time zone"));
  await actor.type(screen.getByLabelText("Clinic time zone"), "UTC");
  return actor;
}
it("submits clinic fields with a stable request ID and no client role or owner", async () => {
  const create = vi.fn(async () => clinic),
    onCreated = vi.fn();
  render(
    <ClinicWorkspace
      language="en"
      clinics={[]}
      create={create}
      onCreated={onCreated}
    />,
  );
  const actor = await fill();
  await actor.click(screen.getByRole("button", { name: "Create a clinic" }));
  expect(create).toHaveBeenCalledWith(
    {
      name: "Synthetic clinic",
      timezone: "UTC",
      requestId: expect.any(String),
    },
    expect.any(AbortSignal),
  );
  expect(onCreated).toHaveBeenCalledWith(clinic);
  expect(await screen.findByRole("status")).toHaveTextContent(
    "workspace is private",
  );
});
it("keeps the same request ID on uncertain failure and changes it when the user changes the intent", async () => {
  const create = vi
    .fn()
    .mockRejectedValue(new Error("private provider detail"));
  render(
    <ClinicWorkspace
      language="en"
      clinics={[]}
      create={create}
      onCreated={vi.fn()}
    />,
  );
  const actor = await fill();
  const submit = () =>
    actor.click(screen.getByRole("button", { name: "Create a clinic" }));
  await submit();
  await screen.findByRole("alert");
  await submit();
  expect(create.mock.calls[0][0].requestId).toBe(
    create.mock.calls[1][0].requestId,
  );
  await actor.type(screen.getByLabelText("Clinic name"), " changed");
  await submit();
  expect(create.mock.calls[2][0].requestId).not.toBe(
    create.mock.calls[1][0].requestId,
  );
  expect(screen.queryByText("private provider detail")).not.toBeInTheDocument();
});
it("prevents duplicate submission and cancels the pending request on unmount", async () => {
  let signal: AbortSignal | undefined;
  const create = vi.fn((_input, value) => {
    signal = value;
    return new Promise<typeof clinic>(() => {});
  });
  const view = render(
    <ClinicWorkspace
      language="en"
      clinics={[]}
      create={create}
      onCreated={vi.fn()}
    />,
  );
  const actor = await fill();
  await actor.click(screen.getByRole("button", { name: "Create a clinic" }));
  expect(screen.getByRole("button", { name: "Creating…" })).toBeDisabled();
  view.unmount();
  expect(signal?.aborted).toBe(true);
});
it("shows persisted memberships and Arabic generic-clinic labels without invented navigation", () => {
  render(
    <ClinicWorkspace
      language="ar"
      clinics={[clinic]}
      create={vi.fn()}
      onCreated={vi.fn()}
    />,
  );
  expect(screen.getByText("عياداتك")).toBeVisible();
  expect(screen.getByText("Synthetic clinic")).toBeVisible();
  expect(screen.getByText("المالك")).toBeVisible();
  expect(
    screen.getByText("إنشاء عيادة", { selector: "summary" }),
  ).toBeVisible();
});
it("offers team management only for owner memberships and loads it when opened", async () => {
  const renderTeam = vi.fn(() => <p>Synthetic team panel</p>);
  render(
    <ClinicWorkspace
      language="en"
      clinics={[
        clinic,
        { ...clinic, clinicId: 2, name: "Other clinic", isOwner: false },
      ]}
      create={vi.fn()}
      onCreated={vi.fn()}
      renderTeam={renderTeam}
    />,
  );
  expect(
    screen.getAllByText("Manage team", { selector: "summary" }),
  ).toHaveLength(1);
  expect(renderTeam).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByText("Manage team", { selector: "summary" }),
  );
  expect(await screen.findByText("Synthetic team panel")).toBeVisible();
  expect(renderTeam).toHaveBeenCalledWith(1);
});
it("defers public profile settings and offers them only to clinic owners", async () => {
  const renderDirectory = vi.fn(() => <p>Synthetic publication settings</p>);
  render(
    <ClinicWorkspace
      language="en"
      clinics={[clinic, { ...clinic, clinicId: 2, isOwner: false }]}
      create={vi.fn()}
      onCreated={vi.fn()}
      renderDirectory={renderDirectory}
    />,
  );
  expect(
    screen.getAllByText("Public clinic profile", { selector: "summary" }),
  ).toHaveLength(1);
  expect(renderDirectory).not.toHaveBeenCalled();
  await userEvent.click(
    screen.getByText("Public clinic profile", { selector: "summary" }),
  );
  expect(
    await screen.findByText("Synthetic publication settings"),
  ).toBeVisible();
  expect(renderDirectory).toHaveBeenCalledWith(clinic);
});
it("shows Calendly only to clinicians, including returning clinicians, never owner-only or reception roles", async () => {
  const renderCalendly = vi.fn(() => (
    <p>Synthetic private Calendly settings</p>
  ));
  const view = render(
    <ClinicWorkspace
      language="en"
      clinics={[{ ...clinic, role: "receptionist", isOwner: true }]}
      create={vi.fn()}
      onCreated={vi.fn()}
      renderCalendly={renderCalendly}
      calendlyReturnClinicId={1}
    />,
  );
  expect(screen.queryByText("Your Calendly connection")).toBeNull();
  expect(renderCalendly).not.toHaveBeenCalled();
  view.rerender(
    <ClinicWorkspace
      language="en"
      clinics={[clinic]}
      create={vi.fn()}
      onCreated={vi.fn()}
      renderCalendly={renderCalendly}
      calendlyReturnClinicId={1}
    />,
  );
  expect(
    await screen.findByText("Synthetic private Calendly settings"),
  ).toBeInTheDocument();
});
