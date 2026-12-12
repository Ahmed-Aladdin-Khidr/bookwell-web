import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { AuthScreen } from "./features/auth/AuthScreen";
import { firebaseGateway } from "./core/auth/firebase";
import "./styles.css";
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <AuthScreen gateway={firebaseGateway()} />
  </StrictMode>,
);
