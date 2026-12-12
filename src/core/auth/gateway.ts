export type Identity = { uid: string; email: string | null; verified: boolean };
export type AuthGateway = {
  subscribe: (listener: (identity: Identity | null) => void) => () => void;
  google: () => Promise<void>;
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (email: string, password: string) => Promise<void>;
  recover: (email: string) => Promise<void>;
  verify: () => Promise<void>;
  refresh: () => Promise<Identity | null>;
  accessToken: (expectedUid: string) => Promise<string>;
  signOut: () => Promise<void>;
};
