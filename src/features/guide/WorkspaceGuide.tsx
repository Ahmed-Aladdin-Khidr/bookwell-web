import { useEffect, useRef, useState } from "react";
import { recordUsage } from "../../core/analytics/actions";
import type { Language } from "../../core/i18n/messages";
import "./guide.css";

const preference = "bookwell.workspaceGuide.v1";
const steps = [
  {
    target: "clinics",
    en: "Find your clinic",
    ar: "ابحث عن عيادتك",
    body: "Browse clinics and their published appointment times. You choose a time before confirming a booking.",
    bodyAr: "تصفح العيادات ومواعيدها المنشورة. اختر الوقت قبل تأكيد الحجز.",
  },
  {
    target: "appointments",
    en: "Keep track of appointments",
    ar: "تابع مواعيدك",
    body: "Review your bookings and follow your place in the queue. Request arrival verification when you reach the clinic; reception confirms your physical check-in.",
    bodyAr:
      "راجع حجوزاتك وتابع دورك في الانتظار. اطلب التحقق من حضورك عند وصولك؛ يؤكد الاستقبال حضورك الفعلي.",
  },
  {
    target: "notifications",
    en: "See your updates",
    ar: "اطلع على التحديثات",
    body: "Open your private inbox for appointment updates. Opening an update does not mark it read; you decide when to acknowledge it.",
    bodyAr:
      "افتح صندوقك الخاص لتحديثات المواعيد. فتح التحديث لا يحدده كمقروء؛ أنت تقرر متى تحدده.",
  },
  {
    target: "account",
    en: "Manage your workspace",
    ar: "أدر مساحة عملك",
    body: "Keep your profile up to date. Clinic owners and staff see clinic tools according to their current permissions. This guide never creates or changes a booking.",
    bodyAr:
      "حدّث ملفك الشخصي. تظهر أدوات العيادة للمالك والموظفين حسب صلاحياتهم الحالية. هذا الدليل لا ينشئ حجزًا ولا يغيره.",
  },
] as const;
function previouslySeen() {
  try {
    return localStorage.getItem(preference) === "seen";
  } catch {
    return true;
  }
}
export function WorkspaceGuide({ language }: { language: Language }) {
  const [index, setIndex] = useState<number | null>(() =>
    previouslySeen() ? null : 0,
  );
  const panel = useRef<HTMLElement>(null);
  const replay = useRef<HTMLButtonElement>(null);
  const recorded = useRef<number | null>(null);
  const ar = language === "ar";
  const step = index === null ? null : steps[index];
  useEffect(() => {
    if (index === null) {
      recorded.current = null;
      return;
    }
    if (recorded.current !== index) {
      if (recorded.current === null)
        recordUsage("tutorial_start", "profile", { action: "tutorial" });
      recordUsage("tutorial_step", "profile", {
        action: "tutorial",
        step: index + 1,
      });
      recorded.current = index;
    }
    const target = document.querySelector<HTMLElement>(
      `[data-guide="${steps[index].target}"]`,
    );
    target?.classList.add("guide-highlight");
    panel.current?.focus({ preventScroll: true });
    target?.scrollIntoView?.({ block: "nearest", behavior: "instant" });
    return () => target?.classList.remove("guide-highlight");
  }, [index]);
  function finish(completed: boolean) {
    recordUsage(completed ? "tutorial_complete" : "tutorial_skip", "profile", {
      action: "tutorial",
      step: (index ?? 0) + 1,
    });
    try {
      localStorage.setItem(preference, "seen");
    } catch {
      /* guide remains optional */
    }
    setIndex(null);
    replay.current?.focus();
  }
  return (
    <>
      <button
        ref={replay}
        className="secondary"
        type="button"
        aria-expanded={step !== null}
        aria-controls={step ? "workspace-guide" : undefined}
        onClick={() => setIndex(0)}
      >
        {ar ? "دليل الاستخدام" : "Show me around"}
      </button>
      {step && (
        <aside
          id="workspace-guide"
          ref={panel}
          tabIndex={-1}
          className="workspace-guide"
          aria-labelledby="guide-title"
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              event.stopPropagation();
              finish(false);
            }
          }}
        >
          <p className="guide-progress" aria-live="polite">
            {ar ? "دليل مساحة العمل" : "Workspace guide"} ·{" "}
            <bdi dir="ltr">
              {(index ?? 0) + 1} / {steps.length}
            </bdi>
          </p>
          <h2 id="guide-title">{ar ? step.ar : step.en}</h2>
          <p>{ar ? step.bodyAr : step.body}</p>
          <details className="guide-preview">
            <summary>
              {ar ? "عرض مثال لمساحة العمل" : "Preview the workspace"}
            </summary>
            <figure>
              <img
                src={`${import.meta.env.BASE_URL}guide/workspace-${language}.webp`}
                width="720"
                height="525"
                loading="lazy"
                decoding="async"
                alt={
                  ar
                    ? "مثال لمساحة Bookwell مع شريط التنقل وعيادة نموذجية"
                    : "Example Bookwell workspace with navigation and a sample clinic"
                }
              />
              <figcaption>
                {ar
                  ? "صورة توضيحية ببيانات نموذجية، وليست سجلات عيادتك."
                  : "Illustration with sample data, separate from your clinic records."}
              </figcaption>
            </figure>
          </details>
          <div className="guide-controls">
            <button
              className="text-button"
              type="button"
              onClick={() => finish(false)}
            >
              {ar ? "تخطي الدليل" : "Skip guide"}
            </button>
            <button
              className="secondary"
              type="button"
              disabled={index === 0}
              onClick={() => setIndex((value) => Math.max(0, (value ?? 0) - 1))}
            >
              {ar ? "السابق" : "Back"}
            </button>
            <button
              type="button"
              onClick={() =>
                index === steps.length - 1
                  ? finish(true)
                  : setIndex((value) => (value ?? 0) + 1)
              }
            >
              {index === steps.length - 1
                ? ar
                  ? "تم"
                  : "Done"
                : ar
                  ? "التالي"
                  : "Next"}
            </button>
          </div>
        </aside>
      )}
    </>
  );
}
