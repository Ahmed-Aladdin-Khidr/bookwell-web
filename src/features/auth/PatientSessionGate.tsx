import { useEffect, useState, type ReactNode } from "react";
import { AccountApi } from "@aladdin/bookwell-contract/client";
import { privateConfiguration } from "../../core/api/configuration";
import type { AuthGateway } from "../../core/auth/gateway";
import type { Language } from "../../core/i18n/messages";
/** Use the existing account/session contract before a fresh patient account loads private screens. */
export function PatientSessionGate({
  auth,
  uid,
  language,
  required = true,
  children,
}: {
  auth: AuthGateway;
  uid: string;
  language: Language;
  children: ReactNode;
  required?: boolean;
}) {
  const [readyUid, setReadyUid] = useState<string | null>(
      required ? null : uid,
    ),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (!required) return;
    const control = new AbortController();
    setReadyUid(null);
    setFailed(false);
    void new AccountApi(privateConfiguration(auth, uid))
      .createSession({ signal: control.signal })
      .then(() => {
        if (!control.signal.aborted) setReadyUid(uid);
      })
      .catch(() => {
        if (!control.signal.aborted) setFailed(true);
      });
    return () => control.abort();
  }, [auth, uid, attempt, required]);
  if (!required || readyUid === uid) return children;
  const ar = language === "ar";
  return (
    <div role="status">
      {failed ? (
        <>
          <p>
            {ar
              ? "تعذر تجهيز حسابك. حاول مجددًا."
              : "Your account could not be prepared. Try again."}
          </p>
          <button type="button" onClick={() => setAttempt((n) => n + 1)}>
            {ar ? "حاول مجددًا" : "Try again"}
          </button>
        </>
      ) : (
        <p>{ar ? "جارٍ تجهيز حسابك…" : "Preparing your account…"}</p>
      )}
    </div>
  );
}
