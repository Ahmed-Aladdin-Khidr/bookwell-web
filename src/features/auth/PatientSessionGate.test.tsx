import { afterEach, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import { PatientSessionGate } from "./PatientSessionGate";
import type { AuthGateway } from "../../core/auth/gateway";
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});
const auth = {
  accessToken: async () => "synthetic-token",
} as unknown as AuthGateway;
it("waits for the own account session before mounting private patient controls", async () => {
  let complete!: (value: Response) => void;
  vi.stubGlobal(
    "fetch",
    vi.fn(
      () =>
        new Promise<Response>((resolve) => {
          complete = resolve;
        }),
    ),
  );
  render(
    <PatientSessionGate auth={auth} uid="synthetic" language="en">
      <p>Private patient controls</p>
    </PatientSessionGate>,
  );
  expect(
    screen.queryByText("Private patient controls"),
  ).not.toBeInTheDocument();
  await vi.waitFor(() => expect(complete).toBeDefined());
  complete(
    new Response(
      JSON.stringify({
        user: {
          id: 1,
          name: "Synthetic",
          email: "qa@example.invalid",
          phone: "",
          language: "en",
        },
        clinics: [],
      }),
    ),
  );
  expect(
    await screen.findByText("Private patient controls"),
  ).toBeInTheDocument();
});
it("failed session keeps private children unmounted and offers localized recovery", async () => {
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => new Response("{}", { status: 503 })),
  );
  render(
    <PatientSessionGate auth={auth} uid="synthetic" language="ar">
      <p>Private patient controls</p>
    </PatientSessionGate>,
  );
  expect(
    await screen.findByRole("button", { name: "حاول مجددًا" }),
  ).toBeInTheDocument();
  expect(
    screen.queryByText("Private patient controls"),
  ).not.toBeInTheDocument();
});
