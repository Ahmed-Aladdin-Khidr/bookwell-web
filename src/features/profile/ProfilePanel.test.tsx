import { it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { ProfilePanel } from "./ProfilePanel";
import type { AuthGateway } from "../../core/auth/gateway";
import type { AccountGateway } from "../../core/api/account";
const user = {
  id: 1,
  name: "Synthetic person",
  email: "person@example.invalid",
  phone: "",
  language: "en" as const,
};
const client = (): AccountGateway => ({
  createClinic: vi.fn(),
  load: vi.fn(async () => ({ user, clinics: [] })),
  save: vi.fn(async (profile) => ({ ...user, ...profile })),
});
const auth = {} as AuthGateway;
it("loads saved identity and submits only editable profile fields including Arabic", async () => {
  const api = client();
  render(
    <ProfilePanel auth={auth} uid="synthetic" language="en" client={api} />,
  );
  await userEvent.click(
    await screen.findByText("Your profile", { selector: "summary" }),
  );
  const input = await screen.findByLabelText("Full name");
  const actor = userEvent.setup();
  await actor.clear(input);
  await actor.type(input, "مستخدم تجريبي");
  await actor.selectOptions(screen.getByLabelText("Preferred language"), "ar");
  await actor.click(screen.getByRole("button", { name: "Save profile" }));
  expect(api.save).toHaveBeenCalledWith(
    { name: "مستخدم تجريبي", phone: "", language: "ar" },
    expect.any(AbortSignal),
  );
  expect(await screen.findByText("Profile saved.")).toBeVisible();
  expect(
    screen.queryByRole("textbox", { name: "Sign-in email" }),
  ).not.toBeInTheDocument();
});
it("offers a bounded retry and never renders raw provider failure details", async () => {
  const api = client();
  vi.mocked(api.load).mockRejectedValueOnce(
    new Error("private backend details"),
  );
  render(
    <ProfilePanel auth={auth} uid="synthetic" language="ar" client={api} />,
  );
  expect(await screen.findByRole("alert")).toHaveTextContent("تعذر تحميل");
  expect(screen.queryByText("private backend details")).not.toBeInTheDocument();
  await userEvent.click(screen.getByRole("button", { name: "حاول مرة أخرى" }));
  await userEvent.click(
    await screen.findByText("ملفك الشخصي", { selector: "summary" }),
  );
  expect(await screen.findByLabelText("الاسم الكامل")).toBeVisible();
  expect(screen.getByLabelText("الاسم الكامل")).toHaveValue(user.name);
});
it("unmount cancels an in-flight save and disables duplicate submission", async () => {
  const api = client();
  let signal: AbortSignal | undefined;
  api.save = vi.fn((_profile, value) => {
    signal = value;
    return new Promise<typeof user>(() => {});
  });
  const view = render(
    <ProfilePanel auth={auth} uid="synthetic" language="en" client={api} />,
  );
  await userEvent.click(
    await screen.findByText("Your profile", { selector: "summary" }),
  );
  await screen.findByLabelText("Full name");
  await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
  expect(screen.getByRole("button", { name: "Save profile" })).toBeDisabled();
  view.unmount();
  expect(signal?.aborted).toBe(true);
});
it("save failure preserves entered values and shows safe feedback", async () => {
  const api = client();
  vi.mocked(api.save).mockRejectedValue(new Error("private failure"));
  render(
    <ProfilePanel auth={auth} uid="synthetic" language="en" client={api} />,
  );
  await userEvent.click(
    await screen.findByText("Your profile", { selector: "summary" }),
  );
  const input = await screen.findByLabelText("Full name");
  await userEvent.type(input, " edited");
  await userEvent.click(screen.getByRole("button", { name: "Save profile" }));
  await waitFor(() =>
    expect(screen.getByRole("alert")).toHaveTextContent("could not be saved"),
  );
  expect(input).toHaveValue("Synthetic person edited");
  expect(screen.queryByText("private failure")).not.toBeInTheDocument();
});

it("keeps deferred Calendly out of the released clinician workspace in both languages", async () => {
  const api = client();
  vi.mocked(api.load).mockResolvedValue({
    user,
    clinics: [
      {
        clinicId: 7,
        name: "Synthetic clinic",
        slug: "synthetic-clinic",
        timezone: "UTC",
        role: "practitioner",
        isOwner: true,
      },
    ],
  });
  const view = render(
    <ProfilePanel auth={auth} uid="synthetic" language="en" client={api} />,
  );
  await screen.findByText("Synthetic clinic");
  expect(screen.queryByText(/Calendly/)).not.toBeInTheDocument();
  expect(screen.getByText("Live clinic desk")).toBeInTheDocument();
  view.rerender(
    <ProfilePanel auth={auth} uid="synthetic" language="ar" client={api} />,
  );
  expect(screen.queryByText(/Calendly/)).not.toBeInTheDocument();
  expect(screen.getByText("مكتب العيادة المباشر")).toBeInTheDocument();
});
