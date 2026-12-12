import { useEffect, useRef, useState } from "react";
import type {
  ClinicCreate,
  ClinicMembership,
} from "@aladdin/bookwell-contract/client";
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
}: {
  language: Language;
  clinics: ClinicMembership[];
  create: (
    input: ClinicCreate,
    signal: AbortSignal,
  ) => Promise<ClinicMembership>;
  onCreated: (clinic: ClinicMembership) => void;
}) {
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
            </li>
          ))}
        </ul>
      ) : (
        <p>{t.empty}</p>
      )}
      <details>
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
