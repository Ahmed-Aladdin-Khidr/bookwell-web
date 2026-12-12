import { it, expect, vi } from "vitest";
import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { DirectoryPage } from "./DirectoryPage";
import type { PublicDirectoryGateway } from "../data/gateway";
const clinic = {
  clinicId: 1,
  slug: "clinic-11111111-1111-4111-8111-111111111111",
  name: "Synthetic clinic",
  nameAr: "عيادة تجريبية",
  specialty: "General medicine",
  specialtyAr: "طب عام",
  location: "Synthetic city",
  locationAr: "مدينة تجريبية",
};
const profile = {
  clinicId: 1,
  slug: clinic.slug,
  timezone: "UTC",
  profile: {
    ...Object.fromEntries(
      Object.entries(clinic).filter(
        ([key]) => !["clinicId", "slug"].includes(key),
      ),
    ),
    name: clinic.name,
    nameAr: clinic.nameAr,
    specialty: clinic.specialty,
    specialtyAr: clinic.specialtyAr,
    location: clinic.location,
    locationAr: clinic.locationAr,
    description: "Owner-approved details",
    descriptionAr: "تفاصيل عامة",
    publicPhone: "+20 123 456",
    publicEmail: "frontdesk@example.invalid",
  },
};
function gateway(): PublicDirectoryGateway {
  return {
    list: vi.fn(async () => ({ clinics: [clinic], nextAfter: null })),
    profile: vi.fn(async () => profile),
  };
}
it("browses public clinics without sign-in or invented booking/verification claims", async () => {
  const client = gateway();
  render(<DirectoryPage language="en" client={client} />);
  await screen.findByRole("heading", { name: clinic.name });
  expect(client.list).toHaveBeenCalledWith(
    { specialty: "", location: "" },
    undefined,
    expect.any(AbortSignal),
  );
  expect(
    screen.getByRole("link", { name: "Synthetic clinic" }),
  ).toHaveAttribute("href", `/app/clinics/${clinic.slug}/`);
  expect(
    screen.queryByText(/verified clinic|book now/i),
  ).not.toBeInTheDocument();
  expect(screen.getAllByAltText("")[0].getAttribute("src")).toMatch(
    /\/brand\/bookwell\.svg$/,
  );
});
it("applies bounded filters and clears them explicitly", async () => {
  const client = gateway();
  render(<DirectoryPage language="en" client={client} />);
  await screen.findByText(clinic.name);
  const actor = userEvent.setup();
  await actor.click(
    screen.getByText("Filter clinics", { selector: "summary" }),
  );
  await actor.type(screen.getByLabelText("Specialty"), "طب عام");
  await actor.type(screen.getByLabelText("City or area"), "Synthetic city");
  await actor.click(screen.getByRole("button", { name: "Find clinics" }));
  expect(client.list).toHaveBeenLastCalledWith(
    { specialty: "طب عام", location: "Synthetic city" },
    undefined,
    expect.any(AbortSignal),
  );
  await actor.click(screen.getByRole("button", { name: "Clear filters" }));
  expect(screen.getByLabelText("Specialty")).toHaveValue("");
  expect(client.list).toHaveBeenLastCalledWith(
    { specialty: "", location: "" },
    undefined,
    expect.any(AbortSignal),
  );
});
it("uses server pagination, avoids duplicate cards and retries failed page requests", async () => {
  const client = gateway();
  vi.mocked(client.list)
    .mockResolvedValueOnce({ clinics: [clinic], nextAfter: 1 })
    .mockRejectedValueOnce(Error("private provider detail"))
    .mockResolvedValueOnce({
      clinics: [
        clinic,
        {
          ...clinic,
          clinicId: 2,
          name: "Second clinic",
          slug: clinic.slug.replace("11111111", "22222222"),
        },
      ],
      nextAfter: null,
    });
  render(<DirectoryPage language="en" client={client} />);
  await screen.findByText(clinic.name);
  const actor = userEvent.setup();
  await actor.click(screen.getByRole("button", { name: "Show more clinics" }));
  await screen.findByRole("alert");
  expect(screen.queryByText("private provider detail")).not.toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText("Second clinic");
  expect(screen.getAllByRole("heading", { name: clinic.name })).toHaveLength(1);
  expect(vi.mocked(client.list).mock.calls[2][1]).toBe(1);
});
it("shows honest empty and filtered-empty states without injecting demo clinics", async () => {
  const client = gateway();
  vi.mocked(client.list).mockResolvedValue({ clinics: [], nextAfter: null });
  render(<DirectoryPage language="en" client={client} />);
  await screen.findByText("No clinics have published a profile yet.");
  const actor = userEvent.setup();
  await actor.click(
    screen.getByText("Filter clinics", { selector: "summary" }),
  );
  await actor.type(screen.getByLabelText("Specialty"), "Skin care");
  await actor.click(screen.getByRole("button", { name: "Find clinics" }));
  await screen.findByText("No clinics match these filters.");
  expect(screen.queryByText(clinic.name)).not.toBeInTheDocument();
  await actor.click(screen.getByRole("button", { name: "Show all clinics" }));
  await screen.findByText("No clinics have published a profile yet.");
});
it("aborts requests on unmount and retries an initial error without displaying provider details", async () => {
  const client = gateway();
  vi.mocked(client.list)
    .mockRejectedValueOnce(Error("private"))
    .mockResolvedValueOnce({ clinics: [clinic], nextAfter: null });
  const view = render(<DirectoryPage language="en" client={client} />);
  await screen.findByRole("alert");
  await userEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText(clinic.name);
  const signal = vi.mocked(client.list).mock.calls[1][2];
  view.unmount();
  expect(signal.aborted).toBe(true);
});
it("renders Arabic clinic data and RTL with translated controls", async () => {
  render(<DirectoryPage language="ar" client={gateway()} />);
  await screen.findByText(clinic.nameAr);
  expect(document.documentElement.dir).toBe("rtl");
  await userEvent.click(
    screen.getByText("تصفية العيادات", { selector: "summary" }),
  );
  expect(screen.getByLabelText("التخصص")).toBeVisible();
  expect(screen.getByRole("heading", { name: "ابحث عن عيادتك" })).toBeVisible();
});
it("loads only the requested public profile and creates safe intentional contact links", async () => {
  const client = gateway();
  render(<DirectoryPage language="en" slug={clinic.slug} client={client} />);
  await screen.findByRole("heading", { name: clinic.name });
  expect(client.list).not.toHaveBeenCalled();
  expect(client.profile).toHaveBeenCalledWith(
    clinic.slug,
    expect.any(AbortSignal),
  );
  expect(
    screen.getByRole("link", { name: "frontdesk@example.invalid" }),
  ).toHaveAttribute("href", "mailto:frontdesk@example.invalid");
  expect(screen.getByRole("link", { name: "+20 123 456" })).toHaveAttribute(
    "href",
    "tel:+20123456",
  );
  expect(screen.getByText("Owner-approved details")).toBeVisible();
  expect(document.title).toContain(clinic.name);
});
it("rejects invalid slugs locally and treats a withdrawn clinic as not listed", async () => {
  const client = gateway();
  const view = render(
    <DirectoryPage language="en" slug="../private" client={client} />,
  );
  await screen.findByText("This clinic is not currently listed.");
  expect(client.profile).not.toHaveBeenCalled();
  view.unmount();
  vi.mocked(client.profile).mockRejectedValue({ response: { status: 404 } });
  render(<DirectoryPage language="en" slug={clinic.slug} client={client} />);
  await screen.findByText("This clinic is not currently listed.");
  expect(screen.queryByText(clinic.name)).not.toBeInTheDocument();
});
it("hides empty public contacts and falls back to primary text when a translation is absent", async () => {
  const client = gateway();
  vi.mocked(client.profile).mockResolvedValue({
    ...profile,
    profile: {
      ...profile.profile,
      nameAr: "",
      publicEmail: "",
      publicPhone: "",
    },
  });
  render(<DirectoryPage language="ar" slug={clinic.slug} client={client} />);
  await screen.findByRole("heading", { name: clinic.name });
  expect(
    screen.queryByRole("region", { name: "التواصل مع العيادة" }),
  ).not.toBeInTheDocument();
  expect(
    screen.queryByRole("link", { name: "frontdesk@example.invalid" }),
  ).not.toBeInTheDocument();
});
