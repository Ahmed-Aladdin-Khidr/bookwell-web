import { privateConfiguration } from "../../core/api/configuration";
import {
  AccountApi,
  AiProviderDisclosureFromJSON,
} from "@aladdin/bookwell-contract/client";
import validateDisclosure from "@aladdin/bookwell-contract/validators/ai-provider-disclosure";
import type {
  AiProviderDisclosure,
  ClinicMembership,
  DirectoryPage,
  PublicClinic,
  PublicSlot,
  PublicSlotPage,
} from "@aladdin/bookwell-contract/client";
import type { AuthGateway } from "../../core/auth/gateway";
import type { Language } from "../../core/i18n/messages";
import { isClinicSlug } from "../directory/routes";
export class AiUsageLimitedError extends Error {
  constructor() {
    super("ai_usage_limited");
  }
}
export type AiView =
  | {
      component: "clinic_results";
      page: DirectoryPage;
      purpose?: "clinic_link";
      language?: Language;
    }
  | {
      component: "slots";
      clinic: PublicClinic;
      slots: PublicSlot[];
      selected: string;
    }
  | { component: "schedule_list"; clinicId: number; day: string }
  | {
      component: "knowledge_answer";
      title: string;
      text: string;
      citation: { sourceUrl: string };
    }
  | { component: "clinic_link"; clinic: PublicClinic; language: Language }
  | { component: "field_prompt"; field: "clinic" | "service" | "time" }
  | {
      component:
        | "language_choice"
        | "unsupported_medical"
        | "access_boundary"
        | "queue_guidance";
    };
export type AiConfiguration = {
  disclosure: AiProviderDisclosure;
  disclosureDigest: string;
};
export interface AiClient {
  configuration: (signal: AbortSignal) => Promise<AiConfiguration>;
  submit: (
    message: string,
    replyLanguage: Language | undefined,
    config: AiConfiguration,
    signal: AbortSignal,
  ) => Promise<AiView>;
  chooseClinic: (
    slug: string,
    signal: AbortSignal,
    linkLanguage?: Language,
  ) => Promise<AiView>;
  verifyLink: (
    slug: string,
    language: Language,
    signal: AbortSignal,
  ) => Promise<string>;
}
export function clinicCampaignUrl(slug: string, language: Language) {
  if (!isClinicSlug(slug)) throw Error("invalid_clinic");
  return (
    "https://bookwell.aladdinpop.com" +
    (language === "ar" ? "/ar" : "") +
    "/go/" +
    slug +
    "/"
  );
}
export function permittedSource(url: string) {
  try {
    const u = new URL(url);
    return (
      u.protocol === "https:" &&
      !u.username &&
      !u.password &&
      ((u.origin === "https://github.com" &&
        u.pathname.startsWith("/Ahmed-Aladdin-Khidr/bookwell-app/blob/")) ||
        [
          "https://ai.google.dev/gemini-api/terms",
          "https://aistudio.google.com/docs/terms",
          "https://console.groq.com/docs/your-data",
        ].includes(u.href))
    );
  } catch {
    return false;
  }
}
export function hostedAiClient(
  auth: AuthGateway,
  uid: string,
  language: Language,
  readAttestation: () => Promise<string>,
  clinic?: ClinicMembership,
): AiClient {
  let selectedSlug = clinic?.slug;
  async function call(
    path: string,
    signal: AbortSignal,
    body?: unknown,
    attest = false,
  ) {
    if (
      !/^\/me\/ai\/(configuration|turns)$/.test(path) &&
      !/^\/directory\/clinic-[a-f0-9-]{36}(\/availability)?$/.test(path)
    )
      throw Error("invalid_ai_destination");
    const token = await auth.accessToken(uid);
    const attestation = attest ? await readAttestation() : null;
    const response = await fetch(
      "https://api.bookwell.aladdinpop.com/v1" + path,
      {
        method: body === undefined ? "GET" : "POST",
        credentials: "omit",
        redirect: "error",
        cache: "no-store",
        signal: AbortSignal.any([signal, AbortSignal.timeout(45000)]),
        headers: {
          "content-type": "application/json",
          authorization: "Bearer " + token,
          ...(attestation ? { "X-Firebase-AppCheck": attestation } : {}),
        },
        ...(body === undefined ? {} : { body: JSON.stringify(body) }),
      },
    );
    if (response.status === 429) throw new AiUsageLimitedError();
    if (!response.ok) throw Error("ai_temporarily_unavailable");
    return response.json();
  }
  return {
    configuration: async (signal) => {
      await new AccountApi(privateConfiguration(auth, uid)).createSession({
        signal,
      });
      const data = await call("/me/ai/configuration", signal, {
        adultConfirmed: true,
      });
      if (
        !validateDisclosure(data.disclosure) ||
        !/^[a-f0-9]{64}$/.test(data.disclosureDigest || "")
      )
        throw Error("invalid_ai_disclosure");
      return {
        disclosure: AiProviderDisclosureFromJSON(data.disclosure),
        disclosureDigest: data.disclosureDigest,
      };
    },
    async submit(message, replyLanguage, config, signal) {
      const data = await call(
        "/me/ai/turns",
        signal,
        {
          requestId: crypto.randomUUID(),
          message,
          role: clinic ? "clinic_assistant" : "patient_assistant",
          ...(clinic ? { clinicId: clinic.clinicId } : {}),
          ...(selectedSlug ? { selectedClinicSlug: selectedSlug } : {}),
          ...(replyLanguage ? { replyLanguage } : {}),
          uiLocale: language,
          disclosureDigest: config.disclosureDigest,
          adultConfirmed: true,
        },
        true,
      );
      if (
        data.disclosureDigest &&
        data.disclosureDigest !== config.disclosureDigest
      )
        throw Error("disclosure_changed");
      if (data.component === "appointment_review")
        return {
          component: "slots",
          clinic: data.clinic,
          slots: data.slots,
          selected: data.slot.id,
        };
      if (data.component === "slot_picker") {
        const c = await call("/directory/" + data.slug, signal);
        return {
          component: "slots",
          clinic: c,
          slots: data.page.slots,
          selected: data.page.slots[0]?.id || "",
        };
      }
      if (
        data.component === "schedule_list" &&
        data.clinicId !== clinic?.clinicId
      )
        throw Error("invalid_ai_scope");
      if (
        ![
          "clinic_results",
          "schedule_list",
          "knowledge_answer",
          "clinic_link",
          "field_prompt",
          "language_choice",
          "unsupported_medical",
          "access_boundary",
          "queue_guidance",
        ].includes(data.component)
      )
        throw Error("invalid_ai_response");
      if (
        data.component === "knowledge_answer" &&
        !permittedSource(data.citation?.sourceUrl)
      )
        throw Error("invalid_ai_source");
      return data as AiView;
    },
    async chooseClinic(slug, signal, linkLanguage) {
      if (!isClinicSlug(slug)) throw Error("invalid_clinic");
      const c = (await call("/directory/" + slug, signal)) as PublicClinic;
      selectedSlug = c.slug;
      if (linkLanguage)
        return { component: "clinic_link", clinic: c, language: linkLanguage };
      const page = (await call(
        "/directory/" + slug + "/availability",
        signal,
      )) as PublicSlotPage;
      return {
        component: "slots",
        clinic: c,
        slots: page.slots,
        selected: page.slots[0]?.id || "",
      };
    },
    async verifyLink(slug, linkLanguage, signal) {
      const url = clinicCampaignUrl(slug, linkLanguage);
      const c = await call("/directory/" + slug, signal);
      if (c.slug !== slug) throw Error("clinic_changed");
      return url;
    },
  };
}
