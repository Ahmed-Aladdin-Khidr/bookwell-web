import { defaultAppLanguage } from "../../core/i18n/default-language";
import type { PatientContact } from "../patient-contact/contact";
import { PatientContactPrompt } from "../patient-contact/ContactFields";
import { PatientSessionGate } from "./PatientSessionGate";
const AiPanel = lazy(() =>
  import("../ai/AiPanel").then((m) => ({ default: m.AiPanel })),
);
import { stopPushBeforeLogout } from "../push/data/logout";
import { InstallGuide } from "../install/InstallGuide";
import { WorkspaceGuide } from "../guide/WorkspaceGuide";
import {
  NotificationProvider,
  NotificationNavButton,
} from "../notifications/presentation/NotificationProvider";
import { startUsageAction } from "../../core/analytics/actions";
import { lazy, Suspense } from "react";
const NotificationPanel = lazy(() =>
  import("../notifications/presentation/NotificationPanel").then((module) => ({
    default: module.NotificationPanel,
  })),
);
const PlatformPanel = lazy(
  () => import("../platform/presentation/PlatformPanel"),
);
import { BookingPanel } from "../appointments/presentation/BookingPanel";
import { AppointmentsPanel } from "../appointments/presentation/AppointmentsPanel";
import type { BookingIntent } from "../appointments/intent";
import { appointmentCopy } from "../appointments/presentation/messages";
import { useUsageScreen } from "../../core/analytics/use-screen";
import { UsagePreferences } from "../../core/analytics/UsagePreferences";
import { appPath } from "../directory/routes";
import { InvitationPanel } from "../invitations/InvitationPanel";
import type { InvitationIntent } from "../invitations/intent";
import { ProfilePanel } from "../profile/ProfilePanel";
import { useEffect, useRef, useState } from "react";
import type { AuthGateway, Identity } from "../../core/auth/gateway";
import { messages, type Language } from "../../core/i18n/messages";
export function AuthScreen({
  purpose = "clinic_management",
  initialAiMessage = "",
  initialPatientContact,
  onPrivateDraftDiscard,
  initialLanguage,
  gateway,
  invitation: initialInvitation = null,
  booking: initialBooking = null,
  platformRequested = false,
  notificationRequested = false,
  onBack,
}: {
  purpose?: "patient_ai" | "clinic_management" | "appointments";
  initialAiMessage?: string;
  initialPatientContact?: PatientContact;
  onPrivateDraftDiscard?: () => void;
  initialLanguage?: Language;
  gateway: AuthGateway | null;
  invitation?: InvitationIntent;
  booking?: BookingIntent;
  platformRequested?: boolean;
  notificationRequested?: boolean;
  onBack?: () => void;
}) {
  const [invitation, setInvitation] = useState(initialInvitation);
  const [booking, setBooking] = useState(initialBooking);
  const [section, setSection] = useState<
    "workspace" | "appointments" | "notifications" | "ai"
  >(
    notificationRequested
      ? "notifications"
      : purpose === "patient_ai"
        ? "ai"
        : purpose === "appointments"
          ? "appointments"
          : "workspace",
  );
  const [profileVersion, setProfileVersion] = useState(0);
  const [aiDraft, setAiDraft] = useState(initialAiMessage);
  const aiDraftOwner = useRef<string | null>(null);
  const [contactDraft, setContactDraft] = useState(initialPatientContact);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [language, setLanguage] = useState<Language>(
    () => initialLanguage ?? defaultAppLanguage(),
  );
  const [mode, setMode] = useState<"signin" | "signup" | "recovery">("signin");
  const [identity, setIdentity] = useState<Identity | null>(null),
    [loading, setLoading] = useState(!!gateway),
    [busy, setBusy] = useState(false);
  const [error, setError] = useState(""),
    [notice, setNotice] = useState("");
  const usageScreen = identity
    ? identity.verified
      ? booking && "slotId" in booking
        ? "booking"
        : platformRequested
          ? "platform_admin"
          : section === "appointments"
            ? "appointment"
            : section === "notifications"
              ? "notifications"
              : "profile"
      : "verification"
    : mode === "signin"
      ? "signin"
      : mode === "signup"
        ? "signup"
        : "recovery";
  useUsageScreen(
    usageScreen,
    !loading &&
      !(identity?.verified && platformRequested) &&
      usageScreen !== "notifications",
  );
  const heading = useRef<HTMLHeadingElement>(null);
  const busyLock = useRef(false);
  const t = messages[language];
  const workspace = identity?.verified === true && !loading;
  const permittedContact =
    !aiDraftOwner.current || aiDraftOwner.current === identity?.uid
      ? contactDraft
      : undefined;
  useEffect(() => {
    setSettingsOpen(false);
    setSection(
      purpose === "patient_ai"
        ? "ai"
        : purpose === "appointments"
          ? "appointments"
          : "workspace",
    );
    if (aiDraftOwner.current && aiDraftOwner.current !== identity?.uid) {
      setAiDraft("");
      setContactDraft(undefined);
      onPrivateDraftDiscard?.();
    }
    if (identity?.verified) aiDraftOwner.current = identity.uid;
  }, [identity?.uid, purpose, identity?.verified, onPrivateDraftDiscard]);
  useEffect(
    () =>
      gateway?.subscribe((user) => {
        setIdentity(user);
        setLoading(false);
      }),
    [gateway],
  );
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    document.title = workspace
      ? `${platformRequested ? (language === "ar" ? "إدارة المنصة" : "Platform administration") : t.workspace} · Bookwell`
      : `Bookwell · ${identity ? t.verifyTitle : t[mode]}`;
  }, [language, mode, t, workspace, identity, platformRequested]);
  useEffect(() => {
    heading.current?.focus();
  }, [mode]);
  const changeMode = (next: typeof mode) => {
    setMode(next);
    setError("");
    setNotice("");
  };
  const run = async (action: () => Promise<void>, success?: string) => {
    if (busyLock.current) return;
    busyLock.current = true;
    setBusy(true);
    setError("");
    setNotice("");
    try {
      await action();
      if (success) setNotice(success);
    } catch (e) {
      const code = (e as { code?: string })?.code || "";
      setError(
        code === "auth/network-request-failed"
          ? t.network
          : code === "auth/too-many-requests"
            ? t.limited
            : /popup|cancelled/.test(code)
              ? t.popup
              : /weak-password|password-does-not-meet/.test(code)
                ? t.weak
                : /invalid-credential|wrong-password|user-not-found/.test(code)
                  ? t.credentials
                  : t.generic,
      );
    } finally {
      busyLock.current = false;
      setBusy(false);
    }
  };
  return (
    <NotificationProvider
      auth={gateway}
      uid={workspace && identity ? identity.uid : null}
    >
      <div className={workspace ? "app-shell signed-shell" : "app-shell"}>
        <a className="skip-link" href="#main">
          {workspace
            ? language === "en"
              ? "Skip to workspace"
              : "انتقل إلى مساحة العمل"
            : language === "en"
              ? "Skip to sign in"
              : "انتقل إلى تسجيل الدخول"}
        </a>
        <header>
          <a
            className="brand"
            href={
              workspace ? appPath(language) : "https://bookwell.aladdinpop.com/"
            }
            aria-label="Bookwell"
          >
            <img
              src={`${import.meta.env.BASE_URL}brand/bookwell.svg`}
              width="38"
              height="38"
              alt=""
            />
            Bookwell
          </a>
          {onBack && !workspace && (
            <button
              type="button"
              className="header-back"
              onClick={onBack}
              aria-label={
                language === "ar" ? "العودة إلى الحجز" : "Back to booking"
              }
            >
              <span aria-hidden="true">{language === "ar" ? "→" : "←"}</span>{" "}
              {language === "ar" ? "رجوع" : "Back"}
            </button>
          )}
          <button
            className="language"
            onClick={() => {
              startUsageAction(usageScreen, "switch_language")("success");
              setLanguage(language === "en" ? "ar" : "en");
            }}
            lang={language === "en" ? "ar" : "en"}
          >
            {t.language}
          </button>
        </header>
        <main id="main" className={workspace ? "workspace-main" : undefined}>
          {workspace ? (
            <div className="workspace-heading">
              <h1>
                {platformRequested
                  ? language === "ar"
                    ? "إدارة المنصة"
                    : "Platform administration"
                  : purpose === "patient_ai"
                    ? language === "ar"
                      ? "مساعد الحجز"
                      : "Your booking assistant"
                    : t.workspace}
              </h1>
              <nav aria-label={t.workspaceNav}>
                {onBack && !platformRequested && (
                  <button
                    type="button"
                    className="secondary"
                    data-tab="home"
                    onClick={onBack}
                  >
                    {language === "ar" ? "الرئيسية" : "Home"}
                  </button>
                )}
                {platformRequested && (
                  <a href={appPath(language)}>
                    {language === "ar" ? "مساحة العمل" : "Workspace"}
                  </a>
                )}
                {purpose !== "patient_ai" && (
                  <a
                    data-guide="clinics"
                    className="browse-link"
                    href={appPath(language, "clinics/")}
                  >
                    {language === "ar" ? "تصفح العيادات" : "Browse clinics"}
                  </a>
                )}
                {purpose !== "patient_ai" &&
                  !platformRequested &&
                  !booking &&
                  !(invitation && "token" in invitation) && (
                    <button
                      type="button"
                      className="secondary"
                      aria-pressed={section === "workspace" && !settingsOpen}
                      onClick={() => {
                        setSettingsOpen(false);
                        setSection("workspace");
                      }}
                    >
                      {language === "ar" ? "عياداتي" : "My clinics"}
                    </button>
                  )}
                {!platformRequested &&
                  !booking &&
                  !(invitation && "token" in invitation) && (
                    <button
                      type="button"
                      className="secondary"
                      aria-expanded={settingsOpen}
                      data-guide="account"
                      data-tab="account"
                      aria-label={t.account}
                      aria-controls="account-settings"
                      onClick={() => {
                        setSection("workspace");
                        setSettingsOpen((value) => !value);
                      }}
                    >
                      {language === "ar" ? "حسابي" : "Account"}
                    </button>
                  )}
                {!platformRequested &&
                  !booking &&
                  !(invitation && "token" in invitation) && (
                    <>
                      {identity.verified && (
                        <button
                          type="button"
                          className="secondary"
                          data-tab="ai"
                          aria-label={
                            language === "ar" ? "مساعد AI" : "AI assistant"
                          }
                          aria-pressed={section === "ai"}
                          onClick={() => {
                            setSettingsOpen(false);
                            setSection("ai");
                          }}
                        >
                          {language === "ar" ? "المساعد" : "Assistant"}
                        </button>
                      )}
                      <button
                        className="secondary"
                        type="button"
                        data-guide="appointments"
                        data-tab="visits"
                        aria-label={appointmentCopy[language].title}
                        aria-pressed={section === "appointments"}
                        onClick={() => {
                          setSettingsOpen(false);
                          setSection("appointments");
                        }}
                      >
                        {language === "ar" ? "المواعيد" : "Visits"}
                      </button>
                      {identity.verified && (
                        <span data-guide="notifications">
                          <NotificationNavButton
                            language={language}
                            selected={section === "notifications"}
                            onClick={() => {
                              setSettingsOpen(false);
                              setSection("notifications");
                            }}
                          />
                        </span>
                      )}
                    </>
                  )}
                {purpose !== "patient_ai" &&
                  !platformRequested &&
                  !booking &&
                  !(invitation && "token" in invitation) && (
                    <WorkspaceGuide key={identity.uid} language={language} />
                  )}
              </nav>
            </div>
          ) : (
            <section className="welcome">
              <span className="eyebrow">Bookwell</span>
              <h1>
                {purpose === "patient_ai"
                  ? language === "ar"
                    ? "احجز بمساعدة الذكاء الاصطناعي"
                    : "Book with AI"
                  : t.intro}
              </h1>
              <p>
                {purpose === "patient_ai"
                  ? language === "ar"
                    ? "سجّل الدخول بحساب مؤكد لمراجعة اقتراحات الحجز. لن تُرسل مسودتك قبل موافقتك."
                    : "Sign in with a verified account to review booking suggestions. Your draft stays local until you send."
                  : t.lead}
              </p>
              <a className="browse-link" href={appPath(language, "clinics/")}>
                {language === "ar" ? "تصفح العيادات" : "Browse clinics"}{" "}
                <span aria-hidden="true">{language === "ar" ? "←" : "→"}</span>
              </a>
              <div className="calm-mark" aria-hidden="true">
                ✓
              </div>
            </section>
          )}
          <section
            className={workspace ? "workspace-panel" : "auth-panel"}
            aria-busy={busy || loading}
          >
            {booking && (!workspace || "invalid" in booking) && (
              <p role={"invalid" in booking ? "alert" : "status"}>
                {"invalid" in booking
                  ? appointmentCopy[language].invalid
                  : language === "ar"
                    ? "سجّل الدخول لمراجعة الموعد وتأكيده."
                    : "Sign in to review and confirm your appointment."}
              </p>
            )}
            {invitation && (
              <p role={"invalid" in invitation ? "alert" : "status"}>
                {"invalid" in invitation
                  ? language === "ar"
                    ? "رابط الدعوة غير صالح. اطلب رابطًا جديدًا من العيادة."
                    : "This invitation link is invalid. Ask the clinic for a new link."
                  : language === "ar"
                    ? "سجّل الدخول بالبريد المدعو لمراجعة دعوة العيادة."
                    : "Sign in with the invited email to review your clinic invitation."}
              </p>
            )}

            {!gateway ? (
              <>
                <h2 ref={heading} tabIndex={-1}>
                  {t.signin}
                </h2>
                <p role="status">{t.unavailable}</p>
              </>
            ) : loading ? (
              <p role="status">{t.busy}</p>
            ) : identity ? (
              <>
                {!identity.verified && (
                  <>
                    <span className="status-icon" aria-hidden="true">
                      ✓
                    </span>
                    <h2 ref={heading} tabIndex={-1}>
                      {t.verifyTitle}
                    </h2>
                    <p>{t.verifyBody}</p>
                  </>
                )}
                {identity.verified && platformRequested && (
                  <Suspense fallback={<p role="status">Bookwell…</p>}>
                    <PlatformPanel
                      key={identity.uid}
                      auth={gateway}
                      uid={identity.uid}
                      language={language}
                    />
                  </Suspense>
                )}
                {identity.verified &&
                  !platformRequested &&
                  invitation &&
                  "token" in invitation && (
                    <InvitationPanel
                      key={identity.uid}
                      auth={gateway}
                      uid={identity.uid}
                      language={language}
                      token={invitation.token}
                      onJoined={() => {
                        setInvitation(null);
                        setProfileVersion((n) => n + 1);
                      }}
                      onDismiss={() => setInvitation(null)}
                    />
                  )}
                {identity.verified &&
                  !platformRequested &&
                  booking &&
                  "slotId" in booking && (
                    <BookingPanel
                      key={`${identity.uid}:${booking.slotId}`}
                      auth={gateway}
                      uid={identity.uid}
                      language={language}
                      selection={booking}
                      initialContact={permittedContact}
                      onDismiss={() => {
                        setBooking(null);
                        setSection("appointments");
                      }}
                    />
                  )}
                {identity.verified &&
                  !platformRequested &&
                  !(booking && "slotId" in booking) &&
                  !(invitation && "token" in invitation) &&
                  section === "appointments" && (
                    <PatientSessionGate
                      key={identity.uid}
                      auth={gateway}
                      uid={identity.uid}
                      language={language}
                      required={purpose === "appointments"}
                    >
                      <AppointmentsPanel
                        key={identity.uid}
                        auth={gateway}
                        uid={identity.uid}
                        language={language}
                      />
                    </PatientSessionGate>
                  )}
                {identity.verified &&
                  !platformRequested &&
                  !(booking && "slotId" in booking) &&
                  !(invitation && "token" in invitation) &&
                  section === "notifications" && (
                    <Suspense
                      fallback={
                        <p role="status">
                          {language === "ar"
                            ? "جارٍ تحميل تحديثاتك…"
                            : "Loading your updates…"}
                        </p>
                      }
                    >
                      <NotificationPanel
                        auth={gateway}
                        uid={identity.uid}
                        language={language}
                      />
                    </Suspense>
                  )}
                {identity.verified &&
                  !platformRequested &&
                  !booking &&
                  section === "ai" &&
                  (purpose !== "clinic_management" && !permittedContact ? (
                    <PatientContactPrompt
                      language={language}
                      onContinue={(contact) => {
                        aiDraftOwner.current = identity.uid;
                        setContactDraft(contact);
                      }}
                    />
                  ) : (
                    <Suspense fallback={<p role="status">Bookwell AI…</p>}>
                      <AiPanel
                        initialMessage={aiDraft}
                        key={`${identity.uid}:${language}`}
                        auth={gateway}
                        uid={identity.uid}
                        language={language}
                        onReviewBooking={(clinicSlug, slotId) =>
                          setBooking({ clinicSlug, slotId })
                        }
                      />
                    </Suspense>
                  ))}
                {identity.verified &&
                  !platformRequested &&
                  !(booking && "slotId" in booking) &&
                  !(invitation && "token" in invitation) &&
                  section === "workspace" && (
                    <ProfilePanel
                      key={`${identity.uid}:${profileVersion}`}
                      auth={gateway}
                      uid={identity.uid}
                      language={language}
                      settingsOpen={settingsOpen}
                      onSettingsOpenChange={setSettingsOpen}
                    />
                  )}
                {!identity.verified && (
                  <>
                    <button
                      disabled={busy}
                      onClick={() =>
                        run(async () => {
                          const user = await gateway.refresh();
                          setIdentity(user);
                          if (user && !user.verified) setNotice(t.notVerified);
                        })
                      }
                    >
                      {t.verifiedCheck}
                    </button>
                    <button
                      className="secondary"
                      disabled={busy}
                      onClick={() => run(gateway.verify, t.sent)}
                    >
                      {t.resend}
                    </button>
                  </>
                )}
                <button
                  className="text-button"
                  disabled={busy}
                  onClick={() =>
                    run(async () => {
                      await stopPushBeforeLogout(gateway, identity.uid);
                      await gateway.signOut();
                    })
                  }
                >
                  {t.signout}
                </button>
              </>
            ) : (
              <>
                <h2 ref={heading} tabIndex={-1}>
                  {mode === "signin"
                    ? t.formTitle
                    : mode === "signup"
                      ? t.signupTitle
                      : t.recoveryTitle}
                </h2>
                <p className="panel-lead">
                  {mode === "recovery"
                    ? t.recoveryLead
                    : mode === "signup"
                      ? t.signupLead
                      : t.signinLead}
                </p>
                {mode !== "recovery" && (
                  <>
                    <button
                      className="google secondary"
                      disabled={busy}
                      onClick={() => run(gateway.google)}
                    >
                      {t.google}
                    </button>
                    <p className="divider">{t.or}</p>
                  </>
                )}
                <form
                  key={mode}
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = new FormData(e.currentTarget);
                    const email = String(form.get("email") || "").trim();
                    const password = String(form.get("password") || "");
                    void run(
                      () =>
                        mode === "recovery"
                          ? gateway.recover(email)
                          : mode === "signup"
                            ? gateway.signUp(email, password)
                            : gateway.signIn(email, password),
                      mode === "recovery" ? t.recovered : undefined,
                    );
                  }}
                >
                  <label htmlFor="email">{t.email}</label>
                  <input
                    id="email"
                    name="email"
                    type="email"
                    autoComplete="email"
                    inputMode="email"
                    dir="ltr"
                    maxLength={254}
                    required
                    disabled={busy}
                  />
                  {mode !== "recovery" && (
                    <>
                      <label htmlFor="password">{t.password}</label>
                      <input
                        id="password"
                        name="password"
                        type="password"
                        autoComplete={
                          mode === "signup"
                            ? "new-password"
                            : "current-password"
                        }
                        minLength={mode === "signup" ? 12 : undefined}
                        maxLength={4096}
                        required
                        disabled={busy}
                        aria-describedby={
                          mode === "signup" ? "password-hint" : undefined
                        }
                      />
                      {mode === "signup" && (
                        <p id="password-hint" className="hint">
                          {t.passwordHint}
                        </p>
                      )}
                    </>
                  )}
                  <button type="submit" disabled={busy}>
                    {busy
                      ? t.busy
                      : mode === "recovery"
                        ? t.submitRecovery
                        : t[mode]}
                  </button>
                </form>
                {mode === "signin" ? (
                  <>
                    <button
                      className="text-button"
                      disabled={busy}
                      onClick={() => changeMode("recovery")}
                    >
                      {t.forgot}
                    </button>
                    <p className="mode-switch">
                      {t.newAccount}{" "}
                      <button
                        className="text-button"
                        disabled={busy}
                        onClick={() => changeMode("signup")}
                      >
                        {t.signup}
                      </button>
                    </p>
                  </>
                ) : (
                  <button
                    className="text-button"
                    disabled={busy}
                    onClick={() => changeMode("signin")}
                  >
                    {t.back}
                  </button>
                )}
              </>
            )}
            {error && (
              <p className="feedback error" role="alert">
                {error}
              </p>
            )}
            {notice && (
              <p className="feedback" role="status">
                {notice}
              </p>
            )}
          </section>
        </main>
        <footer>
          <a href="https://bookwell.aladdinpop.com/">{t.marketing}</a>
          <a
            href={
              "https://bookwell.aladdinpop.com/" +
              (language === "ar" ? "ar/" : "") +
              "privacy/"
            }
          >
            {t.privacy}
          </a>
          <UsagePreferences language={language} />
          <InstallGuide language={language} />
        </footer>
      </div>
    </NotificationProvider>
  );
}
