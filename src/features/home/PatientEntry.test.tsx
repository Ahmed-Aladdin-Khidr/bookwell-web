import { afterEach, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { PatientEntry } from "./PatientEntry";
vi.mock("../auth/AuthEntry", () => ({
  default: ({
    purpose,
    initialAiMessage,
    initialLanguage,
  }: {
    purpose: string;
    initialAiMessage: string;
    initialLanguage: string;
  }) => (
    <div
      data-testid="auth-destination"
      data-purpose={purpose}
      data-language={initialLanguage}
    >
      {initialAiMessage}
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
    fireEvent.change(screen.getByRole("textbox"), {
      target: { value: "Find a clinic tomorrow" },
    });
    expect(fetcher).not.toHaveBeenCalled();
    fireEvent.click(
      screen.getByRole("button", {
        name: ar ? /اسأل مساعد Bookwell/ : /Ask Bookwell AI/,
      }),
    );
    const target = await screen.findByTestId("auth-destination");
    expect(target).toHaveAttribute("data-purpose", "patient_ai");
    expect(target).toHaveTextContent("Find a clinic tomorrow");
    expect(target).toHaveAttribute("data-language", ar ? "ar" : "en");
    fetcher.mockRestore();
  });
}
it("clinic management and appointments are explicit separate actions", async () => {
  render(<PatientEntry />);
  fireEvent.change(screen.getByRole("textbox"), {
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
  expect(screen.getByRole("textbox")).toHaveValue("Local patient draft");
  fireEvent.click(screen.getByRole("button", { name: "My appointments" }));
  expect(await screen.findByTestId("auth-destination")).toHaveAttribute(
    "data-purpose",
    "appointments",
  );
});
