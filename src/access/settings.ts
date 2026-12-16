import { processValue } from "../process/slot.ts";
import type { AuthConfig } from "../project/config.ts";

export type ActiveAuth = AuthConfig;

const state = processValue("auth", () => ({
  active: null as ActiveAuth | null,
}));

export function setAuth(settings: ActiveAuth | null) {
  state.active = settings;
}

export function getAuth() {
  return state.active;
}

export function connectAuth(config: AuthConfig) {
  setAuth(config);
}
