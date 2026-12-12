import { useState } from "react";
import type { Language } from "../i18n/messages";
import {
  analyticsAllowed,
  setAnalyticsPreference,
  privacySignalDetected,
  usage,
} from "./browser";
export function UsagePreferences({ language }: { language: Language }) {
  const [enabled, setEnabled] = useState(analyticsAllowed),
    [failed, setFailed] = useState(false);
  const ar = language === "ar",
    privateBrowser = privacySignalDetected();
  return (
    <details className="usage-preferences">
      <summary>{ar ? "خصوصية الاستخدام" : "Usage privacy"}</summary>
      <label>
        <input
          type="checkbox"
          checked={enabled && !privateBrowser}
          disabled={privateBrowser}
          onChange={(event) => {
            const next = event.target.checked;
            try {
              setAnalyticsPreference(next);
              setEnabled(next);
              setFailed(false);
              if (!next) usage.clear();
            } catch {
              setEnabled(false);
              usage.clear();
              setFailed(true);
            }
          }}
        />
        <span>
          {ar ? "مشاركة إحصاءات الاستخدام" : "Share usage statistics"}
        </span>
      </label>
      <p>
        {ar
          ? "نقيس الشاشات والإجراءات لتحسين Bookwell. نستبعد تفاصيل النماذج ومعلومات العيادة."
          : "We measure screens and actions to improve Bookwell. Form details and clinic information are excluded."}
      </p>
      {privateBrowser && (
        <p>
          {ar
            ? "إشارة الخصوصية في متصفحك توقف التتبع."
            : "Your browser privacy signal disables tracking."}
        </p>
      )}
      {failed && (
        <p role="status">
          {ar
            ? "تعذر حفظ التفضيل. التتبع متوقف."
            : "This preference could not be saved. Tracking is off."}
        </p>
      )}
    </details>
  );
}
