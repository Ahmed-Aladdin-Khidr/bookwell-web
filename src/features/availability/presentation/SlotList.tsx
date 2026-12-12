import type {
  ManagedSlot,
  PublicSlot,
} from "@aladdin/bookwell-contract/client";
import type { ReactNode } from "react";
import type { Language } from "../../../core/i18n/messages";
import { availabilityCopy } from "./messages";
import { formatSlotTime } from "./format-slot";
export function SlotList({
  slots,
  language,
  timeZone,
  action,
  publicAction,
}: {
  slots: (PublicSlot | ManagedSlot)[];
  language: Language;
  timeZone: string;
  action?: (slot: ManagedSlot) => ReactNode;
  publicAction?: (slot: PublicSlot) => ReactNode;
}) {
  const t = availabilityCopy[language];
  return (
    <ul className="slot-list">
      {slots.map((slot) => (
        <li key={slot.id} className="slot-card">
          <div className="slot-card-top">
            <strong>
              {language === "ar" && slot.publicNameAr
                ? slot.publicNameAr
                : slot.publicName}
            </strong>
            <span className="slot-kind">{t[slot.kind]}</span>
          </div>
          <time dateTime={new Date(slot.startsAt).toISOString()}>
            {formatSlotTime(slot.startsAt, timeZone, language)}
          </time>
          <time dateTime={new Date(slot.endsAt).toISOString()}>
            {formatSlotTime(slot.endsAt, timeZone, language)}
          </time>
          {!("status" in slot) && publicAction?.(slot)}
          {"status" in slot && (
            <div className="slot-card-bottom">
              <span className={`slot-status slot-${slot.status}`}>
                {t[slot.status]}
              </span>
              {action?.(slot)}
            </div>
          )}
        </li>
      ))}
    </ul>
  );
}
