import {
  createRemoteJWKSet,
  type JWTPayload,
  type JWTVerifyGetKey,
  jwtVerify,
} from "jose";
import { getProjectEnv } from "../env/runtime.ts";
import { projectError } from "../errors/framework-errors.ts";
import { frameworkResponse } from "../http/errors.ts";
import type { AuthConfig, AuthCredential } from "../project/config.ts";
import { defineMiddleware } from "../route/middleware.ts";
import { getAuth } from "./settings.ts";

const assertionHeader = "Cf-Access-Jwt-Assertion";
const authorizationCookie = "CF_Authorization";
const accessBypassWarning =
  "WARNING: Cloudflare Access JWT validation is bypassed because auth.cloudflare_access.bypass_in_dev is enabled and Keja env is development. Do not use this outside local development.";

let accessBypassWarned = false;

export type AccessIdentity = {
  sub: string;
  iss: string;
  aud: string[];
  exp: number;
  iat: number;
  email?: string;
  country?: string;
  type?: string;
};

export type CloudflareAccessOptions = {
  team?: string;
  audience?: string | string[];
  getKey?: JWTVerifyGetKey;
  basic_enabled?: boolean;
  credentials?: AuthCredential[];
};

export type AuthorizeResult =
  | {
      ok: true;
      access?: AccessIdentity;
      authActor: string;
    }
  | {
      ok: false;
      reason: "missing" | "invalid" | "unauthorized" | "misconfigured";
    };

const jwksByIssuer = new Map<string, JWTVerifyGetKey>();

export function clearAccessJwksCache() {
  jwksByIssuer.clear();
}

export function resetAccessBypassWarning() {
  accessBypassWarned = false;
}

export function cloudflareAccess(options: CloudflareAccessOptions = {}) {
  return requireAuth(options);
}

export function requireAuth(options: CloudflareAccessOptions = {}) {
  const settings = resolveAuthSettings(options);
  return defineMiddleware(async ({ request, next }) => {
    if (!(settings.basic_enabled || settings.cloudflare_access.enabled)) {
      return next();
    }
    const result = await authorizeRequest(request, settings, options.getKey);
    if (!result.ok) {
      return denied();
    }
    return next({
      ...(result.access ? { access: result.access } : {}),
      authActor: result.authActor,
    });
  });
}

export async function authorizeRequest(
  request: Request,
  settings: AuthConfig,
  getKey?: JWTVerifyGetKey,
): Promise<AuthorizeResult> {
  const access = settings.cloudflare_access;
  const accessEnabled = Boolean(access.enabled);
  const basicEnabled = settings.basic_enabled;

  if (!(basicEnabled || accessEnabled)) {
    return { ok: true, authActor: "anonymous" };
  }

  if (accessEnabled && accessBypassActive(access)) {
    if (basicEnabled) {
      const actor = verifyBasicAuth(request, settings.credentials);
      if (actor) {
        return { ok: true, authActor: actor };
      }
    }
    warnAccessBypass();
    const identity = developmentAccessIdentity(access);
    return {
      ok: true,
      access: identity,
      authActor: actorFromAccess(identity),
    };
  }

  if (accessEnabled) {
    const teamDomain = access.team_domain?.trim();
    const audience = access.audience?.trim();
    if (!(teamDomain && audience)) {
      return { ok: false, reason: "misconfigured" };
    }
    const token = accessToken(request);
    if (token) {
      try {
        const identity = await verifyAccessJwt(token, {
          team: teamDomain,
          audience,
          getKey,
        });
        return {
          ok: true,
          access: identity,
          authActor: actorFromAccess(identity),
        };
      } catch {
        if (!basicEnabled) {
          return { ok: false, reason: "invalid" };
        }
      }
    } else if (!basicEnabled) {
      return { ok: false, reason: "missing" };
    }
  }

  if (basicEnabled) {
    const actor = verifyBasicAuth(request, settings.credentials);
    if (actor) {
      return { ok: true, authActor: actor };
    }
    return { ok: false, reason: "unauthorized" };
  }

  return { ok: false, reason: "unauthorized" };
}

