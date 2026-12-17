import { useUsageScreen } from "../../core/analytics/use-screen";
import { useEffect, useMemo, useRef, useState } from "react";
import type {
  ClinicMembership,
  InvitationPreview,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import type { Language } from "../../core/i18n/messages";
import { invitationGateway, type InvitationGateway } from "./gateway";
const copy = {
  en: {
    title: "Your clinic invitation",
    loading: "Checking your invitation…",
    role: "Your role",
    practitioner: "Practitioner",
    receptionist: "Office assistant",
    expires: "Invitation expires",
    join: "Join this clinic",
    busy: "Joining…",
    cancel: "Dismiss invitation",
    retry: "Try again",
    error:
      "This invitation could not be opened. Check that you’re signed in with the invited email, or ask the clinic owner for a new link.",
    acceptError:
      "We couldn’t confirm joining. Try again to check the result safely.",
    notice:
      "Joining gives you staff access to this clinic. Review the clinic name and role before continuing.",
    accepted: "You already joined this clinic.",
    continue: "Continue to your clinics",
  },
  ar: {
    title: "دعوتك للعيادة",
    loading: "جارٍ التحقق من دعوتك…",
    role: "دورك",
    practitioner: "ممارس صحي",
    receptionist: "مساعد مكتب العيادة",
    expires: "تنتهي الدعوة",
    join: "الانضمام لهذه العيادة",
    busy: "جارٍ الانضمام…",
    cancel: "تجاهل الدعوة",
    retry: "حاول مرة أخرى",
    error:
      "تعذر فتح الدعوة. تأكد من تسجيل الدخول بالبريد المدعو أو اطلب رابطًا جديدًا من مالك العيادة.",
    acceptError: "تعذر تأكيد الانضمام. حاول مرة أخرى للتحقق من النتيجة بأمان.",
    notice:
      "سيمنحك الانضمام وصول الموظفين لهذه العيادة. راجع اسم العيادة والدور قبل المتابعة.",
    accepted: "لقد انضممت لهذه العيادة بالفعل.",
    continue: "المتابعة إلى عياداتك",
  },
};
export function InvitationPanel({
  auth,
  uid,
  language,
  token,
  onJoined,
  onDismiss,
  client: supplied,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  token: string;
  onJoined: (clinic?: ClinicMembership) => void;
  onDismiss: () => void;
  client?: InvitationGateway;
}) {
  useUsageScreen("staff_join");
  const client = useMemo(
    () => supplied ?? invitationGateway(auth, uid),
    [supplied, auth, uid],
  );
  const [preview, setPreview] = useState<InvitationPreview | null>(null),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false),
    [acceptFailed, setAcceptFailed] = useState(false);
  const request = useRef<AbortController | null>(null),
    locked = useRef(false);
  const t = copy[language];
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setPreview(null);
    setFailed(false);
    setAcceptFailed(false);
    void client
      .preview(token, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setPreview(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [client, token, attempt]);
  async function join() {
    if (locked.current || !preview) return;
    locked.current = true;
    setBusy(true);
    setAcceptFailed(false);
    const controller = new AbortController();
    request.current = controller;
    try {
      const clinic = await client.accept(token, controller.signal);
      if (!controller.signal.aborted) onJoined(clinic);
    } catch {
      if (!controller.signal.aborted) setAcceptFailed(true);
    } finally {
      if (!controller.signal.aborted) {
        locked.current = false;
        setBusy(false);
      }
    }
  }
  return (
    <section className="invitation-panel" aria-label={t.title} aria-busy={busy}>
      <h3>{t.title}</h3>
      {failed ? (
        <>
          <p role="alert">{t.error}</p>
          <button
            type="button"
            className="secondary"
            onClick={() => setAttempt((n) => n + 1)}
          >
            {t.retry}
          </button>
        </>
      ) : !preview ? (
        <p role="status">{t.loading}</p>
      ) : (
        <>
          <h4>{preview.clinicName}</h4>
          <p>
            {t.role}: {t[preview.role]}
          </p>
          <p>
            {t.expires}:{" "}
            <bdi>
              {new Intl.DateTimeFormat(language, {
                dateStyle: "medium",
                timeStyle: "short",
              }).format(preview.expiresAt)}
            </bdi>
          </p>
          {preview.status === "accepted" ? (
            <>
              <p role="status">{t.accepted}</p>
              <button type="button" onClick={() => onJoined()}>
                {t.continue}
              </button>
            </>
          ) : (
            <>
              <p>{t.notice}</p>
              <button type="button" disabled={busy} onClick={() => void join()}>
                {busy ? t.busy : t.join}
              </button>
            </>
          )}
          {acceptFailed && <p role="alert">{t.acceptError}</p>}
        </>
      )}
      <button
        type="button"
        className="text-button"
        disabled={busy}
        onClick={onDismiss}
      >
        {t.cancel}
      </button>
    </section>
  );
}
