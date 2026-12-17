import { useId, useState } from "react";
import type { Language } from "../../core/i18n/messages";
import {
  patientContact,
  type ContactError,
  type PatientContact,
} from "./contact";
export function contactError(error: ContactError, language: Language): string {
  const copy = {
    name_required: ["Enter your name.", "أدخل اسمك."],
    name_too_long: [
      "Use no more than 100 characters for your name.",
      "استخدم ١٠٠ حرف على الأكثر للاسم.",
    ],
    phone_required: ["Enter your contact phone.", "أدخل رقم تواصلك."],
    invalid_phone: [
      "Include the country code, for example +12025550100.",
      "أدخل رمز الدولة، مثل ‎+12025550100.",
    ],
  };
  return copy[error][language === "ar" ? 1 : 0];
}
export function ContactFields({
  language,
  value,
  onChange,
  disabled = false,
}: {
  language: Language;
  value: { name: string; phone: string };
  onChange: (value: { name: string; phone: string }) => void;
  disabled?: boolean;
}) {
  const id = useId(),
    ar = language === "ar";
  return (
    <div className="patient-contact-fields">
      <label htmlFor={`${id}-phone`}>
        {ar ? "الهاتف · مطلوب" : "Phone · required"}
        <input
          id={`${id}-phone`}
          type="tel"
          dir="ltr"
          autoComplete="tel"
          required
          disabled={disabled}
          value={value.phone}
          maxLength={40}
          placeholder="+20 …"
          onChange={(event) =>
            onChange({ ...value, phone: event.target.value })
          }
        />
      </label>
      <label htmlFor={`${id}-name`}>
        {ar ? "الاسم · مطلوب" : "Name · required"}
        <input
          id={`${id}-name`}
          autoComplete="name"
          required
          disabled={disabled}
          value={value.name}
          maxLength={100}
          onChange={(event) => onChange({ ...value, name: event.target.value })}
        />
      </label>
    </div>
  );
}
export function PatientContactPrompt({
  language,
  onContinue,
}: {
  language: Language;
  onContinue: (contact: PatientContact) => void;
}) {
  const [value, setValue] = useState({ name: "", phone: "" });
  const [error, setError] = useState<ContactError | null>(null),
    ar = language === "ar";
  return (
    <section className="patient-ai-card">
      <h2>{ar ? "قبل متابعة طلبك" : "Before your request"}</h2>
      <form
        noValidate
        onSubmit={(event) => {
          event.preventDefault();
          const result = patientContact(value);
          if (result.error) setError(result.error);
          else onContinue(result.contact);
        }}
      >
        <ContactFields
          language={language}
          value={value}
          onChange={(next) => {
            setValue(next);
            setError(null);
          }}
        />
        <p className="hint">
          {ar
            ? "للحجز مع العيادة فقط. لا تُرسل هذه الحقول إلى مزوّد الذكاء الاصطناعي. لا تحقق برسالة نصية في الوصول المبكر."
            : "For clinic booking only. These fields are never sent to the AI provider. No SMS verification in early access."}
        </p>
        {error && <p role="alert">{contactError(error, language)}</p>}
        <button className="primary" type="submit">
          {ar ? "تابع مع المساعد" : "Continue to assistant"}
        </button>
      </form>
    </section>
  );
}
