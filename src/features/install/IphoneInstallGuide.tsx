import { iphoneInstallTargets } from "./iphone-install-targets";
import type { Language } from "../../core/i18n/messages";

export const iphoneInstallSteps = [
  {
    image: "01-open-safari",
    en: "Open Bookwell in Safari",
    ar: "افتح Bookwell في Safari",
    helpEn: "Use Safari on your iPhone, then open the Bookwell link below.",
    helpAr: "استخدم متصفح Safari على آيفون، ثم افتح رابط Bookwell أدناه.",
  },
  {
    image: "02-more-menu",
    en: "Tap the three dots, if needed",
    ar: "اضغط على النقاط الثلاث عند الحاجة",
    helpEn: "If Share is already visible, go to the next step.",
    helpAr: "إذا كان زر المشاركة ظاهرًا، انتقل إلى الخطوة التالية.",
  },
  {
    image: "03-share",
    en: "Tap Share",
    ar: "اضغط على «مشاركة» (Share)",
    helpEn: "Look for the square with an arrow pointing up.",
    helpAr: "ابحث عن علامة المربع وبداخله سهم إلى أعلى.",
  },
  {
    image: "04-view-more",
    en: "Tap View More, if shown",
    ar: "اضغط على «عرض المزيد» (View More) إن ظهر",
    helpEn:
      "This opens the rest of the sharing actions. On some versions, scroll down instead.",
    helpAr:
      "يعرض هذا بقية الخيارات. في بعض الإصدارات، مرّر القائمة لأسفل بدلًا من ذلك.",
  },
  {
    image: "05-add-to-home-screen",
    en: "Choose Add to Home Screen",
    ar: "اختر «إضافة إلى الشاشة الرئيسية»",
    helpEn: "Choose the action with the plus symbol.",
    helpAr: "اختر الأمر الذي تظهر بجانبه علامة زائد.",
  },
  {
    image: "06-confirm-add",
    en: "Tap Add. You’re done!",
    ar: "اضغط على «إضافة». تم!",
    helpEn:
      "Keep Open as Web App on if shown. Bookwell will appear on your home screen.",
    helpAr:
      "اترك «فتح كتطبيق ويب» مفعّلًا إن ظهر. ستجد Bookwell على الشاشة الرئيسية.",
  },
] as const;

export function IphoneInstallGuide({ language }: { language: Language }) {
  const ar = language === "ar";
  return (
    <section
      className="iphone-install-guide"
      aria-label={
        ar
          ? "خطوات تثبيت Bookwell على آيفون"
          : "Install Bookwell on iPhone step by step"
      }
    >
      <h3>
        {ar ? "Bookwell على آيفون، بالصور" : "Bookwell on iPhone, in pictures"}
      </h3>
      <p>
        {ar
          ? "مجاني، دون App Store. هذه نسخة الويب القابلة للتثبيت؛ يلزم الإنترنت لاستخدامها."
          : "Free, without the App Store. This installs the web app; you need internet to use it."}
      </p>
      <a
        className="install-open-safari"
        href={ar ? "/ar/app/" : "/app/"}
        target="_blank"
        rel="noopener noreferrer"
      >
        {ar ? "افتح Bookwell" : "Open Bookwell"}
      </a>
      <p>
        {ar
          ? "صور فعلية من Safari على آيفون. قد يختلف شكل القائمة قليلًا؛ ابحث عن نفس أسماء الأزرار."
          : "Real iPhone Safari screenshots. Your menu may look slightly different; look for the same button names."}
      </p>
      <ol className="iphone-install-steps">
        {iphoneInstallSteps.map((step, index) => (
          <li key={step.image}>
            <h4>
              <span aria-hidden="true">
                {new Intl.NumberFormat(ar ? "ar" : "en").format(index + 1)}
              </span>{" "}
              {ar ? step.ar : step.en}
            </h4>
            <p>{ar ? step.helpAr : step.helpEn}</p>
            <div className="iphone-step-image">
              <img
                src={`${import.meta.env.BASE_URL}install/iphone/${step.image}.webp`}
                width="1206"
                height="2622"
                loading="lazy"
                decoding="async"
                alt={ar ? step.ar : step.en}
              />
              {iphoneInstallTargets[step.image] && (
                <span
                  className="iphone-step-target"
                  aria-hidden="true"
                  style={{
                    left: `${iphoneInstallTargets[step.image].x}%`,
                    top: `${iphoneInstallTargets[step.image].y}%`,
                    width: `${iphoneInstallTargets[step.image].width}%`,
                    height: `${iphoneInstallTargets[step.image].height}%`,
                  }}
                />
              )}
            </div>
          </li>
        ))}
      </ol>
      <p>
        {ar
          ? "بعد الإضافة: اضغط على أيقونة Bookwell في الشاشة الرئيسية لفتحه."
          : "After adding it, tap the Bookwell icon on your home screen to open it."}
      </p>
    </section>
  );
}
