import {
  additionalClinicPhones,
  publicClinicPhones,
  normalizePublicPhone,
} from "../domain/public-phones";
export { normalizePublicPhone } from "../domain/public-phones";
import { useUsageScreen } from "../../../core/analytics/use-screen";
import { startUsageAction, safeOutcome } from "../../../core/analytics/actions";
import { useEffect, useRef, useState } from "react";
import type {
  DirectoryProfile,
  DirectoryUpdate,
} from "@aladdin/bookwell-contract/client";
import validateUpdate from "@aladdin/bookwell-contract/validators/directory-update";
import type { Language } from "../../../core/i18n/messages";
import type { DirectoryOwnerGateway } from "../data/owner-gateway";
import { appPath } from "../routes";
import { ownerCopy } from "./owner-messages";
export const emptyPublicProfile = (): DirectoryProfile => ({
  name: "",
  nameAr: "",
  specialty: "",
  specialtyAr: "",
  location: "",
  locationAr: "",
  description: "",
  descriptionAr: "",
  publicPhone: "",
  publicEmail: "",
});

export function OwnerDirectoryPanel({
  clinicId,
  clinicName,
  slug,
  language,
  client,
}: {
  clinicId: number;
  clinicName: string;
  slug: string;
  language: Language;
  client: DirectoryOwnerGateway;
}) {
  useUsageScreen("clinic_publication");
  const t = ownerCopy[language];
  const [extraPhones, setExtraPhones] = useState<string[]>([]);
  const [draft, setDraft] = useState(emptyPublicProfile),
    [published, setPublished] = useState(false),
    [loading, setLoading] = useState(true),
    [failed, setFailed] = useState(false),
    [attempt, setAttempt] = useState(0),
    [busy, setBusy] = useState(false),
    [consent, setConsent] = useState(false),
    [confirm, setConfirm] = useState(false),
    [feedback, setFeedback] = useState<
      "savedPublic" | "savedPrivate" | "withdrawn" | "error" | "invalid" | null
    >(null);
  const request = useRef<AbortController | null>(null),
    lock = useRef(false),
    form = useRef<HTMLFormElement | null>(null);
  useEffect(() => {
    const controller = new AbortController();
    request.current = controller;
    setLoading(true);
    setFailed(false);
    setFeedback(null);
    setConsent(false);
    setConfirm(false);
    void client
      .load(clinicId, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) {
          setDraft(result.profile ?? emptyPublicProfile());
          setExtraPhones(
            Array.from(result.profile?.additionalPublicPhones ?? []),
          );
          setPublished(result.published);
        }
      })
      .catch(() => {
        if (!controller.signal.aborted) setFailed(true);
      })
      .finally(() => {
        if (!controller.signal.aborted) setLoading(false);
      });
    return () => {
      controller.abort();
      request.current?.abort();
    };
  }, [client, clinicId, attempt]);
  async function save(kind: "publish" | "private" | "withdraw") {
    if (lock.current) return;
    const finish = startUsageAction(
      "clinic_publication",
      kind === "publish"
        ? "publish_clinic"
        : kind === "private"
          ? "save_private_profile"
          : "withdraw_clinic",
    );
    if (kind !== "withdraw" && !form.current?.reportValidity()) {
      finish("validation");
      return;
    }
    if (kind === "publish" && !consent) {
      finish("validation");
      return;
    }
    if (
      kind !== "withdraw" &&
      extraPhones
        .map(normalizePublicPhone)
        .some(
          (phone) =>
            phone !== "" && !/^(?=.*[0-9])[0-9+() .-]{1,30}$/.test(phone),
        )
    ) {
      setFeedback("invalid");
      finish("validation");
      return;
    }
    const profile = {
      ...Object.fromEntries(
        Object.entries(draft)
          .filter(([key]) => key !== "additionalPublicPhones")
          .map(([k, v]) => [
            k,
            Array.isArray(v)
              ? v
              : k === "publicPhone"
                ? normalizePublicPhone(v)
                : v.trim(),
          ]),
      ),
      additionalPublicPhones: new Set(
        additionalClinicPhones(draft.publicPhone, extraPhones),
      ),
    } as DirectoryProfile;
    const input: DirectoryUpdate =
      kind === "withdraw"
        ? { published: false }
        : kind === "publish"
          ? { published: true, profile, confirmPublic: true }
          : { published: false, profile };
    if (
      !validateUpdate({
        ...input,
        ...(input.profile
          ? {
              profile: {
                ...input.profile,
                additionalPublicPhones: Array.from(
                  input.profile.additionalPublicPhones ?? [],
                ),
              },
            }
          : {}),
      })
    ) {
      finish("validation");
      setFeedback("invalid");
      return;
    }
    lock.current = true;
    setBusy(true);
    setFeedback(null);
    const controller = new AbortController();
    request.current = controller;
    try {
      const result = await client.save(clinicId, input, controller.signal);
      if (!controller.signal.aborted) {
        finish("success");
        setPublished(result.published);
        if (input.profile) {
          setDraft(result.profile ?? input.profile);
          setExtraPhones(
            Array.from(
              (result.profile ?? input.profile).additionalPublicPhones ?? [],
            ),
          );
        }
        setConsent(false);
        setConfirm(false);
        setFeedback(
          kind === "withdraw"
            ? "withdrawn"
            : result.published
              ? "savedPublic"
              : "savedPrivate",
        );
      }
    } catch (error) {
      finish(controller.signal.aborted ? "cancelled" : safeOutcome(error));
      if (!controller.signal.aborted) setFeedback("error");
    } finally {
      lock.current = false;
      if (!controller.signal.aborted) setBusy(false);
    }
  }
  function field(
    key: Exclude<keyof DirectoryProfile, "additionalPublicPhones">,
    label: string,
    options: { required?: boolean; max: number; type?: string; area?: boolean },
  ) {
    const props = {
      id: `public-${clinicId}-${key}`,
      name: key,
      value: draft[key],
      disabled: busy,
      maxLength: options.max,
      required: options.required,
      onChange: (
        e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement>,
      ) => {
        setDraft((current) => ({ ...current, [key]: e.target.value }));
        setConsent(false);
        setFeedback(null);
      },
      autoComplete: "off",
      dir: key === "publicPhone" || key === "publicEmail" ? "ltr" : "auto",
    };
    return (
      <div className="public-profile-field" key={key}>
        <label htmlFor={props.id}>{label}</label>
        {options.area ? (
          <textarea {...props} rows={3} />
        ) : (
          <input
            {...props}
            type={options.type ?? "text"}
            minLength={options.required ? 2 : undefined}
          />
        )}
      </div>
    );
  }
  if (loading) return <p role="status">{t.loading}</p>;
  if (failed)
    return (
      <div>
        <p role="alert">{t.loadError}</p>
        <button
          type="button"
          className="secondary"
          onClick={() => setAttempt((n) => n + 1)}
        >
          {t.retry}
        </button>
      </div>
    );
  return (
    <section
      className="owner-directory"
      aria-labelledby={`public-${clinicId}-title`}
      aria-busy={busy}
    >
      <h4 id={`public-${clinicId}-title`}>{t.title}</h4>
      <p>{t.lead}</p>
      <p className="publication-state">{published ? t.published : t.private}</p>
      {published && (
        <a href={appPath(language, `clinics/${encodeURIComponent(slug)}/`)}>
          {t.view}
        </a>
      )}
      <form
        ref={form}
        aria-label={`${t.title}: ${clinicName}`}
        onSubmit={(event) => {
          event.preventDefault();
          void save("publish");
        }}
      >
        {field("name", t.name, { required: true, max: 100 })}
        {field("specialty", t.specialty, { required: true, max: 80 })}
        {field("location", t.location, { required: true, max: 160 })}
        {field("description", t.description, { max: 1200, area: true })}
        {field("publicPhone", t.publicPhone, { max: 30, type: "tel" })}
        <p className="hint">{t.phoneHelp}</p>
        <fieldset className="clinic-extra-phones">
          <legend>
            {language === "ar"
              ? "أرقام عامة إضافية للعيادة"
              : "Additional public clinic numbers"}
          </legend>
          {extraPhones.map((phone, index) => (
            <div className="public-profile-field" key={index}>
              <label htmlFor={`public-extra-${clinicId}-${index}`}>
                {language === "ar"
                  ? "هاتف إضافي للعيادة"
                  : "Additional clinic phone"}{" "}
                {index + 1}
              </label>
              <input
                id={`public-extra-${clinicId}-${index}`}
                type="tel"
                dir="ltr"
                maxLength={30}
                value={phone}
                disabled={busy}
                onChange={(e) => {
                  setExtraPhones((old) =>
                    old.map((value, i) =>
                      i === index ? e.target.value : value,
                    ),
                  );
                  setConsent(false);
                  setFeedback(null);
                }}
              />
              <button
                type="button"
                className="secondary"
                disabled={busy}
                onClick={() => {
                  setExtraPhones((old) => old.filter((_, i) => i !== index));
                  setConsent(false);
                  setFeedback(null);
                }}
              >
                {language === "ar" ? "حذف الهاتف" : "Remove phone"} {index + 1}
              </button>
            </div>
          ))}
          <button
            type="button"
            className="secondary"
            disabled={busy || extraPhones.length >= 4}
            onClick={() => {
              setExtraPhones((old) => [...old, ""]);
              setConsent(false);
            }}
          >
            {language === "ar" ? "إضافة رقم آخر" : "Add another number"}
          </button>
          <p className="hint">
            {language === "ar"
              ? "رقم أساسي وأربعة أرقام إضافية كحد أقصى. تُعرض للمرضى عند النشر."
              : "One primary and up to four additional numbers. Patients see them when you publish."}
          </p>
        </fieldset>
        {field("publicEmail", t.publicEmail, { max: 254, type: "email" })}
        <details>
          <summary>{t.translations}</summary>
          {field("nameAr", t.nameAr, { max: 100 })}
          {field("specialtyAr", t.specialtyAr, { max: 80 })}
          {field("locationAr", t.locationAr, { max: 160 })}
          {field("descriptionAr", t.descriptionAr, { max: 1200, area: true })}
        </details>
        <section className="publication-preview" aria-label={t.preview}>
          <h5>{t.preview}</h5>
          {draft.name.trim() &&
          draft.specialty.trim() &&
          draft.location.trim() ? (
            <>
              <strong>
                {language === "ar" && draft.nameAr ? draft.nameAr : draft.name}
              </strong>
              <p>
                {language === "ar" && draft.specialtyAr
                  ? draft.specialtyAr
                  : draft.specialty}
              </p>
              <p>
                {language === "ar" && draft.locationAr
                  ? draft.locationAr
                  : draft.location}
              </p>
              {publicClinicPhones({
                ...draft,
                additionalPublicPhones: extraPhones,
              }).map((phone) => (
                <p key={phone}>
                  <bdi>{phone}</bdi>
                </p>
              ))}
              {draft.publicEmail && (
                <p>
                  <bdi>{draft.publicEmail}</bdi>
                </p>
              )}
            </>
          ) : (
            <p>{t.previewHelp}</p>
          )}
        </section>
        <label className="publication-consent">
          <input
            type="checkbox"
            checked={consent}
            disabled={busy}
            onChange={(e) => setConsent(e.target.checked)}
          />
          <span>{t.consent}</span>
        </label>
        <button type="submit" disabled={busy || !consent}>
          {busy ? t.busy : published ? t.update : t.publish}
        </button>
        {!published && (
          <button
            className="secondary"
            type="button"
            disabled={busy}
            onClick={() => void save("private")}
          >
            {t.savePrivate}
          </button>
        )}
      </form>
      {published && (
        <button
          type="button"
          className="text-button"
          disabled={busy}
          onClick={() => setConfirm(true)}
        >
          {t.withdraw}
        </button>
      )}
      {confirm && (
        <div
          className="publication-confirm"
          role="group"
          aria-label={t.confirmTitle}
        >
          <h5>{t.confirmTitle}</h5>
          <p>{t.confirmBody}</p>
          <button
            type="button"
            disabled={busy}
            onClick={() => void save("withdraw")}
          >
            {t.confirm}
          </button>
          <button
            type="button"
            className="secondary"
            disabled={busy}
            onClick={() => setConfirm(false)}
          >
            {t.cancel}
          </button>
        </div>
      )}
      {feedback && (
        <p
          role={
            feedback === "error" || feedback === "invalid" ? "alert" : "status"
          }
        >
          {t[feedback]}
        </p>
      )}
    </section>
  );
}
