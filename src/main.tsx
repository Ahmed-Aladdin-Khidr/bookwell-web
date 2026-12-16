import { PatientEntry } from "./features/home/PatientEntry";
import { registerAppWorker } from "./features/install/register-worker";
import { consumeBooking } from "./features/appointments/intent";
import { abandonUsageActions, recordUsage } from "./core/analytics/actions";
import { installUsageLifecycle } from "./core/analytics/browser";
import { consumeInvitation } from "./features/invitations/intent";
import { StrictMode, Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { directoryRoute } from "./features/directory/routes";
import { DirectoryPage } from "./features/directory/presentation/DirectoryPage";
import "./styles.css";
installUsageLifecycle(abandonUsageActions, () =>
  recordUsage("app_error", "app", { outcome: "unknown" }),
);
const notificationRequested = location.hash === "#notifications";
if (notificationRequested)
  history.replaceState(null, "", location.pathname + location.search);
const invitation = consumeInvitation(location, history);
const booking = consumeBooking(location, history);
const route = directoryRoute(location.pathname);
const platformRequested = /^\/(?:app\/(?:ar\/)?|ar\/app\/)platform\/?$/.test(
  location.pathname,
);
const clinicRequested = /^\/(?:app\/(?:ar\/)?|ar\/app\/)manage\/?$/.test(
  location.pathname,
);
const AuthEntry = lazy(() => import("./features/auth/AuthEntry"));
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    {route && !invitation && !booking ? (
      <DirectoryPage language={route.language} slug={route.slug} />
    ) : !invitation &&
      !booking &&
      !platformRequested &&
      !notificationRequested &&
      !clinicRequested ? (
      <PatientEntry />
    ) : (
      <Suspense fallback={<p role="status">Bookwell…</p>}>
        <AuthEntry
          notificationRequested={notificationRequested}
          invitation={invitation}
          booking={booking}
          platformRequested={platformRequested}
        />
      </Suspense>
    )}
  </StrictMode>,
);

window.addEventListener(
  "load",
  () => {
    void registerAppWorker();
  },
  { once: true },
);
