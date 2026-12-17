# Bookwell React web app

The React client owns account, clinic, appointment, reception, queue and scheduled-video screens with EN/AR and RTL. WordPress owns public marketing. Network operations consume reviewed generated SDK clients; identity changes cancel private work and clear user-scoped state.

## AI-assisted booking
Bookwell adds an AI Assistant to the patient booking journey on web and native mobile. Ask for help, review an editable suggestion, then choose Accept or Reject before the normal booking confirmation. Provider/model and privacy details appear before sending. CTAs follow the UI language; required booking name and phone remain outside AI prompts and analytics.

Clinic owners invite their team with expiring, revocable email-bound invitations. Authorized office assistants can find bookings by phone, confirm ahead or at arrival, enter manual appointments/walk-ins and manage the clinic queue. Patients reserve their selected time immediately. Published clinic links and owner-selected contact numbers help campaign visitors reach the right clinic.

**What’s next?** Staff booking for patients through the AI Assistant. That AI workflow is planned for release two; manual staff booking is available in release one.

## Try Bookwell

[Website](https://bookwell.aladdinpop.com/) · [Web app / PWA](https://app.bookwell.aladdinpop.com/app/) · [Android downloads](https://bookwell.aladdinpop.com/downloads/) · [Arabic](https://bookwell.aladdinpop.com/ar/) · [Portfolio case study](https://aladdinpop.com/projects/bookwell-clinic-platform/)

Free early access supports clinic appointments, staff roles, reception check-in, private live queues, scheduled video consultations and notifications in English and Arabic. Public listings require explicit clinic publication. Patients see their own records and anonymous queue counts; they do not browse other patients’ details.

The signed native Android MVP is available as an APK. iPhone/iPad public access uses the installable web app. Native iOS development builds are not an App Store or TestFlight release. Push delivery depends on platform support, permission and browser/OS conditions; it is not guaranteed on every device. Scheduled WebRTC connectivity depends on the participants’ networks; no video recording or guaranteed TURN relay is promised.

Calendly and on-demand consultations are preserved in separate development branches and excluded from this MVP. Each later feature needs its own reviewed PR, acceptance and announcement.

## Components and ownership

| Repository | Responsibility |
| --- | --- |
| [bookwell](https://github.com/Ahmed-Aladdin-Khidr/bookwell) | Editable WordPress marketing and verified download metadata |
| [bookwell-web](https://github.com/Ahmed-Aladdin-Khidr/bookwell-web) | React web client and installable PWA |
| [bookwell-app](https://github.com/Ahmed-Aladdin-Khidr/bookwell-app) | Native Flutter Android/iOS implementation |
| [bookwell-api](https://github.com/Ahmed-Aladdin-Khidr/bookwell-api) | JavaScript API, Cloudflare Workers deployment and D1 storage |
| [bookwell-sdk](https://github.com/Ahmed-Aladdin-Khidr/bookwell-sdk) | OpenAPI contract and generated TypeScript/Dart clients |

Firebase Authentication supplies Google and verified email/password identity. The production API is `https://api.bookwell.aladdinpop.com/v1`; private clinic data is in tenant-scoped D1 records, not WordPress or Firebase client storage. Personal services are owned through Ahmed’s personal account. The original fictional studio remains separate at booking.aladdinpop.com; its sample-booking rules do not apply to real SaaS records.

## Privacy and release boundaries

Authenticated app/API routes are private, noindex and no-store. App analytics require permitted consent and exclude credentials, entered contact details, patient records and video content. Marketing recording scripts are excluded from private clinic screens. Analytics campaigns use categorical, approved labels; campaign attribution does not authorize collecting personal data.

Release acceptance includes real-provider account checks, scoped production clinic/video/inbox/web-push journeys with synthetic data and cleanup, security gates, EN/AR layouts, and mobile/desktop marketing performance. Emulator, generated-media and controlled CI evidence do not establish universal physical-device or network behavior. Account recovery uses Firebase; clinic roles and identity liveness are checked by the backend.

Signed APK metadata and checksums are verified before public download links update, with the last good release retained if refresh fails. Public marketing has canonical/hreflang, structured data, social previews and sitemaps. Search submission is not a guarantee of indexing, rankings or AI citations.

Built by [Ahmed Aladdin](https://aladdinpop.com/). See the [Bookwell case study](https://aladdinpop.com/projects/bookwell-clinic-platform/) for the project’s purpose and stack.

## Development and deployment

```sh
npm ci
npm test
npm run build
```

Cloudflare Pages hosts the independent web application. The PWA keeps a generic offline experience without persisting clinical records for offline browsing. Generated SDK versions are pinned in the package lock; check current source and CI rather than historical milestone pins.

[Earlier implementation notes](docs/history/README-pre-mvp-20261214.md) are retained as a dated historical snapshot; their old disabled/prototype status and domain references are superseded by this release overview.
