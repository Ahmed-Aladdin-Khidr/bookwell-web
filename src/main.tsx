import { consumeInvitation } from "./features/invitations/intent";
import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthScreen } from "./features/auth/AuthScreen";
import { firebaseGateway } from "./core/auth/firebase";
import "./styles.css";
const invitation = consumeInvitation(location, history);
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthScreen gateway={firebaseGateway()} invitation={invitation} />
  </StrictMode>,
);
