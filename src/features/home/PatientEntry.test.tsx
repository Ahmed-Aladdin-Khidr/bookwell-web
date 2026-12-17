import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PatientEntry } from "./PatientEntry";
vi.mock("../auth/AuthEntry", () => ({
  default: ({
    purpose,
    initialAiMessage,
    initialLanguage,
    initialPatientContact,
    onBack,
  }: {
    purpose: string;
    initialAiMessage: string;
    initialLanguage: string;
    onBack: () => void;
    initialPatientContact?: { name: string; phone: string };
  }) => (
    <div
      data-testid="auth-destination"
      data-purpose={purpose}
      data-language={initialLanguage}
      data-contact-name={initialPatientContact?.name}
      data-contact-phone={initialPatientContact?.phone}
    >
      {initialAiMessage}
      <button type="button" onClick={onBack}>
        Back to booking
      </button>
    </div>
  ),
}));
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  history.replaceState(null, "", "/app/");
});
for (const ar of [false, true]) {
  it(`shows patient AI before sign-in with separate clinic entry, ${ar ? "ar" : "en"}`, async () => {
    history.replaceState(null, "", ar ? "/ar/app/" : "/app/");
    const fetcher = vi.spyOn(globalThis, "fetch");
    render(<PatientEntry />);
    expect(
      screen.getByRole("button", {
        name: ar ? /اسأل مساعد Bookwell/ : /Ask Bookwell AI/,
      }),
    ).toBeInTheDocument();
    expect(document.documentElement.dir).toBe(ar ? "rtl" : "ltr");
    expect(screen.queryByLabelText(/password/i)).not.toBeInTheDocument();
    fireEvent.change(
      screen.getByLabelText(
        ar ? "ما الموعد الذي تبحث عنه؟" : "What are you looking for?",
      ),
      {
        target: { value: "Find a clinic tomorrow" },
      },
    );
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", {
        name: ar ? /اسأل مساعد Bookwell/ : /Ask Bookwell AI/,
      }),
    );
    expect(screen.queryByTestId("auth-destination")).not.toBeInTheDocument();
    fireEvent.change(
      screen.getByLabelText(ar ? "الاسم · مطلوب" : "Name · required"),
      { target: { value: "Synthetic patient" } },
    );
    fireEvent.change(
      screen.getByLabelText(ar ? "الهاتف · مطلوب" : "Phone · required"),
      { target: { value: ar ? "+١٢٠٢٥٥٥٠١٠٠" : "+1 (202) 555-0100" } },
    );
    fireEvent.click(
      screen.getByRole("button", {
        name: ar ? /اسأل مساعد Bookwell/ : /Ask Bookwell AI/,
      }),
    );
    const target = await screen.findByTestId("auth-destination");
    expect(target).toHaveAttribute("data-purpose", "patient_ai");
    expect(target).toHaveTextContent("Find a clinic tomorrow");
    expect(target).toHaveAttribute("data-contact-phone", "+12025550100");
    expect(target).toHaveAttribute("data-contact-name", "Synthetic patient");
    expect(target).not.toHaveTextContent("+12025550100");
    expect(target).toHaveAttribute("data-language", ar ? "ar" : "en");
    fetcher.mockRestore();
  });
}
it("clinic management and appointments are explicit separate actions", async () => {
  render(<PatientEntry />);
  fireEvent.change(screen.getByLabelText("What are you looking for?"), {
    target: { value: "Local patient draft" },
  });
  fireEvent.click(
    screen.getByRole("button", { name: "Sign in to manage your clinic" }),
  );
  expect(await screen.findByTestId("auth-destination")).toHaveAttribute(
    "data-purpose",
    "clinic_management",
  );
  expect(screen.getByTestId("auth-destination")).not.toHaveTextContent(
    "Local patient draft",
  );
  fireEvent.click(screen.getByRole("button", { name: "Back to booking" }));
  expect(screen.getByLabelText("What are you looking for?")).toHaveValue(
    "Local patient draft",
  );
  fireEvent.click(screen.getByRole("button", { name: "My appointments" }));
  expect(await screen.findByTestId("auth-destination")).toHaveAttribute(
    "data-purpose",
    "appointments",
  );
});
