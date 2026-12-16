import { generateKeyPair, SignJWT } from "jose";
import { afterEach, describe, expect, it, vi } from "vitest";
import { setProjectEnv } from "../env/runtime.ts";
import { frameworkErrors } from "../errors/framework-errors.ts";
import {
  accessToken,
  authorizeRequest,
  clearAccessJwksCache,
  cloudflareAccess,
  requireAuth,
  resetAccessBypassWarning,
  verifyAccessJwt,
} from "./cloudflare.ts";
import { setAuth } from "./settings.ts";

const issuer = "https://veducio.cloudflareaccess.com";
const audience = "app-aud";

afterEach(() => {
  clearAccessJwksCache();
  setAuth(null);
  setProjectEnv(null);
  resetAccessBypassWarning();
  delete process.env.CF_ACCESS_TEAM_DOMAIN;
  delete process.env.CF_ACCESS_AUD;
  delete process.env.NODE_ENV;
  vi.restoreAllMocks();
});

describe("accessToken", () => {
  it("reads the assertion header before the cookie", () => {
    const request = new Request("https://app.test", {
      headers: {
        "Cf-Access-Jwt-Assertion": "header-token",
        cookie: "CF_Authorization=cookie-token",
      },
    });
    expect(accessToken(request)).toBe("header-token");
    expect(
      accessToken(
        new Request("https://app.test", {
          headers: { cookie: "theme=light; CF_Authorization=cookie-token" },
        }),
      ),
    ).toBe("cookie-token");
  });
});

describe("verifyAccessJwt", () => {
  it("accepts a token signed for the team audience", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({
      email: "ada@veducio.com",
      country: "PL",
    })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject("ada")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);

    await expect(
      verifyAccessJwt(token, {
        team: "veducio.cloudflareaccess.com",
        audience,
        getKey: async () => publicKey,
      }),
    ).resolves.toMatchObject({
      sub: "ada",
      iss: issuer,
      aud: [audience],
      email: "ada@veducio.com",
      country: "PL",
    });
  });

  it("rejects a token for a different audience", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer(issuer)
      .setAudience("other-app")
      .setSubject("ada")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);

    await expect(
      verifyAccessJwt(token, {
        team: issuer,
        audience,
        getKey: async () => publicKey,
      }),
    ).rejects.toThrow("Cloudflare Access token was rejected");
  });

  it("rejects an expired token", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject("ada")
      .setIssuedAt(Math.floor(Date.now() / 1000) - 120)
      .setExpirationTime(Math.floor(Date.now() / 1000) - 60)
      .sign(privateKey);

    await expect(
      verifyAccessJwt(token, {
        team: issuer,
        audience,
        getKey: async () => publicKey,
      }),
    ).rejects.toThrow("Cloudflare Access token was rejected");
  });

  it("rejects a token for a different issuer", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({})
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer("https://other.cloudflareaccess.com")
      .setAudience(audience)
      .setSubject("ada")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);

    await expect(
      verifyAccessJwt(token, {
        team: issuer,
        audience,
        getKey: async () => publicKey,
      }),
    ).rejects.toThrow("Cloudflare Access token was rejected");
  });
});

describe("authorizeRequest dual-auth", () => {
  it("accepts Access JWT alone when Basic is also enabled", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({ email: "ops@veducio.com" })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject("ops")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
    const result = await authorizeRequest(
      new Request("https://app.test", {
        headers: { "Cf-Access-Jwt-Assertion": token },
      }),
      {
        basic_enabled: true,
        credentials: [{ username: "argus", password: "secret" }],
        cloudflare_access: {
          enabled: true,
          team_domain: issuer,
          audience,
          bypass_in_dev: false,
          dev_identity: "dev@local",
        },
      },
      async () => publicKey,
    );
    expect(result).toMatchObject({
      ok: true,
      authActor: "ops@veducio.com",
      access: { sub: "ops", email: "ops@veducio.com" },
    });
  });

  it("accepts Basic Auth alone when Access is also enabled", async () => {
    const result = await authorizeRequest(
      new Request("https://app.test", {
        headers: {
          Authorization: `Basic ${btoa("argus:secret")}`,
        },
      }),
      {
        basic_enabled: true,
        credentials: [{ username: "argus", password: "secret" }],
        cloudflare_access: {
          enabled: true,
          team_domain: issuer,
          audience,
          bypass_in_dev: false,
          dev_identity: "dev@local",
        },
      },
    );
    expect(result).toEqual({ ok: true, authActor: "argus" });
  });

  it("accepts Basic Auth when an invalid Access JWT is also present", async () => {
    const result = await authorizeRequest(
      new Request("https://app.test", {
        headers: {
          "Cf-Access-Jwt-Assertion": "not.a.jwt",
          Authorization: `Basic ${btoa("argus:secret")}`,
        },
      }),
      {
        basic_enabled: true,
        credentials: [{ username: "argus", password: "secret" }],
        cloudflare_access: {
          enabled: true,
          team_domain: issuer,
          audience,
          bypass_in_dev: false,
          dev_identity: "dev@local",
        },
      },
    );
    expect(result).toEqual({ ok: true, authActor: "argus" });
  });

  it("rejects when neither Basic nor a valid Access JWT succeeds", async () => {
    const result = await authorizeRequest(new Request("https://app.test"), {
      basic_enabled: true,
      credentials: [{ username: "argus", password: "secret" }],
      cloudflare_access: {
        enabled: true,
        team_domain: issuer,
        audience,
        bypass_in_dev: false,
        dev_identity: "dev@local",
      },
    });
    expect(result).toEqual({ ok: false, reason: "unauthorized" });
  });

  it("rejects a missing Access JWT when Basic is disabled", async () => {
    const result = await authorizeRequest(new Request("https://app.test"), {
      basic_enabled: false,
      credentials: [],
      cloudflare_access: {
        enabled: true,
        team_domain: issuer,
        audience,
        bypass_in_dev: false,
        dev_identity: "dev@local",
      },
    });
    expect(result).toEqual({ ok: false, reason: "missing" });
  });
});

