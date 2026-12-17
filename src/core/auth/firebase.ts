import { initializeApp } from "firebase/app";
import {
  GoogleAuthProvider,
  browserPopupRedirectResolver,
  browserLocalPersistence,
  createUserWithEmailAndPassword,
  initializeAuth,
  onAuthStateChanged,
  reload,
  sendEmailVerification,
  sendPasswordResetEmail,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut,
  validatePassword,
} from "firebase/auth";
import type { AuthGateway } from "./gateway";
export function firebaseGateway(): AuthGateway | null {
  const { VITE_FIREBASE_API_KEY: apiKey, VITE_FIREBASE_APP_ID: appId } =
    import.meta.env;
  if (!apiKey || !appId) return null;
  const auth = initializeAuth(
    initializeApp({
      apiKey,
      appId,
      projectId: "bookwell-77703",
      authDomain: "bookwell-77703.firebaseapp.com",
    }),
    {
      // Signed in across tabs and the installed app until the user signs out.
      persistence: browserLocalPersistence,
      popupRedirectResolver: browserPopupRedirectResolver,
    },
  );
  return {
    subscribe: (listener) =>
      onAuthStateChanged(auth, (user) =>
        listener(
          user
            ? { uid: user.uid, email: user.email, verified: user.emailVerified }
            : null,
        ),
      ),
    google: async () => {
      await signInWithPopup(auth, new GoogleAuthProvider());
    },
    signIn: async (email, password) => {
      await signInWithEmailAndPassword(auth, email, password);
    },
    signUp: async (email, password) => {
      const policy = await validatePassword(auth, password);
      if (!policy.isValid)
        throw { code: "auth/password-does-not-meet-requirements" };
      await createUserWithEmailAndPassword(auth, email, password);
      await sendEmailVerification(auth.currentUser!);
    },
    recover: async (email) => {
      try {
        await sendPasswordResetEmail(auth, email);
      } catch (error) {
        if ((error as { code?: string }).code !== "auth/user-not-found")
          throw error;
      }
    },
    verify: async () => {
      if (!auth.currentUser) throw { code: "auth/requires-recent-login" };
      await sendEmailVerification(auth.currentUser);
    },
    refresh: async () => {
      if (auth.currentUser) {
        await reload(auth.currentUser);
        await auth.currentUser.getIdToken(true);
        return {
          uid: auth.currentUser.uid,
          email: auth.currentUser.email,
          verified: auth.currentUser.emailVerified,
        };
      }
      return null;
    },
    accessToken: async (expectedUid) => {
      const user = auth.currentUser;
      if (!user || user.uid !== expectedUid || !user.emailVerified)
        throw new Error("identity_changed");
      const token = await user.getIdToken();
      if (auth.currentUser?.uid !== expectedUid)
        throw new Error("identity_changed");
      return token;
    },
    signOut: async () => {
      await signOut(auth);
    },
  };
}
