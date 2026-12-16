import { processValue } from "../process/slot.ts";

const state = processValue("project-env", () => ({
  value: null as string | null,
}));

export function setProjectEnv(value: string | null) {
  state.value = value;
}

export function getProjectEnv() {
  return state.value;
}

export function connectProjectEnv(value: string | null) {
  setProjectEnv(value);
}
