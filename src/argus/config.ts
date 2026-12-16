import { processValue } from "../process/slot.ts";
import type { ArgusFetch } from "./register.ts";
import { argusHeaders, joinUrl } from "./register.ts";

export type ArgusRemoteConfigEntry = {
  key: string;
  value: unknown;
  version: number;
  updated_at: number;
  updated_by: string;
};

export type ArgusConfigPollChange = {
  key: string;
  value?: unknown;
  version: number;
  updated_at: number;
  updated_by: string;
  deleted?: true;
};

export type ArgusConfigPollResult =
  | { status: "updated"; max_version: number; etag: string; changes: number }
  | { status: "not_modified"; max_version: number; etag: string | null }
  | { status: "error"; error: string };

type ArgusConfigState = {
  prefix: string;
  maxVersion: number;
  etag: string | null;
  entries: Map<string, ArgusRemoteConfigEntry>;
};

const state = processValue(
  "argus-config",
  (): ArgusConfigState => ({
    prefix: "",
    maxVersion: 0,
    etag: null,
    entries: new Map(),
  }),
);

export function resetArgusConfigState() {
  state.prefix = "";
  state.maxVersion = 0;
  state.etag = null;
  state.entries.clear();
}

export function argusConfigEntries() {
  return [...state.entries.values()].sort((left, right) =>
    left.key.localeCompare(right.key),
  );
}

export function argusConfigValue(key: string) {
  return state.entries.get(key)?.value;
}

export function argusConfigVersion() {
  return state.maxVersion;
}

export function argusConfigEtag() {
  return state.etag;
}

export async function pollArgusConfig(options: {
  url: string;
  username: string | null;
  password: string | null;
  prefix?: string;
  fetchImpl?: ArgusFetch;
}): Promise<ArgusConfigPollResult> {
  const prefix = options.prefix ?? "";
  if (state.prefix !== prefix) {
    state.prefix = prefix;
    state.maxVersion = 0;
    state.etag = null;
    state.entries.clear();
  }
  const fetchImpl = options.fetchImpl ?? fetch;
  const query = new URLSearchParams({
    prefix,
    since: String(state.maxVersion),
  });
  const headers = argusHeaders(options.username, options.password);
  if (state.etag) {
    headers.set("if-none-match", state.etag);
  }
  let response: Response;
  try {
    response = await fetchImpl(
      `${joinUrl(options.url, "/v1/config/poll")}?${query}`,
      { method: "GET", headers },
    );
  } catch (error) {
    const detail = error instanceof Error ? error.message : "request failed";
    return { status: "error", error: detail };
  }
  if (response.status === 304) {
    return {
      status: "not_modified",
      max_version: state.maxVersion,
      etag: state.etag,
    };
  }
  if (!response.ok) {
    return {
      status: "error",
      error: `config poll returned ${response.status}`,
    };
  }
  let payload: unknown;
  try {
    payload = await response.json();
  } catch {
    return { status: "error", error: "config poll returned unreadable JSON" };
  }
  if (!isPollPayload(payload)) {
    return { status: "error", error: "config poll returned an invalid body" };
  }
  applyChanges(payload.changes);
  state.maxVersion = payload.max_version;
  state.etag = response.headers.get("etag") ?? state.etag;
  return {
    status: "updated",
    max_version: state.maxVersion,
    etag: state.etag ?? `"config-${prefix}-${state.maxVersion}"`,
    changes: payload.changes.length,
  };
}

function applyChanges(changes: ArgusConfigPollChange[]) {
  for (const change of changes) {
    if (change.deleted) {
      state.entries.delete(change.key);
      continue;
    }
    state.entries.set(change.key, {
      key: change.key,
      value: change.value,
      version: change.version,
      updated_at: change.updated_at,
      updated_by: change.updated_by,
    });
  }
}

function isPollPayload(value: unknown): value is {
  max_version: number;
  changes: ArgusConfigPollChange[];
} {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as {
    max_version?: unknown;
    changes?: unknown;
  };
  if (
    typeof record.max_version !== "number" ||
    !Number.isInteger(record.max_version) ||
    record.max_version < 0 ||
    !Array.isArray(record.changes)
  ) {
    return false;
  }
  return record.changes.every(isPollChange);
}

function isPollChange(value: unknown): value is ArgusConfigPollChange {
  if (typeof value !== "object" || value === null) {
    return false;
  }
  const record = value as Record<string, unknown>;
  if (
    typeof record.key !== "string" ||
    typeof record.version !== "number" ||
    typeof record.updated_at !== "number" ||
    typeof record.updated_by !== "string"
  ) {
    return false;
  }
  if (record.deleted === true) {
    return true;
  }
  return record.deleted === undefined;
}