describe("Cloudflare Access development bypass", () => {
  const accessSettings = {
    basic_enabled: false,
    credentials: [] as { username: string; password: string }[],
    cloudflare_access: {
      enabled: true,
      team_domain: issuer,
      audience,
      bypass_in_dev: true,
      dev_identity: "dev@local",
    },
  };

  it("bypasses JWT validation when the flag is set and Keja env is development", async () => {
    setProjectEnv("development");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await authorizeRequest(
      new Request("https://app.test"),
      accessSettings,
    );
    expect(result).toMatchObject({
      ok: true,
      authActor: "dev@local",
      access: { email: "dev@local", sub: "dev@local" },
    });
    expect(warn).toHaveBeenCalledWith(
      "WARNING: Cloudflare Access JWT validation is bypassed because auth.cloudflare_access.bypass_in_dev is enabled and Keja env is development. Do not use this outside local development.",
    );
  });

  it("does not bypass when Keja env is production even if the flag is set", async () => {
    setProjectEnv("production");
    const result = await authorizeRequest(
      new Request("https://app.test"),
      accessSettings,
    );
    expect(result).toEqual({ ok: false, reason: "missing" });
  });

  it("never allows the bypass when Keja env is production", async () => {
    setProjectEnv("production");
    const warn = vi.spyOn(console, "warn").mockImplementation(() => {});
    const result = await authorizeRequest(new Request("https://app.test"), {
      ...accessSettings,
      cloudflare_access: {
        ...accessSettings.cloudflare_access,
        bypass_in_dev: true,
      },
    });
    expect(result.ok).toBe(false);
    expect(warn).not.toHaveBeenCalled();
  });

  it("does not bypass when NODE_ENV is development but Keja env is not", async () => {
    process.env.NODE_ENV = "development";
    setProjectEnv("staging");
    const result = await authorizeRequest(
      new Request("https://app.test"),
      accessSettings,
    );
    expect(result).toEqual({ ok: false, reason: "missing" });
  });

  it("does not bypass in Keja development without the config flag", async () => {
    setProjectEnv("development");
    const result = await authorizeRequest(new Request("https://app.test"), {
      ...accessSettings,
      cloudflare_access: {
        ...accessSettings.cloudflare_access,
        bypass_in_dev: false,
      },
    });
    expect(result).toEqual({ ok: false, reason: "missing" });
  });

  it("still accepts Basic Auth in development when the bypass is enabled", async () => {
    setProjectEnv("development");
    const result = await authorizeRequest(
      new Request("https://app.test", {
        headers: {
          Authorization: `Basic ${btoa("argus:secret")}`,
        },
      }),
      {
        basic_enabled: true,
        credentials: [{ username: "argus", password: "secret" }],
        cloudflare_access: {
          enabled: true,
          team_domain: issuer,
          audience,
          bypass_in_dev: true,
          dev_identity: "dev@local",
        },
      },
    );
    expect(result).toEqual({ ok: true, authActor: "argus" });
  });
});

describe("cloudflareAccess", () => {
  it("passes the identity to the route and denies a missing token", async () => {
    const { publicKey, privateKey } = await generateKeyPair("ES256");
    const token = await new SignJWT({ email: "ada@veducio.com" })
      .setProtectedHeader({ alg: "ES256" })
      .setIssuer(issuer)
      .setAudience(audience)
      .setSubject("ada")
      .setIssuedAt()
      .setExpirationTime("2m")
      .sign(privateKey);
    const middleware = cloudflareAccess({
      team: issuer,
      audience,
      getKey: async () => publicKey,
    });
    const accepted = await middleware.handle({
      request: new Request("https://app.test/v1/jobs", {
        headers: { "Cf-Access-Jwt-Assertion": token },
      }),
      version: "v1",
      params: {},
      next: async (fields) => Response.json(fields ?? null),
    });
    expect(accepted.status).toBe(200);
    await expect(accepted.json()).resolves.toMatchObject({
      access: { email: "ada@veducio.com", sub: "ada" },
      authActor: "ada@veducio.com",
    });

    const denied = await middleware.handle({
      request: new Request("https://app.test/v1/jobs"),
      version: "v1",
      params: {},
      next: async () => Response.json({ ok: true }),
    });
    expect(denied.status).toBe(401);
    await expect(denied.json()).resolves.toMatchObject(
      frameworkErrors.accessDenied,
    );
  });

  it("requires a team domain and audience tag", () => {
    expect(() => cloudflareAccess()).toThrow(
      "Missing CF_ACCESS_TEAM_DOMAIN and CF_ACCESS_AUD",
    );
  });

  it("uses project auth config for dual-auth Basic fallback", async () => {
    setAuth({
      basic_enabled: true,
      credentials: [{ username: "agent", password: "token" }],
      cloudflare_access: {
        enabled: true,
        team_domain: issuer,
        audience,
        bypass_in_dev: false,
        dev_identity: "dev@local",
      },
    });
    const { publicKey } = await generateKeyPair("ES256");
    const middleware = requireAuth({ getKey: async () => publicKey });
    const accepted = await middleware.handle({
      request: new Request("https://app.test/v1/jobs", {
        headers: {
          Authorization: `Basic ${btoa("agent:token")}`,
        },
      }),
      version: "v1",
      params: {},
      next: async (fields) => Response.json(fields ?? null),
    });
    expect(accepted.status).toBe(200);
    await expect(accepted.json()).resolves.toEqual({ authActor: "agent" });
  });
});
