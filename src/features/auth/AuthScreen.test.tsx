import { describe, it, expect, vi } from "vitest";
import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { AuthScreen } from "./AuthScreen";
import type { AuthGateway, Identity } from "../../core/auth/gateway";
const gateway = (identity: Identity | null = null): AuthGateway => ({
  subscribe: (listener) => {
    listener(identity);
    return () => {};
  },
  google: vi.fn(async () => {}),
  signIn: vi.fn(async () => {}),
  signUp: vi.fn(async () => {}),
  recover: vi.fn(async () => {}),
  verify: vi.fn(async () => {}),
  refresh: vi.fn(async () => identity),
  accessToken: vi.fn(async () => {
    throw new Error("test_no_network");
  }),
  signOut: vi.fn(async () => {}),
});
describe("account journeys", () => {
  it("keeps clinic navigation selected and clears settings when returning home", async () => {
    render(
      <AuthScreen
        gateway={gateway({
          uid: "navigation-test",
          email: "navigation@example.invalid",
          verified: true,
        })}
      />,
    );
    const user = userEvent.setup();
    const home = await screen.findByRole("button", { name: "My clinics" });
    expect(home).toHaveAttribute("aria-pressed", "true");
    await user.click(screen.getByRole("button", { name: "Account settings" }));
    expect(home).toHaveAttribute("aria-pressed", "false");
    await user.click(home);
    expect(home).toHaveAttribute("aria-pressed", "true");
    expect(
      screen.getByRole("button", { name: "Account settings" }),
    ).toHaveAttribute("aria-expanded", "false");
  });
  it("passes credentials to the auth adapter and prevents duplicate submission", async () => {
    const auth = gateway();
    let finish!: () => void;
    auth.signIn = vi.fn(
      () => new Promise<void>((resolve) => (finish = resolve)),
    );
    render(<AuthScreen gateway={auth} />);
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText("Email address"),
      "person@example.invalid",
    );
    await user.type(screen.getByLabelText("Password"), "private-password");
    await user.click(screen.getByRole("button", { name: "Sign in" }));
    expect(auth.signIn).toHaveBeenCalledWith(
      "person@example.invalid",
      "private-password",
    );
    expect(screen.getByRole("button", { name: "Please wait…" })).toBeDisabled();
    finish();
    await waitFor(() =>
      expect(screen.getByRole("button", { name: "Sign in" })).toBeEnabled(),
    );
  });
  it("recovery uses a neutral message and clears password input when changing flows", async () => {
    const auth = gateway();
    render(<AuthScreen gateway={auth} />);
    const user = userEvent.setup();
    await user.type(screen.getByLabelText("Password"), "private-password");
    await user.click(screen.getByRole("button", { name: "Forgot password?" }));
    expect(screen.queryByLabelText("Password")).not.toBeInTheDocument();
    await user.type(
      screen.getByLabelText("Email address"),
      "person@example.invalid",
    );
    await user.click(screen.getByRole("button", { name: "Send reset link" }));
    expect(auth.recover).toHaveBeenCalledWith("person@example.invalid");
    expect(await screen.findByRole("status")).toHaveTextContent(
      "If an account exists",
    );
  });
  it("offers email signup with correct password bounds and accessible hint", async () => {
    render(<AuthScreen gateway={gateway()} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Create account" }),
    );
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "minlength",
      "12",
    );
    expect(screen.getByLabelText("Password")).toHaveAttribute(
      "maxlength",
      "4096",
    );
    expect(screen.getByLabelText("Password")).toHaveAccessibleDescription(
      /12 characters/,
    );
  });
  it("switches Arabic direction and labels without discarding entered email", async () => {
    render(<AuthScreen gateway={gateway()} />);
    const user = userEvent.setup();
    await user.type(
      screen.getByLabelText("Email address"),
      "person@example.invalid",
    );
    await user.click(screen.getByRole("button", { name: "العربية" }));
    expect(document.documentElement).toHaveAttribute("dir", "rtl");
    expect(screen.getByLabelText("البريد الإلكتروني")).toHaveValue(
      "person@example.invalid",
    );
  });
  it("requires verification and refreshes identity before showing the signed-in state", async () => {
    const auth = gateway({
      uid: "synthetic",
      email: "person@example.invalid",
      verified: false,
    });
    auth.refresh = vi.fn(async () => ({
      uid: "synthetic",
      email: "person@example.invalid",
      verified: true,
    }));
    render(<AuthScreen gateway={auth} />);
    expect(
      screen.getByRole("heading", { name: "Check your email" }),
    ).toBeVisible();
    await userEvent.click(
      screen.getByRole("button", { name: "I’ve verified my email" }),
    );
    expect(
      await screen.findByRole("heading", { name: "Your workspace" }),
    ).toBeVisible();
  });
  it("maps credential failure to safe feedback instead of exposing provider details", async () => {
    const auth = gateway();
    auth.google = vi.fn(async () => {
      throw {
        code: "auth/invalid-credential",
        message: "sensitive provider details",
      };
    });
    render(<AuthScreen gateway={auth} />);
    await userEvent.click(
      screen.getByRole("button", { name: "Continue with Google" }),
    );
    expect(await screen.findByRole("alert")).toHaveTextContent(
      "Check your email and password",
    );
    expect(
      screen.queryByText("sensitive provider details"),
    ).not.toBeInTheDocument();
  });
  it("does not offer nonfunctional account actions when configuration is missing", () => {
    render(<AuthScreen gateway={null} />);
    expect(screen.getByRole("status")).toHaveTextContent("not configured");
    expect(
      screen.queryByRole("button", { name: "Continue with Google" }),
    ).not.toBeInTheDocument();
  });
});
it("verified accounts get a full workspace and open account settings without losing clinic context or entered values", async () => {
  const identity: Identity = {
    uid: "synthetic",
    email: "person@example.invalid",
    verified: true,
  };
  let emit: ((identity: Identity | null) => void) | undefined;
  const auth = gateway(identity);
  auth.subscribe = (listener) => {
    emit = listener;
    listener(identity);
    return () => {};
  };
  auth.accessToken = vi.fn(async () => "synthetic-only-token");
  auth.signOut = vi.fn(async () => emit?.(null));
  const fetch = vi.spyOn(globalThis, "fetch").mockResolvedValue(
    Response.json({
      user: {
        id: 1,
        name: "Synthetic person",
        email: identity.email,
        phone: "",
        language: "en",
      },
      clinics: [],
    }),
  );
  try {
    render(<AuthScreen gateway={auth} />);
    const actor = userEvent.setup();
    expect(
      await screen.findByRole("heading", { name: "Your workspace", level: 1 }),
    ).toBeVisible();
    expect(document.querySelector(".welcome")).toBeNull();
    expect(screen.queryByText(/being connected/)).not.toBeInTheDocument();
    expect(document.querySelector("main")).toHaveClass("workspace-main");
    await screen.findByText("Your profile", { selector: "summary" });
    expect(screen.getByLabelText("Full name")).not.toBeVisible();
    await actor.click(screen.getByRole("button", { name: "Account settings" }));
    await waitFor(() =>
      expect(screen.getByLabelText("Full name")).toBeVisible(),
    );
    await actor.type(screen.getByLabelText("Full name"), " edited");
    await actor.click(screen.getByRole("button", { name: "العربية" }));
    expect(
      screen.getByRole("heading", { name: "مساحة عملك", level: 1 }),
    ).toBeVisible();
    expect(screen.getByLabelText("الاسم الكامل")).toHaveValue(
      "Synthetic person edited",
    );
    await actor.click(screen.getByRole("button", { name: "تسجيل الخروج" }));
    await waitFor(() =>
      expect(screen.queryByLabelText("الاسم الكامل")).not.toBeInTheDocument(),
    );
    expect(document.querySelector(".welcome")).not.toBeNull();
  } finally {
    fetch.mockRestore();
  }
});