export async function verifyAccessJwt(
  token: string,
  options: {
    team: string;
    audience: string | string[];
    getKey?: JWTVerifyGetKey;
  },
) {
  const issuer = teamIssuer(options.team);
  const audience = audienceList(options.audience);
  try {
    const verified = await jwtVerify(token, options.getKey ?? jwks(issuer), {
      issuer,
      audience,
    });
    return accessIdentity(verified.payload);
  } catch (error) {
    if (error instanceof Error && error.message === rejected) {
      throw error;
    }
    throw new Error(rejected);
  }
}

export function accessToken(request: Request) {
  const header = request.headers.get(assertionHeader)?.trim();
  if (header) {
    return header;
  }
  return cookie(request, authorizationCookie);
}

export function actorFromAccess(identity: AccessIdentity) {
  if (typeof identity.email === "string" && identity.email.trim()) {
    return identity.email.trim();
  }
  if (identity.sub.trim()) {
    return identity.sub.trim();
  }
  return "access";
}

export function verifyBasicAuth(
  request: Request,
  credentials: readonly AuthCredential[],
) {
  const header = request.headers.get("authorization");
  if (!header?.startsWith("Basic ")) {
    return null;
  }
  try {
    const decoded = atob(header.slice(6));
    const separator = decoded.indexOf(":");
    if (separator === -1) {
      return null;
    }
    const username = decoded.slice(0, separator);
    const password = decoded.slice(separator + 1);
    const matched = credentials.some(
      (credential) =>
        credential.username === username && credential.password === password,
    );
    return matched ? username : null;
  } catch {
    return null;
  }
}

function resolveAuthSettings(options: CloudflareAccessOptions): AuthConfig {
  const configured = getAuth();
  const basic_enabled =
    options.basic_enabled ?? configured?.basic_enabled ?? false;
  const credentials =
    options.credentials ?? configured?.credentials ?? ([] as AuthCredential[]);
  if (basic_enabled && credentials.length === 0) {
    throw projectError(
      "accessConfig",
      "Basic Auth is enabled but no credentials are configured",
    );
  }

  const team =
    options.team?.trim() ||
    configured?.cloudflare_access.team_domain ||
    envValue("CF_ACCESS_TEAM_DOMAIN");
  const audienceOption =
    options.audience ??
    configured?.cloudflare_access.audience ??
    envValue("CF_ACCESS_AUD");
  const audience =
    audienceOption === null || audienceOption === undefined
      ? null
      : Array.isArray(audienceOption)
        ? audienceOption.join(",")
        : audienceOption;
  const accessRequested =
    options.team !== undefined ||
    options.audience !== undefined ||
    Boolean(configured?.cloudflare_access.enabled) ||
    Boolean(envValue("CF_ACCESS_TEAM_DOMAIN") || envValue("CF_ACCESS_AUD")) ||
    configured === null;

  const bypass_in_dev = configured?.cloudflare_access.bypass_in_dev ?? false;
  const dev_identity =
    configured?.cloudflare_access.dev_identity ?? "dev@local";

  if (!(basic_enabled || accessRequested)) {
    return {
      basic_enabled: false,
      credentials: [],
      cloudflare_access: {
        enabled: false,
        team_domain: null,
        audience: null,
        bypass_in_dev,
        dev_identity,
      },
    };
  }

  if (accessRequested && (!team || !audience)) {
    if (basic_enabled && configured !== null) {
      return {
        basic_enabled,
        credentials,
        cloudflare_access: {
          enabled: false,
          team_domain: team,
          audience,
          bypass_in_dev,
          dev_identity,
        },
      };
    }
    const missing = [
      team ? null : "CF_ACCESS_TEAM_DOMAIN",
      audience ? null : "CF_ACCESS_AUD",
    ].filter((item) => item !== null);
    throw projectError("accessConfig", `Missing ${missing.join(" and ")}`);
  }

  if (!accessRequested) {
    return {
      basic_enabled,
      credentials,
      cloudflare_access: {
        enabled: false,
        team_domain: null,
        audience: null,
        bypass_in_dev,
        dev_identity,
      },
    };
  }

  return {
    basic_enabled,
    credentials,
    cloudflare_access: {
      enabled: Boolean(team && audience),
      team_domain: team,
      audience,
      bypass_in_dev,
      dev_identity,
    },
  };
}

