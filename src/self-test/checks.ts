import os from "node:os";
import {
  type EnvSource,
  openApiServerEnv,
  requiredEnv,
  validateOpenApiServer,
} from "../env/required-env.ts";

const supportedPlatforms = new Set(["darwin", "linux", "win32"]);
const supportedArchitectures = new Set(["arm64", "x64"]);

export type BunRuntime = {
  version?: string;
  env?: EnvSource;
};

export type MachineInfo = {
  platform: string;
  arch: string;
  hostname: string;
};

type Failure = {
  ok: false;
  error: string;
};

export type BunCheck =
  | {
      ok: true;
      version: string;
    }
  | Failure;

export type MachineCheck = ({ ok: true } & MachineInfo) | Failure;

export type EnvCheck = { ok: true } | Failure;

export const minBunVersion = "1.4.4";

const minBunSemver = {
  major: 1,
  minor: 4,
  patch: 4,
};

export function checkBun(runtime: BunRuntime | undefined): BunCheck {
  if (
    runtime == null ||
    typeof runtime.version !== "string" ||
    runtime.version === ""
  ) {
    return { ok: false, error: "Process is not running in Bun" };
  }
  const parsed = parseSemverCore(runtime.version);
  if (!parsed) {
    return {
      ok: false,
      error: `Bun version ${runtime.version} could not be parsed`,
    };
  }
  if (compareSemverCore(parsed, minBunSemver) < 0) {
    return {
      ok: false,
      error: `Bun ${runtime.version} is below the minimum required version ${minBunVersion}\nUpgrade with bun upgrade (or reinstall from bun.sh)`,
    };
  }
  return { ok: true, version: runtime.version };
}

function parseSemverCore(version: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function compareSemverCore(
  left: { major: number; minor: number; patch: number },
  right: { major: number; minor: number; patch: number },
) {
  if (left.major !== right.major) {
    return left.major - right.major;
  }
  if (left.minor !== right.minor) {
    return left.minor - right.minor;
  }
  return left.patch - right.patch;
}

export function checkMachine(
  machine: MachineInfo = readMachine(),
): MachineCheck {
  if (!supportedPlatforms.has(machine.platform)) {
    return { ok: false, error: `Unsupported platform ${machine.platform}` };
  }
  if (!supportedArchitectures.has(machine.arch)) {
    return { ok: false, error: `Unsupported architecture ${machine.arch}` };
  }
  return { ok: true, ...machine };
}

export function checkEnv(env: EnvSource): EnvCheck {
  const errors: string[] = [];
  for (const requirement of requiredEnv) {
    const error = requirement.validate(env[requirement.name]);
    if (error) {
      errors.push(error);
    }
  }
  for (const server of openApiServerEnv) {
    const error = validateOpenApiServer(server.name, env[server.name]);
    if (error) {
      errors.push(error);
    }
  }
  if (errors.length > 0) {
    return { ok: false, error: errors.join("\n") };
  }
  return { ok: true };
}

function readMachine(): MachineInfo {
  return {
    platform: os.platform(),
    arch: os.arch(),
    hostname: os.hostname(),
  };
}
