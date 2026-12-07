// What the app does on launch, before any screen renders. Plain TypeScript
// with no React Native imports, so it's tested in Node today and dropped into
// the Expo app unchanged later.
import { ApiError, createApiClient, mustUpdate, type ApiClient, type MeGym } from "@gym/api";

/** Where the login token lives. Expo: expo-secure-store (Keychain / Keystore). Tests: in memory. */
export type TokenStore = {
  get(): Promise<string | null>;
  set(token: string): Promise<void>;
  clear(): Promise<void>;
};

export type LaunchState =
  | { screen: "update_required"; minAppVersion: string }
  | { screen: "offline" }
  | { screen: "sign_in" }
  | { screen: "pick_gym"; gyms: MeGym[] }
  | { screen: "home"; gym: MeGym };

export type LaunchDeps = {
  baseUrl: string;
  appVersion: string;
  tokens: TokenStore;
  /** Last gym the member opened, so people at one gym skip the picker. */
  lastGymSlug?: string | null;
  fetch?: typeof fetch;
};

export function apiFor(deps: LaunchDeps): ApiClient {
  return createApiClient({ baseUrl: deps.baseUrl, appVersion: deps.appVersion, getToken: () => deps.tokens.get(), fetch: deps.fetch });
}

/** Decides the first screen: forced update, offline, sign in, gym picker or home. */
export async function launch(deps: LaunchDeps): Promise<LaunchState> {
  const api = apiFor(deps);
  try {
    const meta = await api.meta();
    if (mustUpdate(deps.appVersion, meta.minAppVersion)) return { screen: "update_required", minAppVersion: meta.minAppVersion };
  } catch (err) {
    if (err instanceof ApiError && err.status === 0) return { screen: "offline" };
    throw err;
  }
  if (!(await deps.tokens.get())) return { screen: "sign_in" };
  try {
    const me = await api.me();
    const remembered = me.gyms.find((g) => g.slug === deps.lastGymSlug);
    if (remembered) return { screen: "home", gym: remembered };
    if (me.gyms.length === 1) return { screen: "home", gym: me.gyms[0]! };
    return { screen: "pick_gym", gyms: me.gyms };
  } catch (err) {
    if (err instanceof ApiError && err.code === "unauthorized") {
      await deps.tokens.clear();
      return { screen: "sign_in" };
    }
    if (err instanceof ApiError && err.status === 0) return { screen: "offline" };
    throw err;
  }
}
