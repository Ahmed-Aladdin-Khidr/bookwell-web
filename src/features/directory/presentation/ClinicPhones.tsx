import type { Language } from "../../../core/i18n/messages";
import {
  publicClinicPhones,
  type PublicClinicContact,
} from "../domain/public-phones";
/** Owner-published clinic contact only; never a patient/staff account phone. */
export function ClinicPhones({
  profile,
  language,
}: {
  profile: PublicClinicContact;
  language: Language;
}) {
  return (
    <>
      {publicClinicPhones(profile).map((phone) => (
        <p className="clinic-phone" key={phone}>
          {language === "ar" ? "هاتف العيادة" : "Clinic phone"}:{" "}
          <a href={`tel:${phone.replace(/[ ().-]/g, "")}`}>
            <bdi>{phone}</bdi>
          </a>
        </p>
      ))}
    </>
  );
}
