import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  defineConfig,
  loadConfig,
  resolveBasicAuthEnabled,
  resolveProjectPaths,
} from "./config.ts";

describe("defineConfig", () => {
  it("uses the default project paths", () => {
    expect(defineConfig()).toMatchObject({
      versioning: "keja.versioning.ts",
      public_path: "src/public",
      service_path: "src/service",
      jobs_path: "src/jobs",
    });
  });

  it("keeps the paths that are set", () => {
    expect(
      defineConfig({
        versioning: "config/versions.ts",
        public_path: "routes/public",
        jobs_path: "workers",
      }),
    ).toMatchObject({
      versioning: "config/versions.ts",
      public_path: "routes/public",
      service_path: "src/service",
      jobs_path: "workers",
    });
  });

  it("keeps the database disabled until it is turned on", () => {
    expect(defineConfig().database).toEqual({ enabled: false });
    expect(defineConfig({ db: { enabled: false } }).database).toEqual({
      enabled: false,
    });
    expect(defineConfig({ db: { enabled: true } }).database).toEqual({
      enabled: true,
      migrations: "migrations",
    });
    expect(
      defineConfig({
        db: { enabled: true, migrations: "db/migrations" },
      }).database,
    ).toEqual({
      enabled: true,
      migrations: "db/migrations",
    });
  });

  it("rejects an empty path", () => {
    expect(() => defineConfig({ service_path: "  " })).toThrow(
      "keja.config.ts service_path must be a non-empty path",
    );
  });

  it("keeps an optional Argus registry", () => {
    expect(
      defineConfig({
        name: "billing",
        argus: {
          enabled: true,
          url: "https://argus.veducio.com/",
          env: "staging",
          username: "argus",
          password: "secret",
          public: "billing",
        },
      }).argus,
    ).toEqual({
      enabled: true,
      url: "https://argus.veducio.com",
      env: "staging",
      username: "argus",
      password: "secret",
      public: "billing",
      service: null,
      config_prefix: "",
    });
    expect(
      defineConfig({
        argus: {
          enabled: true,
          url: "https://argus.veducio.com",
          env: "prod",
          config_prefix: "service/billing/",
        },
      }).argus,
    ).toMatchObject({
      enabled: true,
      config_prefix: "service/billing/",
    });
    expect(defineConfig({ argus: { enabled: false } }).argus).toEqual({
      enabled: false,
    });
    expect(() =>
      defineConfig({
        argus: { enabled: true, url: "argus.veducio.com", env: "staging" },
      }),
    ).toThrow("keja.config.ts argus.url must be an absolute http or https URL");
  });

  it("reads the top-level Keja environment from config or ENV", () => {
    const previous = process.env.ENV;
    delete process.env.ENV;
    expect(defineConfig().env).toBeNull();
    process.env.ENV = "staging";
    expect(defineConfig().env).toBe("staging");
    expect(defineConfig({ env: "development" }).env).toBe("development");
    process.env.ENV = "production";
    expect(defineConfig({ env: "development" }).env).toBe("development");
    if (previous === undefined) {
      delete process.env.ENV;
    } else {
      process.env.ENV = previous;
    }
  });

  it("reads auth settings from config", () => {
    expect(defineConfig().auth).toEqual({
      basic_enabled: false,
      credentials: [],
      cloudflare_access: {
        enabled: false,
        team_domain: null,
        audience: null,
        bypass_in_dev: false,
        dev_identity: "dev@local",
      },
    });
    expect(
      defineConfig({
        auth: {
          basic_enabled: true,
          credentials: [{ username: "argus", password: "secret" }],
          cloudflare_access: {
            enabled: true,
            team_domain: "https://veducio.cloudflareaccess.com",
            audience: "aud",
            bypass_in_dev: true,
            dev_identity: "local@veducio.com",
          },
        },
      }).auth,
    ).toEqual({
      basic_enabled: true,
      credentials: [{ username: "argus", password: "secret" }],
      cloudflare_access: {
        enabled: true,
        team_domain: "https://veducio.cloudflareaccess.com",
        audience: "aud",
        bypass_in_dev: true,
        dev_identity: "local@veducio.com",
      },
    });
    expect(resolveBasicAuthEnabled({})).toBe(true);
    expect(resolveBasicAuthEnabled({ disabled: true })).toBe(false);
    expect(resolveBasicAuthEnabled({ basic_enabled: false })).toBe(false);
    expect(() =>
      defineConfig({
        auth: { basic_enabled: true, disabled: true },
      }),
    ).toThrow("keja.config.ts auth.basic_enabled and auth.disabled conflict");
    expect(() =>
      defineConfig({
        auth: { basic_enabled: true },
      }),
    ).toThrow(
      "keja.config.ts auth credentials are required when basic_enabled is true",
    );
    expect(
      defineConfig({
        auth: {
          basic_enabled: false,
          cloudflare_access: { enabled: true },
        },
      }).auth.cloudflare_access.enabled,
    ).toBe(false);
  });

  it("reads Vault settings from config", () => {
    expect(
      defineConfig({
        vault: {
          enabled: true,
          address: "https://vault.example/",
          token: "s.token",
          namespace: "apps",
        },
      }).vault,
    ).toEqual({
      enabled: true,
      address: "https://vault.example",
      token: "s.token",
      namespace: "apps",
    });
    expect(defineConfig().vault).toEqual({ enabled: false });
  });

  it("reads grants and batch settings from config", () => {
    expect(
      defineConfig({
        grants: {
          enabled: true,
          mode: "transit",
          transit_key: "keja-grants",
        },
      }).grants,
    ).toEqual({
      enabled: true,
      mode: "transit",
      max_exp: 900,
      transit_key: "keja-grants",
      transit_mount: "transit",
    });
    expect(
      defineConfig({
        grants: {
          enabled: true,
          mode: "secret",
          secret: "test-secret",
        },
      }).grants,
    ).toEqual({
      enabled: true,
      mode: "secret",
      max_exp: 900,
      secret: "test-secret",
      secret_vault: null,
      secret_field: "secret",
    });
    expect(defineConfig({ batch: false }).batch).toEqual({ enabled: false });
    expect(defineConfig().grants).toEqual({ enabled: false });
    expect(defineConfig().batch).toEqual({ enabled: true });
  });
});

describe("loadConfig", () => {
  it("resolves the default paths from the project root", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "keja-config-"));
    await expect(loadConfig(root)).resolves.toEqual({
      config: null,
      name: null,
      env: null,
      argus: { enabled: false },
      auth: {
        basic_enabled: false,
        credentials: [],
        cloudflare_access: {
          enabled: false,
          team_domain: null,
          audience: null,
          bypass_in_dev: false,
          dev_identity: "dev@local",
        },
      },
      database: { enabled: false },
      vault: { enabled: false },
      grants: { enabled: false },
      batch: { enabled: true },
      versioning: path.resolve(root, "keja.versioning.ts"),
      public: path.resolve(root, "src/public"),
      service: path.resolve(root, "src/service"),
      jobs: path.resolve(root, "src/jobs"),
    });
  });

  it("resolves custom paths from the project root", () => {
    const root = path.resolve("app");
    expect(
      resolveProjectPaths(
        root,
        defineConfig({
          versioning: "versioning/api.ts",
          public_path: "http/public",
          service_path: "http/service",
          jobs_path: "http/jobs",
        }),
      ),
    ).toEqual({
      versioning: path.resolve(root, "versioning/api.ts"),
      public: path.resolve(root, "http/public"),
      service: path.resolve(root, "http/service"),
      jobs: path.resolve(root, "http/jobs"),
    });
  });
});
