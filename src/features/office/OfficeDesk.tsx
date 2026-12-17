import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type {
  ClinicMembership,
  OfficeAppointment,
  OfficeAppointmentCreate,
  StaffAppointment,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import type { Language } from "../../core/i18n/messages";
import { safeOutcome } from "../../core/analytics/actions";
import { ContactFields, contactError } from "../patient-contact/ContactFields";
import {
  normalizeContactPhone,
  patientContact,
} from "../patient-contact/contact";
import { clinicToday, clinicDayRange } from "../reception/data/clinic-day";
import { useLiveQueue } from "../queue/data/use-live-queue";
import {
  officeGateway,
  type OfficeGateway,
  type DeskSource,
  type DeskAction,
} from "./gateway";
export type DeskRow = {
  source: DeskSource;
  id: string;
  slotId: string;
  name: string;
  phone: string;
  startsAt: number;
  endsAt: number;
  status: string;
  confirmed: number | null;
  arrived: number | null;
  clinician: string;
  clinical: boolean;
  rank: number;
};
export function deskRows(
  patients: StaffAppointment[],
  office: OfficeAppointment[],
  language: Language = "en",
): DeskRow[] {
  return [
    ...patients
      .filter((r) => r.appointment.kind === "clinic")
      .map((r) => ({
        source: "patient" as const,
        id: r.appointment.id,
        slotId: r.appointment.slotId,
        name: r.patient.name,
        phone: r.patient.phone,
        startsAt: r.appointment.startsAt,
        endsAt: r.appointment.endsAt,
        status: r.appointment.status,
        confirmed: r.appointment.bookingConfirmedAt ?? null,
        arrived: r.appointment.checkedInAt ?? null,
        clinician:
          language === "ar" && r.appointment.practitioner.publicNameAr
            ? r.appointment.practitioner.publicNameAr
            : r.appointment.practitioner.publicName,
        clinical: r.canManageConsultation === true,
        rank: r.queueRank ?? r.appointment.checkedInAt ?? 0,
      })),
    ...office.map((r) => ({
      source: "office" as const,
      id: r.id,
      slotId: r.slotId,
      name: r.contact.name,
      phone: r.contact.phone,
      startsAt: r.startsAt,
      endsAt: r.endsAt,
      status: r.status,
      confirmed: r.bookingConfirmedAt,
      arrived: r.checkedInAt,
      clinician:
        language === "ar" && r.practitioner.publicNameAr
          ? r.practitioner.publicNameAr
          : r.practitioner.publicName,
      clinical: r.canManageConsultation,
      rank: r.queueRank ?? r.checkedInAt ?? 0,
    })),
  ];
}
type Review =
  | { kind: "create"; input: OfficeAppointmentCreate; previous?: DeskRow }
  | { kind: "action"; row: DeskRow; action: DeskAction; requestId: string }
  | { kind: "next"; row: DeskRow; revision: number; requestId: string }
  | {
      kind: "policy";
      policy: "arrival" | "managed";
      revision: number;
      requestId: string;
    };
export function OfficeDesk(props: {
  auth: AuthGateway;
  uid: string;
  clinic: ClinicMembership;
  language: Language;
  queueFirst?: boolean;
  initialDay?: string;
  client?: OfficeGateway;
}) {
  const scope = JSON.stringify([
    props.uid,
    props.clinic.clinicId,
    props.clinic.role,
    props.clinic.isOwner,
    props.clinic.timezone,
  ]);
  return <DeskSession key={scope} {...props} />;
}
function DeskSession({
  auth,
  uid,
  clinic,
  language,
  queueFirst = false,
  initialDay,
  client: supplied,
}: Parameters<typeof OfficeDesk>[0]) {
  const ar = language === "ar",
    t = (en: string, arabic: string) => (ar ? arabic : en),
    operate = clinic.isOwner || clinic.role === "receptionist";
  const client = useMemo(
    () => supplied ?? officeGateway(auth, uid, clinic.clinicId),
    [supplied, auth, uid, clinic.clinicId],
  );
  const [day, setDay] = useState(
      () => initialDay ?? clinicToday(clinic.timezone),
    ),
    [view, setView] = useState<"desk" | "queue">(queueFirst ? "queue" : "desk"),
    [epoch, setEpoch] = useState(0),
    [pages, setPages] = useState({ appointments: 1, slots: 1, queue: 1 }),
    [busy, setBusy] = useState(false),
    [denied, setDenied] = useState(false),
    [notice, setNotice] = useState("");
  const [contact, setContact] = useState({ name: "", phone: "" }),
    [search, setSearch] = useState(""),
    [found, setFound] = useState<DeskRow[] | null>(null),
    [lookupTruncated, setLookupTruncated] = useState(false),
    [slotId, setSlotId] = useState(""),
    [confirmBooking, setConfirmBooking] = useState(true),
    [present, setPresent] = useState(false),
    [review, setReview] = useState<Review | null>(null),
    [deskPhone, setDeskPhone] = useState(""),
    [deskName, setDeskName] = useState(""),
    [ack, setAck] = useState(false);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false),
    alive = useRef(true),
    reviewHeading = useRef<HTMLHeadingElement>(null);
  const load = useCallback(
    (signal: AbortSignal) => {
      if (denied) return Promise.reject({ response: { status: 403 } });
      return client.load(clinicDayRange(day, clinic.timezone), signal, pages);
    },
    [client, day, clinic.timezone, epoch, denied, pages],
  );
  const state = useLiveQueue(
      JSON.stringify([uid, clinic.clinicId, day, denied]),
      load,
    ),
    inaccessible = denied || state.failure === "denied",
    data = inaccessible ? null : state.data;
  const blocked = busy || state.busy || !!state.failure || !data;
  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      request.current?.abort();
    };
  }, []);
  useEffect(() => {
    if (inaccessible) {
      request.current?.abort();
      setReview(null);
      setFound(null);
      setContact({ name: "", phone: "" });
      setSearch("");
      setDeskPhone("");
    }
  }, [inaccessible]);
  useEffect(() => {
    if (review) {
      reviewHeading.current?.focus();
      reviewHeading.current?.scrollIntoView?.({ block: "nearest" });
    }
  }, [review]);
  const rows = data
      ? deskRows(data.patients.appointments, data.manual.appointments, language)
      : [],
    listed = found ?? rows;
  const live = data
    ? deskRows(
        data.live.appointments,
        data.live.officeAppointments ?? [],
        language,
      )
        .filter((r) => ["checked_in", "in_consultation"].includes(r.status))
        .sort(
          (a, b) =>
            (a.status === "in_consultation" ? 0 : 1) -
              (b.status === "in_consultation" ? 0 : 1) ||
            a.rank - b.rank ||
            a.id.localeCompare(b.id) ||
            a.source.localeCompare(b.source),
        )
    : [];
  const range = clinicDayRange(day, clinic.timezone),
    choices = new Map<
      string,
      {
        id: string;
        startsAt: number;
        name: string;
        previous?: DeskRow;
        unavailable: boolean;
      }
    >();
  for (const slot of data?.available.slots ?? [])
    if (
      slot.kind === "clinic" &&
      slot.status !== "cancelled" &&
      slot.startsAt >= range.from &&
      slot.startsAt < range.until
    )
      choices.set(slot.id, {
        id: slot.id,
        startsAt: slot.startsAt,
        name: ar && slot.publicNameAr ? slot.publicNameAr : slot.publicName,
        unavailable: slot.status === "booked",
      });
  for (const row of [...rows, ...(found ?? [])])
    if (
      ["scheduled", "checked_in", "in_consultation"].includes(row.status) &&
      row.startsAt >= range.from &&
      row.startsAt < range.until
    )
      choices.set(row.slotId, {
        id: row.slotId,
        startsAt: row.startsAt,
        name: row.clinician,
        previous: row,
        unavailable: row.status !== "scheduled" || row.arrived != null,
      });
  function time(stamp: number) {
    return new Intl.DateTimeFormat(ar ? "ar" : "en", {
      timeZone: clinic.timezone,
      dateStyle: "medium",
      timeStyle: "short",
    }).format(stamp);
  }
  function status(value: string) {
    const labels: Record<string, [string, string]> = {
      scheduled: ["Reserved", "محجوز"],
      checked_in: ["At the clinic", "حاضر في العيادة"],
      in_consultation: ["With clinician", "مع الطبيب"],
      completed: ["Completed", "مكتمل"],
      cancelled: [
        "Cancelled · phone follow-up if requested",
        "ملغى · متابعة هاتفية عند الطلب",
      ],
      no_show: ["Did not arrive", "لم يحضر"],
    };
    return labels[value]?.[ar ? 1 : 0] ?? value;
  }
  function open(next: Review) {
    setAck(false);
    setDeskPhone("");
    setDeskName("");
    setNotice("");
    setReview(next);
  }
  async function run(
    action: (signal: AbortSignal) => Promise<unknown>,
    done?: () => void,
    lookupOnly = false,
  ) {
    if (lock.current || inaccessible) return;
    lock.current = true;
    setBusy(true);
    setNotice("");
    const controller = new AbortController();
    request.current = controller;
    try {
      await action(controller.signal);
      if (alive.current && !controller.signal.aborted) {
        if (!lookupOnly) {
          setReview(null);
          setFound(null);
          setEpoch((v) => v + 1);
        }
        done?.();
        setNotice(
          lookupOnly
            ? ""
            : t(
                "Saved. Review the refreshed clinic records.",
                "تم الحفظ. راجع سجلات العيادة المحدّثة.",
              ),
        );
      }
    } catch (error) {
      if (alive.current && !controller.signal.aborted) {
        const outcome = safeOutcome(error);
        if (outcome === "permission") setDenied(true);
        setNotice(
          outcome === "conflict"
            ? t(
                "This record or queue changed. Refresh and review before trying again.",
                "تغير هذا السجل أو الدور. حدّث البيانات وراجعها قبل المحاولة مجددًا.",
              )
            : t(
                "Could not confirm the change. Your review is kept; refresh before retrying.",
                "تعذر تأكيد التغيير. احتُفظ بالمراجعة؛ حدّث البيانات قبل المحاولة مجددًا.",
              ),
        );
      }
    } finally {
      if (alive.current) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  function prepare() {
    const checked = patientContact(contact),
      choice = choices.get(slotId);
    if (checked.error) {
      setNotice(contactError(checked.error, language));
      return;
    }
    if (!choice || choice.unavailable) {
      setNotice(
        t("Choose an available clinic time.", "اختر وقتًا متاحًا في العيادة."),
      );
      return;
    }
    open({
      kind: "create",
      previous: choice.previous,
      input: {
        slotId,
        contact: checked.contact,
        confirmBooking,
        confirmPresent: present,
        requestId: crypto.randomUUID(),
        ...(choice.previous
          ? {
              replacement: {
                source: choice.previous.source,
                appointmentId: choice.previous.id,
                confirmReplacement: true,
                confirmPhoneFollowUp: true,
              },
            }
          : {}),
      },
    });
  }
  function apply() {
    if (!review || blocked) return;
    if (
      ((review.kind === "create" && review.previous) ||
        (review.kind === "action" &&
          ["arrive", "reject"].includes(review.action))) &&
      !ack
    ) {
      setNotice(
        t("Confirm the review checkbox first.", "أكد مربع المراجعة أولًا."),
      );
      return;
    }
    if (review.kind === "create")
      void run(
        (signal) => client.create(review.input, signal),
        () => {
          setContact({ name: "", phone: "" });
          setSlotId("");
          setPresent(false);
        },
      );
    else if (review.kind === "policy")
      void run((signal) =>
        client.policy(review.policy, review.revision, review.requestId, signal),
      );
    else if (review.kind === "next")
      void run((signal) =>
        client.next(
          review.row.source,
          review.row.id,
          review.revision,
          review.requestId,
          signal,
        ),
      );
    else {
      const phone = normalizeContactPhone(deskPhone);
      if (
        review.action === "arrive" &&
        (!phone ||
          (normalizeContactPhone(review.row.phone) !== null &&
            phone !== normalizeContactPhone(review.row.phone)) ||
          (!review.row.name.trim() &&
            (!deskName.trim() || [...deskName.trim()].length > 100)))
      ) {
        setNotice(
          t(
            "Enter the matching patient phone with country code.",
            "أدخل هاتف المريض المطابق برمز الدولة.",
          ),
        );
        return;
      }
      void run((signal) =>
        client.act(
          review.row.source,
          review.row.id,
          review.action,
          review.requestId,
          phone ?? undefined,
          signal,
          review.row.name.trim() ? undefined : deskName.trim(),
        ),
      );
    }
  }
  function card(row: DeskRow) {
    const today = clinicDayRange(clinicToday(clinic.timezone), clinic.timezone);
    const arrivalDay = row.startsAt >= today.from && row.startsAt < today.until;
    return (
      <article className="desk-patient" key={`${row.source}:${row.id}`}>
        <h4>{row.name}</h4>
        <p>
          <bdi>{row.phone}</bdi> · {time(row.startsAt)}
        </p>
        <p>
          {status(row.status)}
          {row.status === "scheduled" && row.confirmed != null
            ? " · " +
              t(
                "Confirmed in advance; arrival separate",
                "مؤكد مسبقًا؛ الحضور منفصل",
              )
            : ""}
        </p>
        <div className="appointment-actions">
          {operate &&
            row.status === "cancelled" &&
            /^\+?[0-9]{6,15}$/.test(
              normalizeContactPhone(row.phone) ??
                row.phone.replace(/[\s()\-]/g, ""),
            ) && (
              <a
                className="patient-call"
                href={`tel:${normalizeContactPhone(row.phone) ?? row.phone.replace(/[\s()\-]/g, "")}`}
              >
                {t("Call patient", "الاتصال بالمريض")}
              </a>
            )}
          {operate && row.status === "scheduled" && (
            <>
              <button
                disabled={blocked}
                onClick={() =>
                  open({
                    kind: "action",
                    row,
                    action: "confirm",
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                {t("Confirm booking ahead", "تأكيد الحجز مسبقًا")}
              </button>
              <button
                disabled={blocked || !arrivalDay}
                onClick={() =>
                  open({
                    kind: "action",
                    row,
                    action: "arrive",
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                {t("Confirm arrival by phone", "تأكيد الحضور بالهاتف")}
              </button>
              <button
                className="secondary"
                disabled={blocked}
                onClick={() =>
                  open({
                    kind: "action",
                    row,
                    action: "reject",
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                {t("Reject · phone follow-up", "رفض · متابعة هاتفية")}
              </button>
            </>
          )}
          {operate &&
            view === "queue" &&
            row.status === "checked_in" &&
            data?.live.queuePolicy === "managed" && (
              <button
                disabled={blocked}
                onClick={() =>
                  open({
                    kind: "next",
                    row,
                    revision: data.live.queueRevision!,
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                {t("Move next", "اجعله التالي")}
              </button>
            )}
          {row.clinical &&
            ["checked_in", "in_consultation"].includes(row.status) && (
              <button
                disabled={blocked}
                onClick={() =>
                  open({
                    kind: "action",
                    row,
                    action: row.status === "checked_in" ? "start" : "complete",
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                {row.status === "checked_in"
                  ? t("Start consultation", "بدء الاستشارة")
                  : t("Complete consultation", "إكمال الاستشارة")}
              </button>
            )}
        </div>
      </article>
    );
  }
  if (inaccessible)
    return (
      <p role="alert">
        {t(
          "Clinic access changed. Sign in again to refresh your permissions.",
          "تغيرت صلاحيات العيادة. سجّل الدخول مجددًا لتحديث صلاحياتك.",
        )}
      </p>
    );
  return (
    <section
      className="office-desk"
      aria-label={t("Clinic office desk", "مكتب العيادة")}
      aria-busy={busy}
    >
      <header>
        <h3>{t("Your clinic. Your queue.", "عيادتك. وطابورك.")}</h3>
        <p>
          {t(
            "A reservation holds the time. Booking confirmation and physical arrival are separate.",
            "يحجز الطلب الوقت. تأكيد الحجز والحضور الفعلي خطوتان منفصلتان.",
          )}
        </p>
      </header>
      <nav
        className="appointment-actions"
        aria-label={t("Office views", "شاشات المكتب")}
      >
        <button
          className={view === "desk" ? "" : "secondary"}
          onClick={() => setView("desk")}
        >
          {t("Office desk", "مكتب العيادة")}
        </button>
        <button
          className={view === "queue" ? "" : "secondary"}
          onClick={() => setView("queue")}
        >
          {t("Present queue", "طابور الحضور")}
        </button>
        <button
          className="secondary"
          disabled={busy}
          onClick={() => {
            setFound(null);
            setEpoch((v) => v + 1);
          }}
        >
          {t("Refresh", "تحديث")}
        </button>
      </nav>
      {notice && <p role="status">{notice}</p>}
      {found !== null && lookupTruncated && (
        <p role="status">
          {t(
            "More matches exist. Review appointments by clinic day for the remaining records.",
            "توجد نتائج إضافية. راجع المواعيد حسب يوم العيادة لرؤية بقية السجلات.",
          )}
        </p>
      )}
      {state.failure && (
        <p role="alert">
          {t(
            "Could not refresh clinic records. Actions pause until fresh data is available.",
            "تعذر تحديث سجلات العيادة. تتوقف الإجراءات حتى تتاح بيانات حديثة.",
          )}
        </p>
      )}
      {!data && (
        <p role="status">
          {t("Loading clinic records…", "جارٍ تحميل سجلات العيادة…")}
        </p>
      )}
      {review && (
        <section className="desk-review" aria-labelledby="desk-review-title">
          <h3 id="desk-review-title" ref={reviewHeading} tabIndex={-1}>
            {t("Review before applying", "راجع قبل التطبيق")}
          </h3>
          {review.kind === "create" ? (
            <>
              <p>
                {review.input.contact.name} ·{" "}
                <bdi>{review.input.contact.phone}</bdi>
              </p>
              <p>
                {time(choices.get(review.input.slotId)?.startsAt ?? range.from)}
              </p>
              <p>
                {review.input.confirmPresent
                  ? t(
                      "Physically present: adds this patient to the queue.",
                      "حاضر فعليًا: يُضاف المريض إلى الدور.",
                    )
                  : t(
                      "Reserves the time without claiming the patient is present.",
                      "يحجز الوقت دون تسجيل حضور المريض.",
                    )}
              </p>
              {review.previous && (
                <>
                  <p>
                    {t(
                      "Replaces the unarrived reservation for",
                      "يستبدل الحجز الذي لم يحضر صاحبه:",
                    )}{" "}
                    {review.previous.name} · <bdi>{review.previous.phone}</bdi>
                  </p>
                  <label>
                    <input
                      type="checkbox"
                      checked={ack}
                      onChange={(e) => setAck(e.target.checked)}
                    />
                    {t(
                      "I reviewed the replacement and will follow up by phone. Original history is retained.",
                      "راجعت الاستبدال وسأتابع هاتفيًا. يُحفظ السجل الأصلي.",
                    )}
                  </label>
                </>
              )}
            </>
          ) : review.kind === "policy" ? (
            <p>
              {review.policy === "arrival"
                ? t("Order by confirmed arrival.", "الترتيب حسب الحضور المؤكد.")
                : t(
                    "Office staff choose the next present patient; current consultations stay unchanged.",
                    "يختار المكتب المريض الحاضر التالي دون تغيير الاستشارات الجارية.",
                  )}
            </p>
          ) : (
            <>
              <p>
                {review.row.name} · <bdi>{review.row.phone}</bdi>
              </p>
              {review.kind === "next" ? (
                <p>
                  {t(
                    "Move this present patient next. Do not interrupt a consultation.",
                    "اجعل هذا المريض الحاضر التالي دون مقاطعة استشارة.",
                  )}
                </p>
              ) : (
                <>
                  <p>
                    {review.action === "confirm"
                      ? t(
                          "Confirm this booking ahead without marking arrival.",
                          "أكد الحجز مسبقًا دون تسجيل الحضور.",
                        )
                      : review.action === "reject"
                        ? t(
                            "Cancel this reservation and retain its history for manual phone follow-up. No call or SMS is sent automatically.",
                            "ألغِ هذا الحجز مع حفظ سجله للمتابعة الهاتفية اليدوية. لا تُرسل مكالمة أو رسالة تلقائيًا.",
                          )
                        : review.action === "arrive"
                          ? t(
                              "Match the phone supplied at the desk and confirm physical presence.",
                              "طابق الهاتف المُقدّم في المكتب وأكد الحضور الفعلي.",
                            )
                          : t(
                              "Confirm the clinical consultation transition.",
                              "أكد تغيير حالة الاستشارة.",
                            )}
                  </p>
                  {review.action === "arrive" && !review.row.name.trim() && (
                    <label>
                      {t("Patient name (required)", "اسم المريض (مطلوب)")}
                      <input
                        required
                        maxLength={100}
                        value={deskName}
                        onChange={(e) => setDeskName(e.target.value)}
                      />
                    </label>
                  )}
                  {review.action === "arrive" && (
                    <label>
                      {t(
                        "Patient phone with country code",
                        "هاتف المريض برمز الدولة",
                      )}
                      <input
                        type="tel"
                        dir="ltr"
                        value={deskPhone}
                        onChange={(e) => setDeskPhone(e.target.value)}
                      />
                    </label>
                  )}
                  {["arrive", "reject"].includes(review.action) && (
                    <label>
                      <input
                        type="checkbox"
                        checked={ack}
                        onChange={(e) => setAck(e.target.checked)}
                      />
                      {review.action === "arrive"
                        ? t(
                            "This patient is physically at the clinic.",
                            "هذا المريض حاضر فعليًا في العيادة.",
                          )
                        : t(
                            "I will follow up with the patient by phone.",
                            "سأتابع مع المريض هاتفيًا.",
                          )}
                    </label>
                  )}
                </>
              )}
            </>
          )}
          <div className="appointment-actions">
            <button disabled={blocked} onClick={apply}>
              {t("Apply reviewed action", "تطبيق الإجراء بعد المراجعة")}
            </button>
            <button
              className="secondary"
              disabled={busy}
              onClick={() => setReview(null)}
            >
              {t("Edit / go back", "تعديل / رجوع")}
            </button>
          </div>
        </section>
      )}
      {view === "desk" ? (
        <>
          <label>
            {t("Clinic day", "يوم العيادة")}
            <input
              type="date"
              value={day}
              disabled={busy}
              onChange={(e) => {
                if (e.target.value) {
                  setDay(e.target.value);
                  setPages({ appointments: 1, slots: 1, queue: 1 });
                  setReview(null);
                  setFound(null);
                  setSlotId("");
                }
              }}
            />
          </label>
          {operate && (
            <>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const phone = normalizeContactPhone(search);
                  if (!phone) {
                    setNotice(
                      t("Include the country code.", "أدخل رمز الدولة."),
                    );
                    return;
                  }
                  void run(
                    async (signal) => {
                      const result = await client.lookup(phone, signal);
                      if (alive.current && !signal.aborted) {
                        setLookupTruncated(result.truncated);
                        setFound(
                          deskRows(
                            result.appointments,
                            result.officeAppointments,
                            language,
                          ),
                        );
                      }
                    },
                    undefined,
                    true,
                  );
                }}
              >
                <label>
                  {t("Find patient by phone", "ابحث عن المريض بالهاتف")}
                  <input
                    type="tel"
                    dir="ltr"
                    value={search}
                    onChange={(e) => {
                      setSearch(e.target.value);
                      setReview(null);
                    }}
                  />
                </label>
                <button disabled={blocked}>
                  {t("Find bookings", "بحث الحجوزات")}
                </button>
              </form>
              <details>
                <summary>
                  {t(
                    "Add an appointment or walk-in",
                    "إضافة موعد أو مريض حضر مباشرة",
                  )}
                </summary>
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    prepare();
                  }}
                >
                  <ContactFields
                    language={language}
                    value={contact}
                    onChange={(value) => {
                      setContact(value);
                      setReview(null);
                    }}
                    disabled={busy}
                  />
                  <label>
                    {t("Clinic time", "وقت العيادة")}
                    <select
                      required
                      disabled={blocked}
                      value={slotId}
                      onChange={(e) => {
                        setSlotId(e.target.value);
                        setReview(null);
                      }}
                    >
                      <option value="">
                        {t("Choose a time", "اختر وقتًا")}
                      </option>
                      {[...choices.values()]
                        .sort((a, b) => a.startsAt - b.startsAt)
                        .map((c) => (
                          <option
                            key={c.id}
                            value={c.id}
                            disabled={c.unavailable}
                          >
                            {time(c.startsAt)} · {c.name}
                            {c.previous
                              ? " · " +
                                t("Review replacement", "مراجعة الاستبدال")
                              : c.unavailable
                                ? " · " + t("Unavailable", "غير متاح")
                                : ""}
                          </option>
                        ))}
                    </select>
                  </label>
                  {data?.available.nextAfter && (
                    <button
                      type="button"
                      className="secondary"
                      disabled={blocked}
                      onClick={() =>
                        setPages((p) => ({ ...p, slots: p.slots + 1 }))
                      }
                    >
                      {t("Show more clinic times", "عرض أوقات إضافية")}
                    </button>
                  )}
                  <label>
                    <input
                      type="checkbox"
                      checked={confirmBooking}
                      onChange={(e) => {
                        setConfirmBooking(e.target.checked);
                        setReview(null);
                      }}
                    />
                    {t("Confirm the booking now", "تأكيد الحجز الآن")}
                  </label>
                  <label>
                    <input
                      type="checkbox"
                      checked={present}
                      onChange={(e) => {
                        setPresent(e.target.checked);
                        setReview(null);
                      }}
                    />
                    {t(
                      "Patient is physically here (walk-in)",
                      "المريض حاضر فعليًا (حضور مباشر)",
                    )}
                  </label>
                  <p>
                    {t(
                      "Name and phone stay in this clinic. No SMS verification in early access.",
                      "يبقى الاسم والهاتف ضمن هذه العيادة. لا تحقق برسالة نصية في الوصول المبكر.",
                    )}
                  </p>
                  <button disabled={blocked}>
                    {t("Review appointment", "مراجعة الموعد")}
                  </button>
                </form>
              </details>
            </>
          )}
          {listed.map(card)}
          {!listed.length && data && (
            <p>{t("No matching appointments.", "لا توجد مواعيد مطابقة.")}</p>
          )}
          {(data?.patients.nextAfter || data?.manual.nextAfter) && (
            <button
              className="secondary"
              disabled={blocked}
              onClick={() =>
                setPages((p) => ({ ...p, appointments: p.appointments + 1 }))
              }
            >
              {t("Show more appointments", "عرض مواعيد إضافية")}
            </button>
          )}
        </>
      ) : (
        <>
          <p>
            {t("Waiting", "بانتظار الطبيب")}: {data?.live.queue.waiting ?? "…"}{" "}
            · {t("In consultation", "مع الطبيب")}:{" "}
            {data?.live.queue.inConsultation ?? "…"}
          </p>
          {clinic.isOwner && data && (
            <label>
              {t("Clinic queue policy", "سياسة دور العيادة")}
              <select
                disabled={blocked}
                value={data.live.queuePolicy}
                onChange={(e) =>
                  open({
                    kind: "policy",
                    policy: e.target.value as "arrival" | "managed",
                    revision: data.live.queueRevision!,
                    requestId: crypto.randomUUID(),
                  })
                }
              >
                <option value="arrival">
                  {t("First confirmed arrival", "أول حضور مؤكد")}
                </option>
                <option value="managed">
                  {t("Clinic-managed order", "ترتيب يحدده المكتب")}
                </option>
              </select>
            </label>
          )}
          {live.map(card)}
          {!live.length && data && (
            <p>
              {t(
                "No present patients awaiting care. Absent reservations do not block the queue.",
                "لا يوجد مرضى حاضرون بانتظار الرعاية. لا تعطل الحجوزات الغائبة الدور.",
              )}
            </p>
          )}
          {data?.live.nextAfter && (
            <button
              className="secondary"
              disabled={blocked}
              onClick={() => setPages((p) => ({ ...p, queue: p.queue + 1 }))}
            >
              {t("Show more present patients", "عرض مرضى حاضرين إضافيين")}
            </button>
          )}
        </>
      )}
    </section>
  );
}
