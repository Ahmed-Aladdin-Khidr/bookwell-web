import { useUsageScreen } from "../../core/analytics/use-screen";
import { useEffect, useRef, useState } from "react";
import type {
  ClinicCreate,
  ClinicMembership,
} from "@aladdin/bookwell-contract/client";
import type { ReactNode } from "react";
import type { Language } from "../../core/i18n/messages";
const copy = {
  en: {
    title: "Your clinics",
    empty: "Set up a private workspace for your clinic.",
    add: "Create a clinic",
    name: "Clinic name",
    zone: "Clinic time zone",
    zoneHelp: "Appointments use this time zone. For example, Africa/Cairo.",
    private:
      "New clinics are private. They do not appear in the public clinic directory.",
    saved: "Clinic created. Your workspace is private.",
    error: "Your clinic could not be created. Please try again.",
    busy: "Creating…",
    owner: "Owner",
    team: "Manage team",
    directory: "Public clinic profile",
    appointments: "Clinic appointments",
    queue: "Live clinic desk",
    calendly: "Your Calendly connection",
    availability: "Appointment times",
    practitioner: "Practitioner",
    receptionist: "Receptionist",
    patient: "Patient",
  },
  ar: {
    title: "عياداتك",
    empty: "أنشئ مساحة عمل خاصة لعيادتك.",
    add: "إنشاء عيادة",
    name: "اسم العيادة",
    zone: "المنطقة الزمنية للعيادة",
    zoneHelp: "تستخدم المواعيد هذه المنطقة الزمنية. مثال: Africa/Cairo.",
    private: "العيادات الجديدة خاصة ولا تظهر في دليل العيادات العام.",
    saved: "تم إنشاء العيادة. مساحة عملك خاصة.",
    error: "تعذر إنشاء العيادة. حاول مرة أخرى.",
    busy: "جارٍ الإنشاء…",
    owner: "المالك",
    team: "إدارة الفريق",
    directory: "الملف العام للعيادة",
    appointments: "مواعيد العيادة",
    queue: "مكتب العيادة المباشر",
    calendly: "ربط حسابك في Calendly",
    availability: "أوقات المواعيد",
    practitioner: "ممارس صحي",
    receptionist: "موظف الاستقبال",
    patient: "مريض",
  },
};
export function ClinicWorkspace({
  language,
  clinics,
  create,
  onCreated,
  renderAi,
  renderTeam,
  renderDirectory,
  renderAvailability,
  renderAppointments,
  renderQueue,
  renderCalendly,
  calendlyReturnClinicId,
}: {
  renderAi?: (clinic: ClinicMembership) => ReactNode;
  renderTeam?: (clinicId: number) => ReactNode;
  renderDirectory?: (clinic: ClinicMembership) => ReactNode;
  renderAvailability?: (clinic: ClinicMembership) => ReactNode;
  renderAppointments?: (clinic: ClinicMembership) => ReactNode;
  renderQueue?: (clinic: ClinicMembership) => ReactNode;
  renderCalendly?: (clinic: ClinicMembership) => ReactNode;
  calendlyReturnClinicId?: number | null;
  language: Language;
  clinics: ClinicMembership[];
  create: (
    input: ClinicCreate,
    signal: AbortSignal,
  ) => Promise<ClinicMembership>;
  onCreated: (clinic: ClinicMembership) => void;
}) {
  const [creationOpen, setCreationOpen] = useState(false);
  useUsageScreen("clinic_setup", creationOpen);
  const [name, setName] = useState(""),
    [timezone, setTimezone] = useState(
      () => Intl.DateTimeFormat().resolvedOptions().timeZone || "UTC",
    ),
    [busy, setBusy] = useState(false),
    [feedback, setFeedback] = useState<"saved" | "error" | null>(null);
  const pending = useRef<ClinicCreate | null>(null),
    request = useRef<AbortController | null>(null),
    lock = useRef(false),
    t = copy[language];
  useEffect(() => () => request.current?.abort(), []);
  return (
    <section className="clinic-workspace" aria-labelledby="clinics-title">
      <h3 id="clinics-title">{t.title}</h3>
      {clinics.length ? (
        <ul className="clinic-list">
          {clinics.map((clinic) => (
            <li key={clinic.clinicId}>
              <strong>{clinic.name}</strong>
              <span>
                {clinic.isOwner
                  ? t.owner
                  : clinic.role === "dentist" || clinic.role === "practitioner"
                    ? t.practitioner
                    : clinic.role === "receptionist"
                      ? t.receptionist
                      : t.patient}
              </span>
              <bdi>{clinic.timezone}</bdi>
              {(clinic.isOwner ||
                ["practitioner", "dentist", "receptionist"].includes(
                  clinic.role,
                )) &&
                renderAi && (
                  <details>
                    <summary>
                      {language === "ar"
                        ? "مساعد AI للعيادة"
                        : "Clinic AI assistant"}
                    </summary>
                    <LazyClinicSection render={() => renderAi(clinic)} />
                  </details>
                )}
              {(clinic.isOwner ||
                ["practitioner", "dentist", "receptionist"].includes(
                  clinic.role,
                )) &&
                renderAvailability && (
                  <details>
                    <summary>{t.availability}</summary>
                    <LazyClinicSection
                      render={() => renderAvailability(clinic)}
                    />
                  </details>
                )}
              {(clinic.isOwner ||
                ["practitioner", "dentist", "receptionist"].includes(
                  clinic.role,
                )) &&
                renderAppointments && (
                  <details>
                    <summary>{t.appointments}</summary>
                    <LazyClinicSection
                      render={() => renderAppointments(clinic)}
                    />
                  </details>
                )}
              {(clinic.isOwner ||
                ["practitioner", "dentist", "receptionist"].includes(
                  clinic.role,
                )) &&
                renderQueue && (
                  <details>
                    <summary>{t.queue}</summary>
                    <LazyClinicSection render={() => renderQueue(clinic)} />
                  </details>
                )}
              {["practitioner", "dentist"].includes(clinic.role) &&
                renderCalendly && (
                  <CalendlySection
                    title={t.calendly}
                    initiallyOpen={calendlyReturnClinicId === clinic.clinicId}
                    render={() => renderCalendly(clinic)}
                  />
                )}
              {clinic.isOwner && renderTeam && (
                <details>
                  <summary>{t.team}</summary>
                  <LazyClinicSection
                    render={() => renderTeam(clinic.clinicId)}
                  />
                </details>
              )}
              {clinic.isOwner && renderDirectory && (
                <details>
                  <summary>{t.directory}</summary>
                  <LazyClinicSection render={() => renderDirectory(clinic)} />
                </details>
              )}
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.empty}</p>
      )}
      <details onToggle={(event) => setCreationOpen(event.currentTarget.open)}>
        <summary>{t.add}</summary>
        <form
          aria-label={t.add}
          aria-busy={busy}
          onSubmit={async (event) => {
            event.preventDefault();
            if (lock.current || !name.trim()) return;
            lock.current = true;
            setBusy(true);
            setFeedback(null);
            const input = { name: name.trim(), timezone: timezone.trim() };
            if (
              !pending.current ||
              pending.current.name !== input.name ||
              pending.current.timezone !== input.timezone
            )
              pending.current = { ...input, requestId: crypto.randomUUID() };
            const controller = new AbortController();
            request.current = controller;
            try {
              const clinic = await create(pending.current, controller.signal);
              if (!controller.signal.aborted) {
                onCreated(clinic);
                pending.current = null;
                setName("");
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
          <label htmlFor="clinic-name">{t.name}</label>
          <input
            id="clinic-name"
            name="clinicName"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
            minLength={2}
            maxLength={100}
            disabled={busy}
          />
          <label htmlFor="clinic-timezone">{t.zone}</label>
          <input
            id="clinic-timezone"
            name="timezone"
            dir="ltr"
            value={timezone}
            onChange={(event) => setTimezone(event.target.value)}
            list="clinic-timezones"
            aria-describedby="clinic-timezone-help"
            required
            maxLength={64}
            disabled={busy}
          />
          <datalist id="clinic-timezones">
            {[
              "UTC",
              "Africa/Cairo",
              "Asia/Riyadh",
              "Europe/London",
              "America/New_York",
            ].map((zone) => (
              <option key={zone} value={zone} />
            ))}
          </datalist>
          <p id="clinic-timezone-help" className="hint">
            {t.zoneHelp}
          </p>
          <p>{t.private}</p>
          <button disabled={busy} type="submit">
            {busy ? t.busy : t.add}
          </button>
          {feedback && (
            <p role={feedback === "error" ? "alert" : "status"}>
              {t[feedback]}
            </p>
          )}
        </form>
      </details>
    </section>
  );
}

function LazyClinicSection({ render }: { render: () => ReactNode }) {
  const [opened, setOpened] = useState(false);
  const element = useRef<HTMLDivElement>(null);
  useEffect(() => {
    const parent = element.current?.closest("details");
    if (!parent) return;
    const update = () => setOpened(parent.open);
    update();
    parent.addEventListener("toggle", update);
    return () => parent.removeEventListener("toggle", update);
  }, []);
  return <div ref={element}>{opened ? render() : null}</div>;
}

function CalendlySection({
  title,
  initiallyOpen,
  render,
}: {
  title: string;
  initiallyOpen: boolean;
  render: () => ReactNode;
}) {
  const [open, setOpen] = useState(initiallyOpen);
  return (
    <details
      open={open}
      onToggle={(event) => setOpen(event.currentTarget.open)}
    >
      <summary>{title}</summary>
      <LazyClinicSection render={render} />
    </details>
  );
}
