import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import type { ClinicMembership } from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import type { Language } from "../../core/i18n/messages";
import { SlotList } from "../availability/presentation/SlotList";
import {
  AiUsageLimitedError,
  hostedAiClient,
  clinicCampaignUrl,
  permittedSource,
  type AiClient,
  type AiConfiguration,
  type AiView,
} from "./client";
import { aiAppAttestation } from "./app-check";
export function AiPanel({
  initialMessage = "",
  auth,
  uid,
  language,
  clinic,
  onReviewBooking,
  renderSchedule,
  client: supplied,
}: {
  initialMessage?: string;
  auth: AuthGateway;
  uid: string;
  language: Language;
  clinic?: ClinicMembership;
  onReviewBooking?: (slug: string, slotId: string) => void;
  renderSchedule?: (day: string) => ReactNode;
  client?: AiClient;
}) {
  const client = useMemo(
    () =>
      supplied ?? hostedAiClient(auth, uid, language, aiAppAttestation, clinic),
    [auth, uid, language, clinic, supplied],
  );
  const [adult, setAdult] = useState(false),
    [config, setConfig] = useState<AiConfiguration | null>(null),
    [message, setMessage] = useState(initialMessage),
    [reply, setReply] = useState<Language | "">(""),
    [view, setView] = useState<AiView | null>(null),
    [selected, setSelected] = useState(""),
    [day, setDay] = useState(""),
    [linkLanguage, setLinkLanguage] = useState<Language>(language),
    [busy, setBusy] = useState(false),
    [error, setError] = useState<"limited" | "unavailable" | null>(null),
    [copied, setCopied] = useState(false),
    [schedule, setSchedule] = useState<string | null>(null),
    [asked, setAsked] = useState("");
  const draftOwner = useRef(uid);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false);
  const t = (en: string, ar: string) => (language === "ar" ? ar : en);
  useEffect(() => {
    request.current?.abort();
    lock.current = false;
    setBusy(false);
    setError(null);
    setAdult(false);
    setReply("");
    setConfig(null);
    setView(null);
    setMessage(draftOwner.current === uid ? initialMessage : "");
    draftOwner.current = uid;
    setSchedule(null);
    setCopied(false);
    setAsked("");
    return () => request.current?.abort();
  }, [client, uid, language, clinic?.clinicId]);
  function show(next: AiView) {
    setView(next);
    setCopied(false);
    setSelected(
      next.component === "clinic_results"
        ? next.page.clinics[0]?.slug || ""
        : next.component === "slots"
          ? next.selected
          : "",
    );
    if (next.component === "schedule_list") setDay(next.day);
    if (next.component === "clinic_link") setLinkLanguage(next.language);
  }
  async function run(operation: (signal: AbortSignal) => Promise<void>) {
    if (lock.current) return;
    lock.current = true;
    const control = new AbortController();
    request.current = control;
    setBusy(true);
    setError(null);
    try {
      await operation(control.signal);
    } catch (failure) {
      if (!control.signal.aborted)
        setError(
          failure instanceof AiUsageLimitedError ? "limited" : "unavailable",
        );
    } finally {
      if (!control.signal.aborted) {
        setBusy(false);
        lock.current = false;
      }
    }
  }
  function accept() {
    if (!view) return;
    if (view.component === "clinic_results") {
      const slug = selected;
      if (!view.page.clinics.some((c) => c.slug === slug)) return;
      void run(async (signal) => {
        const next = await client.chooseClinic(
          slug,
          signal,
          view.purpose === "clinic_link" ? view.language : undefined,
        );
        if (!signal.aborted) show(next);
      });
    }
    if (
      view.component === "slots" &&
      view.slots.some((s) => s.id === selected)
    ) {
      setView(null);
      onReviewBooking?.(view.clinic.slug, selected);
    }
    if (
      view.component === "schedule_list" &&
      view.clinicId === clinic?.clinicId &&
      /^\d{4}-\d{2}-\d{2}$/.test(day)
    ) {
      setView(null);
      setSchedule(day);
    }
    if (view.component === "clinic_link") {
      const clinic = view.clinic;
      void run(async (signal) => {
        const url = await client.verifyLink(clinic.slug, linkLanguage, signal);
        if (signal.aborted) return;
        await navigator.clipboard.writeText(url);
        if (!signal.aborted) setCopied(true);
      });
    }
  }
  const disclosure = config?.disclosure,
    gemini = disclosure?.providerName === "Google Gemini";
  const information =
    view &&
    [
      "field_prompt",
      "language_choice",
      "unsupported_medical",
      "access_boundary",
      "queue_guidance",
    ].includes(view.component)
      ? view.component
      : null;
  return (
    <section
      className="ai-assistant"
      aria-labelledby="ai-title"
      dir={language === "ar" ? "rtl" : "ltr"}
    >
      <header>
        <span className="eyebrow">Bookwell AI</span>
        <h2 id="ai-title">
          {t("Arrange it with Bookwell", "رتّبها مع Bookwell")}
        </h2>
        <p>
          {clinic
            ? clinic.name
            : t(
                "Booking suggestions you can edit. You decide what happens next.",
                "اقتراحات حجز يمكنك تعديلها. أنت تقرر الخطوة التالية.",
              )}
        </p>
      </header>
      {!config ? (
        <>
          <p>
            {t(
              "Booking help only, for adults. The assistant does not provide medical advice or confirm a booking without your final review.",
              "مساعدة في الحجز للبالغين فقط. لا يقدم المساعد نصائح طبية ولا يؤكد الحجز دون مراجعتك النهائية.",
            )}
          </p>
          <label className="ai-check">
            <input
              type="checkbox"
              checked={adult}
              onChange={(e) => setAdult(e.target.checked)}
            />
            {t("I am 18 or older", "عمري ١٨ عامًا أو أكثر")}
          </label>
          <button
            type="button"
            disabled={!adult || busy}
            onClick={() =>
              void run(async (signal) => {
                const next = await client.configuration(signal);
                if (!signal.aborted) setConfig(next);
              })
            }
          >
            {t("See provider and privacy", "عرض المزود والخصوصية")}
          </button>
        </>
      ) : (
        <>
          <details className="ai-privacy" open={!asked}>
            <summary>
              {t("AI provider", "مزود الذكاء الاصطناعي")}:{" "}
              {disclosure!.providerName}
            </summary>
            <strong>{disclosure!.providerName}</strong>
            <p>
              <bdi>{disclosure!.modelName}</bdi>
            </p>
            <p>
              {t(
                disclosure!.dataSummary,
                "تُرسل فقط خيارات العيادات العامة وإرشادات المنتج وطلب حجز مختزل محليًا. لا تُرسل رسالتك الأصلية أو بيانات المرضى أو معلومات الاتصال أو هوية الحساب.",
              )}
            </p>
            <p>
              {gemini
                ? t(
                    disclosure!.trainingSummary,
                    "قد تُستخدم المدخلات والمخرجات المجانية لتحسين منتجات Google ونماذجها، وقد يراجعها أشخاص.",
                  )
                : t(
                    disclosure!.retentionSummary,
                    "لا تحتفظ Groq بمحتوى الاستدلال افتراضيًا، لكنها قد تحتفظ به للتحقيق في الأعطال أو إساءة الاستخدام لمدة تصل إلى ٣٠ يومًا.",
                  )}
            </p>
            <details>
              <summary>{t("Provider and privacy", "المزود والخصوصية")}</summary>
              <p>
                {t(
                  disclosure!.retentionSummary,
                  gemini
                    ? "تعالج Google المدخلات والمخرجات وفق شروط الخدمة المجانية. لا ترسل معلومات شخصية أو حساسة."
                    : "لا تحتفظ Groq بمحتوى الاستدلال افتراضيًا، لكنها قد تحتفظ به للتحقيق في الأعطال أو إساءة الاستخدام لمدة تصل إلى ٣٠ يومًا.",
                )}
              </p>
              <p>
                {t(
                  disclosure!.trainingSummary,
                  gemini
                    ? "قد تُستخدم المدخلات والمخرجات المجانية لتحسين منتجات Google ونماذجها، وقد يراجعها أشخاص."
                    : "راجع سياسة بيانات Groq الحالية. لا نفترض إعدادات خاصة لحساب الخدمة.",
                )}
              </p>
              <p>
                {t(
                  disclosure!.processingSummary,
                  "تتم المعالجة على خوادم المزود. تواصل مع أحمد بشكل خاص لمناقشة وكيل أعمال خاص وفق نطاق مستقل.",
                )}
              </p>
              {[...disclosure!.policyUrls]
                .filter(permittedSource)
                .map((url) => (
                  <a key={url} href={url} target="_blank" rel="noreferrer">
                    {t("Provider policy", "سياسة المزود")}
                  </a>
                ))}
            </details>
            <a
              href={
                language === "ar"
                  ? "https://aladdinpop.com/ar/contact/"
                  : "https://aladdinpop.com/contact/"
              }
              target="_blank"
              rel="noreferrer"
            >
              {t("Discuss a private business agent", "ناقش وكيلًا خاصًا بعملك")}
            </a>
            <details>
              <summary>
                {t(
                  "Private assistant or feedback?",
                  "مساعد خاص أو اقتراح للتحسين؟",
                )}
              </summary>
              <p className="muted">
                {t(
                  "Clinic owner? Contact Ahmed to discuss a private AI assistant or supporting its development. This app currently uses the disclosed cloud providers; private hosting is a separate project. Ideas or bugs? Get in touch—your feedback helps improve Bookwell.",
                  "هل تدير عيادة؟ تواصل مع أحمد لمناقشة مساعد ذكاء اصطناعي خاص أو دعم تطويره. يستخدم هذا التطبيق حاليًا المزوّدين السحابيين الموضّحين؛ والاستضافة الخاصة مشروع مستقل. لديك فكرة أو بلاغ عن خلل؟ يسعدنا تواصلك لتحسين Bookwell.",
                )}
              </p>
            </details>
            <p className="muted">
              {t(
                "Google App Check verifies app or browser signals to protect usage. Account limits apply across IP and VPN changes.",
                "يتحقق Google App Check من إشارات التطبيق أو المتصفح لحماية الاستخدام. تسري حدود الحساب عبر تغييرات عنوان الشبكة وVPN.",
              )}
            </p>
          </details>
          {asked && (
            <p className="ai-asked" dir="auto">
              {asked}
            </p>
          )}
          {view && (
            <article
              className="ai-proposal"
              aria-label={t("AI suggestion", "اقتراح المساعد")}
            >
              {view.component === "clinic_results" && (
                <>
                  <h3>{t("Choose your clinic", "اختر عيادتك")}</h3>
                  <label>
                    {t("Clinic", "العيادة")}
                    <select
                      value={selected}
                      disabled={busy}
                      onChange={(e) => setSelected(e.target.value)}
                    >
                      {view.page.clinics.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {language === "ar" && c.nameAr ? c.nameAr : c.name}
                        </option>
                      ))}
                    </select>
                  </label>
                  {!view.page.clinics.length && (
                    <p>
                      {t(
                        "No published clinics are available.",
                        "لا توجد عيادات منشورة متاحة.",
                      )}
                    </p>
                  )}
                </>
              )}
              {view.component === "slots" && (
                <>
                  <h3>
                    {language === "ar" && view.clinic.profile.nameAr
                      ? view.clinic.profile.nameAr
                      : view.clinic.profile.name}
                  </h3>
                  <p>
                    {t(
                      "Suggested time. Edit it before accepting. Booking confirmation is a separate step.",
                      "وقت مقترح. عدّله قبل القبول. تأكيد الحجز خطوة مستقلة.",
                    )}
                  </p>
                  <SlotList
                    slots={view.slots.filter((s) => s.id === selected)}
                    language={language}
                    timeZone={view.clinic.timezone}
                  />
                  <details>
                    <summary>{t("Change time", "تغيير الوقت")}</summary>
                    <fieldset>
                      <legend>{t("Available times", "الأوقات المتاحة")}</legend>
                      {view.slots.map((s) => (
                        <label className="ai-check" key={s.id}>
                          <input
                            type="radio"
                            name="ai-slot"
                            value={s.id}
                            checked={selected === s.id}
                            onChange={() => setSelected(s.id)}
                          />
                          {new Intl.DateTimeFormat(language, {
                            timeZone: view.clinic.timezone,
                            dateStyle: "medium",
                            timeStyle: "short",
                          }).format(s.startsAt)}
                        </label>
                      ))}
                    </fieldset>
                  </details>
                  {!view.slots.length && (
                    <p>
                      {t(
                        "No times are currently available.",
                        "لا توجد أوقات متاحة حاليًا.",
                      )}
                    </p>
                  )}
                </>
              )}
              {view.component === "schedule_list" && (
                <>
                  <h3>
                    {t("Review your clinic schedule", "راجع جدول عيادتك")}
                  </h3>
                  <label>
                    {t("Day", "اليوم")}
                    <input
                      type="date"
                      value={day}
                      onChange={(e) => setDay(e.target.value)}
                      disabled={busy}
                    />
                  </label>
                  <p>
                    {t(
                      "This suggestion opens your authorized schedule after acceptance. It does not prepare a booking for another patient.",
                      "يفتح هذا الاقتراح جدولك المصرّح به بعد القبول. ولا يجهّز حجزًا لمريض آخر.",
                    )}
                  </p>
                </>
              )}
              {view.component === "clinic_link" && (
                <>
                  <h3>{t("Share this clinic", "شارك هذه العيادة")}</h3>
                  <p>
                    {language === "ar" && view.clinic.profile.nameAr
                      ? view.clinic.profile.nameAr
                      : view.clinic.profile.name}
                  </p>
                  <label>
                    {t("Link language", "لغة الرابط")}
                    <select
                      value={linkLanguage}
                      disabled={busy || copied}
                      onChange={(e) =>
                        setLinkLanguage(e.target.value as Language)
                      }
                    >
                      <option value="en">English</option>
                      <option value="ar">العربية</option>
                    </select>
                  </label>
                  <p className="ai-public-link" dir="ltr">
                    {clinicCampaignUrl(view.clinic.slug, linkLanguage)}
                  </p>
                  <p>
                    {t(
                      "The public profile is checked again before copying.",
                      "نتحقق من الملف العام مجددًا قبل النسخ.",
                    )}
                  </p>
                  {copied && (
                    <p role="status">
                      {t("Clinic link copied", "تم نسخ رابط العيادة")}
                    </p>
                  )}
                </>
              )}
              {view.component === "knowledge_answer" && (
                <>
                  <h3 dir="auto">{view.title}</h3>
                  <p dir="auto">{view.text}</p>
                  <a
                    href={view.citation.sourceUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {t("Read the source", "اقرأ المصدر")}
                  </a>
                </>
              )}
              {information && (
                <p>
                  {information === "language_choice"
                    ? t(
                        "Choose English or Arabic as the reply language, then send again.",
                        "اختر العربية أو الإنجليزية لغةً للرد ثم أرسل مجددًا.",
                      )
                    : information === "unsupported_medical"
                      ? t(
                          "This assistant helps with booking only. Use the clinic’s care channel for medical questions.",
                          "يساعد هذا المساعد في الحجز فقط. استخدم قناة الرعاية في العيادة للأسئلة الطبية.",
                        )
                      : information === "access_boundary"
                        ? t(
                            "The assistant cannot access patient names, notes or another clinic’s private records.",
                            "لا يصل المساعد إلى أسماء المرضى أو ملاحظاتهم أو سجلات عيادة أخرى الخاصة.",
                          )
                        : information === "queue_guidance"
                          ? t(
                              "A start time cannot be guaranteed. Check your current appointment queue screen.",
                              "لا يمكن ضمان وقت بدء محدد. راجع شاشة الانتظار الحالية لموعدك.",
                            )
                          : t(
                              "Choose a clinic, service or time to continue.",
                              "اختر العيادة أو الخدمة أو الوقت للمتابعة.",
                            )}
                </p>
              )}
              {[
                "clinic_results",
                "slots",
                "schedule_list",
                "clinic_link",
              ].includes(view.component) && (
                <div className="ai-actions">
                  <button
                    type="button"
                    disabled={
                      busy ||
                      copied ||
                      ((view.component === "clinic_results" ||
                        view.component === "slots") &&
                        !selected) ||
                      (view.component === "slots" && !onReviewBooking) ||
                      (view.component === "schedule_list" && !renderSchedule)
                    }
                    onClick={accept}
                  >
                    {view.component === "clinic_link"
                      ? t("Accept and copy link", "قبول ونسخ الرابط")
                      : t("Accept suggestion", "قبول الاقتراح")}
                  </button>
                  <button
                    type="button"
                    className="secondary"
                    disabled={busy}
                    onClick={() => setView(null)}
                  >
                    {t("Reject suggestion", "رفض الاقتراح")}
                  </button>
                </div>
              )}
            </article>
          )}
          {schedule && renderSchedule?.(schedule)}
          <form
            className="ai-composer"
            onSubmit={(e) => {
              e.preventDefault();
              const text = message.trim();
              if (text)
                void run(async (signal) => {
                  setView(null);
                  setAsked(text);
                  const next = await client.submit(
                    text,
                    reply || undefined,
                    config,
                    signal,
                  );
                  if (!signal.aborted) {
                    show(next);
                    setMessage("");
                  }
                });
            }}
          >
            <label>
              {t("Reply language", "لغة الرد")}
              <select
                value={reply}
                disabled={busy}
                onChange={(e) => setReply(e.target.value as Language | "")}
              >
                <option value="">{t("Auto", "تلقائي")}</option>
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </label>
            <label>
              {t("What do you need?", "ماذا تحتاج؟")}
              <textarea
                maxLength={1600}
                required
                value={message}
                disabled={busy}
                onChange={(e) => setMessage(e.target.value)}
                placeholder={t(
                  "Find clinics, review a booking, or ask about Bookwell.",
                  "ابحث عن عيادة أو راجع حجزًا أو اسأل عن Bookwell.",
                )}
              />
            </label>
            <button type="submit" disabled={busy || !message.trim()}>
              {busy ? t("Working…", "جارٍ التنفيذ…") : t("Send", "إرسال")}
            </button>
          </form>
        </>
      )}
      {error && (
        <p role="alert">
          {error === "limited"
            ? t(
                "AI usage limit reached. Try again later; you can keep booking directly. No automatic retry was made.",
                "تم بلوغ حد استخدام الذكاء الاصطناعي. حاول لاحقًا؛ يمكنك متابعة الحجز مباشرة. لم تتم إعادة الطلب تلقائيًا.",
              )
            : t(
                "The assistant is temporarily unavailable. Your booking screens remain available. No automatic retry was made.",
                "المساعد غير متاح مؤقتًا. يمكنك استخدام شاشات الحجز. لم تتم إعادة الطلب تلقائيًا.",
              )}
        </p>
      )}
    </section>
  );
}
