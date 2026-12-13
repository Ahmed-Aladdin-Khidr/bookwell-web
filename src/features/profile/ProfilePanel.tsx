import {
  readCalendlyReturn,
  clearCalendlyReturn,
} from "../calendly/data/return-context";
const CalendlyPanel = lazy(() =>
  import("../calendly/presentation/CalendlyPanel").then((module) => ({
    default: module.CalendlyPanel,
  })),
);
const VideoPanel = lazy(() =>
  import("../video/presentation/VideoPanel").then((module) => ({
    default: module.VideoPanel,
  })),
);
const StaffQueuePanel = lazy(() =>
  import("../queue/presentation/StaffQueuePanel").then((module) => ({
    default: module.StaffQueuePanel,
  })),
);
import { receptionGateway } from "../reception/data/gateway";
import { directoryOwnerGateway } from "../directory/data/owner-gateway";
import { OwnerDirectoryPanel } from "../directory/presentation/OwnerDirectoryPanel";
import { staffGateway } from "../staff/gateway";
import { TeamPanel } from "../staff/TeamPanel";
import { lazy, Suspense, useEffect, useMemo, useRef, useState } from "react";
import { managedAvailabilityGateway } from "../availability/data/gateway";
const ReceptionPanel = lazy(() =>
  import("../reception/presentation/ReceptionPanel").then((module) => ({
    default: module.ReceptionPanel,
  })),
);
const ManagedAvailabilityPanel = lazy(() =>
  import("../availability/presentation/ManagedAvailabilityPanel").then(
    (module) => ({ default: module.ManagedAvailabilityPanel }),
  ),
);
import { ClinicWorkspace } from "../clinics/ClinicWorkspace";
import type { ClinicMembership, User } from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import { accountGateway, type AccountGateway } from "../../core/api/account";
import type { Language } from "../../core/i18n/messages";
const copy = {
  en: {
    title: "Your profile",
    name: "Full name",
    phone: "Phone (optional)",
    email: "Sign-in email",
    preferred: "Preferred language",
    save: "Save profile",
    saved: "Profile saved.",
    loading: "Loading your profile…",
    unavailable: "Your profile could not be loaded. Please try again.",
    retry: "Try again",
    error: "Your changes could not be saved. Please try again.",
  },
  ar: {
    title: "ملفك الشخصي",
    name: "الاسم الكامل",
    phone: "الهاتف (اختياري)",
    email: "بريد تسجيل الدخول",
    preferred: "اللغة المفضلة",
    save: "حفظ الملف",
    saved: "تم حفظ الملف.",
    loading: "جارٍ تحميل ملفك…",
    unavailable: "تعذر تحميل ملفك. حاول مرة أخرى.",
    retry: "حاول مرة أخرى",
    error: "تعذر حفظ التغييرات. حاول مرة أخرى.",
  },
};
export function ProfilePanel({
  auth,
  uid,
  language,
  client: supplied,
  settingsOpen,
  onSettingsOpenChange,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  client?: AccountGateway;
  settingsOpen?: boolean;
  onSettingsOpenChange?: (open: boolean) => void;
}) {
  const client = useMemo(
    () => supplied ?? accountGateway(auth, uid),
    [auth, uid, supplied],
  );
  const directory = useMemo(
    () => directoryOwnerGateway(auth, uid),
    [auth, uid],
  );
  const availability = useMemo(
    () => managedAvailabilityGateway(auth, uid),
    [auth, uid],
  );
  const team = useMemo(() => staffGateway(auth, uid), [auth, uid]);
  const reception = useMemo(() => receptionGateway(auth, uid), [auth, uid]);
  const [calendlyReturnClinicId, setCalendlyReturnClinicId] = useState<
    number | null
  >(null);
  const [clinics, setClinics] = useState<ClinicMembership[]>([]);
  const [profile, setProfile] = useState<User | null>(null),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState<"saved" | "error" | null>(null);
  const saveRequest = useRef<AbortController | null>(null),
    lock = useRef(false);
  const t = copy[language];
  const [localSettingsOpen, setLocalSettingsOpen] = useState(false);
  const accountOpen = settingsOpen ?? localSettingsOpen;
  const settingsSummary = useRef<HTMLElement>(null);
  useEffect(() => {
    if (accountOpen) settingsSummary.current?.focus();
  }, [accountOpen, profile !== null]);
  useEffect(() => {
    const controller = new AbortController();
    setProfile(null);
    setFailed(false);
    setFeedback(null);
    void client
      .load(controller.signal)
      .then((account) => {
        if (!controller.signal.aborted) {
          setProfile(account.user);
          setClinics(account.clinics);
          const target = readCalendlyReturn(uid);
          const allowed = account.clinics.some(
            (clinic) =>
              clinic.clinicId === target &&
              ["practitioner", "dentist"].includes(clinic.role),
          );
          setCalendlyReturnClinicId(allowed ? target : null);
          if (target && !allowed) clearCalendlyReturn();
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      saveRequest.current?.abort();
    };
  }, [client, attempt]);
  if (failed)
    return (
      <div id="account-settings">
        <p role="alert">{t.unavailable}</p>
        <button
          className="secondary"
          onClick={() => setAttempt((value) => value + 1)}
        >
          {t.retry}
        </button>
      </div>
    );
  if (!profile)
    return (
      <p id="account-settings" role="status">
        {t.loading}
      </p>
    );
  return (
    <>
      <ClinicWorkspace
        language={language}
        clinics={clinics}
        calendlyReturnClinicId={calendlyReturnClinicId}
        create={client.createClinic}
        renderCalendly={(clinic) => (
          <Suspense fallback={<p role="status">{t.loading}</p>}>
            <CalendlyPanel
              auth={auth}
              uid={uid}
              clinicId={clinic.clinicId}
              language={language}
            />
          </Suspense>
        )}
        renderQueue={(clinic) => (
          <Suspense fallback={<p role="status">{t.loading}</p>}>
            <StaffQueuePanel
              auth={auth}
              uid={uid}
              clinic={clinic}
              language={language}
            />
          </Suspense>
        )}
        renderAppointments={(clinic) => (
          <Suspense fallback={<p role="status">{t.loading}</p>}>
            <ReceptionPanel
              key={`${uid}:${clinic.clinicId}`}
              clinic={clinic}
              language={language}
              client={reception}
              renderVideo={(record, onFinished, onAccessDenied) => (
                <Suspense fallback={<p role="status">{t.loading}</p>}>
                  <VideoPanel
                    auth={auth}
                    uid={uid}
                    target={{
                      role: "clinician",
                      clinicId: clinic.clinicId,
                      appointmentId: record.appointment.id,
                    }}
                    language={language}
                    onFinished={onFinished}
                    onAccessDenied={onAccessDenied}
                  />
                </Suspense>
              )}
            />
          </Suspense>
        )}
        renderAvailability={(clinic) => (
          <Suspense fallback={<p role="status">{t.loading}</p>}>
            <ManagedAvailabilityPanel
              key={`${uid}:${clinic.clinicId}`}
              clinic={clinic}
              accountId={profile.id}
              language={language}
              client={availability}
            />
          </Suspense>
        )}
        renderDirectory={(clinic) => (
          <OwnerDirectoryPanel
            key={clinic.clinicId}
            clinicId={clinic.clinicId}
            clinicName={clinic.name}
            slug={clinic.slug}
            language={language}
            client={directory}
          />
        )}
        renderTeam={(clinicId) => (
          <TeamPanel
            key={clinicId}
            clinicId={clinicId}
            language={language}
            client={team}
          />
        )}
        onCreated={(clinic) =>
          setClinics((current) =>
            current.some((item) => item.clinicId === clinic.clinicId)
              ? current
              : [...current, clinic],
          )
        }
      />
      <details
        id="account-settings"
        className="workspace-account"
        open={accountOpen}
        onToggle={(event) => {
          const open = event.currentTarget.open;
          if (settingsOpen === undefined) setLocalSettingsOpen(open);
          onSettingsOpenChange?.(open);
        }}
      >
        <summary ref={settingsSummary}>{t.title}</summary>
        <form
          aria-label={t.title}
          aria-busy={busy}
          onSubmit={async (event) => {
            event.preventDefault();
            if (lock.current) return;
            lock.current = true;
            setBusy(true);
            setFeedback(null);
            const values = new FormData(event.currentTarget),
              controller = new AbortController();
            saveRequest.current = controller;
            try {
              const updated = await client.save(
                {
                  name: String(values.get("name") || "").trim(),
                  phone: String(values.get("phone") || "").trim(),
                  language: values.get("language") === "ar" ? "ar" : "en",
                },
                controller.signal,
              );
              if (!controller.signal.aborted) {
                setProfile(updated);
                setFeedback("saved");
              }
            } catch {
              if (!controller.signal.aborted) setFeedback("error");
            } finally {
              lock.current = false;
              if (!controller.signal.aborted) setBusy(false);
            }
          }}
        >
          <p>
            {t.email}: <bdi>{profile.email}</bdi>
          </p>
          <label htmlFor="profile-name">{t.name}</label>
          <input
            id="profile-name"
            name="name"
            autoComplete="name"
            defaultValue={profile.name}
            required
            minLength={1}
            maxLength={100}
            disabled={busy}
          />
          <label htmlFor="profile-phone">{t.phone}</label>
          <input
            id="profile-phone"
            name="phone"
            type="tel"
            autoComplete="tel"
            dir="ltr"
            defaultValue={profile.phone}
            maxLength={30}
            disabled={busy}
          />
          <label htmlFor="profile-language">{t.preferred}</label>
          <select
            id="profile-language"
            name="language"
            defaultValue={profile.language}
            disabled={busy}
          >
            <option value="en">English</option>
            <option value="ar">العربية</option>
          </select>
          <button disabled={busy} type="submit">
            {t.save}
          </button>
          {feedback && (
            <p role={feedback === "error" ? "alert" : "status"}>
              {t[feedback]}
            </p>
          )}
        </form>
      </details>
    </>
  );
}