function accessBypassActive(access: AuthConfig["cloudflare_access"]) {
  return access.bypass_in_dev === true && getProjectEnv() === "development";
}

function warnAccessBypass() {
  if (accessBypassWarned) {
    return;
  }
  accessBypassWarned = true;
  console.warn(accessBypassWarning);
}

function developmentAccessIdentity(
  access: AuthConfig["cloudflare_access"],
): AccessIdentity {
  const now = Math.floor(Date.now() / 1000);
  const email = access.dev_identity.trim() || "dev@local";
  const audience = access.audience?.trim();
  return {
    sub: email,
    iss: "keja-dev-bypass",
    aud: audience ? [audience] : ["dev"],
    exp: now + 60 * 60,
    iat: now,
    email,
    type: "dev_bypass",
  };
}

function accessIdentity(payload: JWTPayload): AccessIdentity {
  const aud = payload.aud;
  const audiences =
    typeof aud === "string"
      ? [aud]
      : Array.isArray(aud)
        ? aud.filter((item): item is string => typeof item === "string")
        : [];
  if (
    typeof payload.sub !== "string" ||
    typeof payload.iss !== "string" ||
    typeof payload.exp !== "number" ||
    typeof payload.iat !== "number" ||
    audiences.length === 0
  ) {
    throw new Error(rejected);
  }
  return {
    sub: payload.sub,
    iss: payload.iss,
    aud: audiences,
    exp: payload.exp,
    iat: payload.iat,
    ...(typeof payload.email === "string" ? { email: payload.email } : {}),
    ...(typeof payload.country === "string"
      ? { country: payload.country }
      : {}),
    ...(typeof payload.type === "string" ? { type: payload.type } : {}),
  };
}

function teamIssuer(team: string) {
  const trimmed = team.trim().replace(/\/+$/, "");
  if (trimmed.startsWith("https://")) {
    const url = new URL(trimmed);
    if (url.origin !== trimmed) {
      throw projectError(
        "accessConfig",
        "Cloudflare Access team must be a hostname or https origin",
      );
    }
    return url.origin;
  }
  if (!/^[A-Za-z0-9.-]+$/.test(trimmed)) {
    throw projectError(
      "accessConfig",
      "Cloudflare Access team must be a hostname or https origin",
    );
  }
  return `https://${trimmed}`;
}

function audienceList(audience: string | string[]) {
  const values = (Array.isArray(audience) ? audience : audience.split(","))
    .map((item) => item.trim())
    .filter((item) => item.length > 0);
  if (values.length === 0) {
    throw projectError("accessConfig", "Missing CF_ACCESS_AUD");
  }
  return values;
}

function jwks(issuer: string) {
  const existing = jwksByIssuer.get(issuer);
  if (existing) {
    return existing;
  }
  const created = createRemoteJWKSet(new URL(`${issuer}/cdn-cgi/access/certs`));
  jwksByIssuer.set(issuer, created);
  return created;
}

function cookie(request: Request, name: string) {
  const header = request.headers.get("cookie");
  if (!header) {
    return null;
  }
  for (const part of header.split(";")) {
    const [key, ...rest] = part.trim().split("=");
    if (key === name) {
      const value = rest.join("=").trim();
      return value ? decodeURIComponent(value) : null;
    }
  }
  return null;
}

function envValue(name: string) {
  const runtime = globalThis as {
    Bun?: { env?: Record<string, string | undefined> };
  };
  const value = runtime.Bun?.env?.[name] ?? process.env[name];
  const trimmed = value?.trim();
  return trimmed ? trimmed : null;
}

function denied() {
  return frameworkResponse("accessDenied");
}

const rejected = "Cloudflare Access token was rejected";
