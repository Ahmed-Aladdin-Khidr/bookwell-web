import { afterEach, describe, expect, it, vi } from "vitest";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import {
  AiProviderDisclosureFromJSON,
  type PublicClinic,
  type PublicSlot,
} from "@aladdin/bookwell-contract/client";
import { AiPanel } from "./AiPanel";
import { AiUsageLimitedError, type AiClient, type AiView } from "./client";
import type { AuthGateway } from "../../core/auth/gateway";
afterEach(cleanup);
const disclosure = AiProviderDisclosureFromJSON({
  id: "synthetic_policy_01",
  providerName: "Groq",
  modelName: "Synthetic fixture",
  mode: "hosted_api",
  dataSummary: "Public intent only",
  retentionSummary: "Synthetic",
  trainingSummary: "Synthetic",
  processingSummary: "Synthetic",
  policyUrls: ["https://console.groq.com/docs/your-data"],
  checkedAt: "2026-12-16",
});
const clinic = {
  clinicId: 1,
  slug: "clinic-aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  timezone: "UTC",
  profile: { name: "Synthetic public clinic", nameAr: "عيادة تجريبية" },
} as PublicClinic;
const slot = {
  id: "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa",
  publicName: "Synthetic clinician",
  publicNameAr: "ممارس تجريبي",
  startsAt: 1800000000000,
  endsAt: 1800001800000,
  kind: "clinic",
} as PublicSlot;
const auth = {} as AuthGateway;
function client(view: AiView): AiClient {
  return {
    configuration: vi.fn(async () => ({
      disclosure,
      disclosureDigest: "a".repeat(64),
    })),
    submit: vi.fn(async () => view),
    chooseClinic: vi.fn(async () => view),
    verifyLink: vi.fn(
      async () => "https://bookwell.aladdinpop.com/ar/go/" + clinic.slug + "/",
    ),
  };
}
async function open(ar = false) {
  fireEvent.click(screen.getByRole("checkbox"));
  fireEvent.click(
    screen.getByRole("button", {
      name: ar ? "عرض المزود والخصوصية" : "See provider and privacy",
    }),
  );
  await screen.findByText("Groq");
}
describe("reviewed AI proposals", () => {
  it("Arabic UI keeps localized CTA with English reply, prefilled slot is editable and never automatically books", async () => {
    const c = client({
        component: "slots",
        clinic,
        slots: [slot],
        selected: slot.id,
      }),
      review = vi.fn();
    render(
      <AiPanel
        auth={auth}
        uid="fixture"
        language="ar"
        client={c}
        onReviewBooking={review}
      />,
    );
    await open(true);
    fireEvent.change(screen.getByLabelText("لغة الرد"), {
      target: { value: "en" },
    });
    fireEvent.change(screen.getByLabelText("ماذا تحتاج؟"), {
      target: { value: "Please book an appointment" },
    });
    fireEvent.click(screen.getByRole("button", { name: "إرسال" }));
    await screen.findByRole("button", { name: "قبول الاقتراح" });
    expect(review).not.toHaveBeenCalled();
    expect(c.submit).toHaveBeenCalledWith(
      "Please book an appointment",
      "en",
      expect.anything(),
      expect.any(AbortSignal),
    );
    fireEvent.click(screen.getByRole("button", { name: "قبول الاقتراح" }));
    expect(review).toHaveBeenCalledWith(clinic.slug, slot.id);
    expect(c.submit).toHaveBeenCalledTimes(1);
  });
  it("Reject drops a suggestion without applying or issuing a second request", async () => {
    const c = client({
        component: "slots",
        clinic,
        slots: [slot],
        selected: slot.id,
      }),
      review = vi.fn();
    render(
      <AiPanel
        auth={auth}
        uid="fixture"
        language="en"
        client={c}
        onReviewBooking={review}
      />,
    );
    await open();
    fireEvent.change(screen.getByLabelText("What do you need?"), {
      target: { value: "Please book" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await screen.findByRole("button", { name: "Reject suggestion" });
    fireEvent.click(screen.getByRole("button", { name: "Reject suggestion" }));
    expect(review).not.toHaveBeenCalled();
    expect(c.submit).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole("button", { name: "Accept suggestion" }),
    ).not.toBeInTheDocument();
  });
  it("identity replacement discards the old pending result", async () => {
    let resolve!: (view: AiView) => void;
    const c = client({ component: "language_choice" });
    c.submit = vi.fn(() => new Promise<AiView>((r) => (resolve = r)));
    const props = { auth, uid: "first", language: "en" as const, client: c };
    const page = render(<AiPanel {...props} />);
    await open();
    fireEvent.change(screen.getByLabelText("What do you need?"), {
      target: { value: "Please book" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Send" }));
    await waitFor(() => expect(c.submit).toHaveBeenCalledOnce());
    page.rerender(<AiPanel {...props} uid="second" />);
    resolve({
      component: "knowledge_answer",
      title: "OLD RESULT",
      text: "Stale",
      citation: { sourceUrl: "https://console.groq.com/docs/your-data" },
    });
    await waitFor(() =>
      expect(screen.getByRole("checkbox")).toBeInTheDocument(),
    );
    expect(screen.queryByText("OLD RESULT")).not.toBeInTheDocument();
  });
});

it("shows an Arabic usage-limit message without retrying or applying a proposal", async () => {
  const c = client({ component: "language_choice" });
  c.submit = vi.fn(async () => {
    throw new AiUsageLimitedError();
  });
  const review = vi.fn();
  render(
    <AiPanel
      auth={auth}
      uid="fixture"
      language="ar"
      client={c}
      onReviewBooking={review}
    />,
  );
  await open(true);
  fireEvent.change(screen.getByRole("textbox"), {
    target: { value: "Please book" },
  });
  fireEvent.click(screen.getByRole("button", { name: "إرسال" }));
  expect(await screen.findByRole("alert")).toHaveTextContent(
    "تم بلوغ حد استخدام الذكاء الاصطناعي",
  );
  expect(c.submit).toHaveBeenCalledTimes(1);
  expect(review).not.toHaveBeenCalled();
});

it("keeps the patient draft local through disclosure and separates answer direction from Arabic controls", async () => {
  const c = client({
    component: "knowledge_answer",
    title: "Installing on iPhone",
    text: "Use the installable web app.",
    citation: {
      sourceUrl:
        "https://github.com/Ahmed-Aladdin-Khidr/bookwell-app/blob/1cc69c56932984b9f17ec39a54aba347a52fdc79/README.md",
    },
  });
  render(
    <AiPanel
      auth={auth}
      uid="synthetic"
      language="ar"
      client={c}
      initialMessage="How do I install on iPhone?"
    />,
  );
  expect(c.submit).not.toHaveBeenCalled();
  await open(true);
  expect(screen.getByRole("textbox")).toHaveValue(
    "How do I install on iPhone?",
  );
  expect(c.submit).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole("button", { name: "إرسال" }));
  await screen.findByText("Use the installable web app.");
  expect(screen.getByText("Use the installable web app.")).toHaveAttribute(
    "dir",
    "auto",
  );
  expect(screen.getByRole("link", { name: "اقرأ المصدر" })).toBeInTheDocument();
});
