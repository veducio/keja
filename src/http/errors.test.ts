import { describe, expect, it, vi } from "vitest";
import { z } from "zod";
import { cloudflareAccess } from "../access/cloudflare.ts";
import { frameworkErrors } from "../errors/framework-errors.ts";
import { defineRoute, response } from "../route/define.ts";
import { defineVersions } from "../versioning/define.ts";
import { createHttpApp } from "./create-app.ts";
import {
  defineHttpErrors,
  isHttpErrors,
  resolveFrameworkError,
  runWithHttpErrors,
} from "./errors.ts";

const versions = defineVersions({
  v1: { releasedAt: "2020-01-15" },
}).versions;

describe("defineHttpErrors", () => {
  it("keeps branded overrides", () => {
    const errors = defineHttpErrors({
      notFound: { status: 404, body: { error: "missing" } },
    });
    expect(isHttpErrors(errors)).toBe(true);
    expect(
      runWithHttpErrors(errors, () => resolveFrameworkError("notFound")),
    ).toEqual({ status: 404, body: { error: "missing" } });
  });

  it("lets a function see the default body", () => {
    const errors = defineHttpErrors({
      invalidRequest: ({ status, body }) => ({
        status: status + 1,
        body: { wrapped: body },
      }),
    });
    expect(
      runWithHttpErrors(errors, () =>
        resolveFrameworkError("invalidRequest", { issues: [1] }),
      ),
    ).toEqual({
      status: 401,
      body: {
        wrapped: { ...frameworkErrors.invalidRequest, issues: [1] },
      },
    });
  });

  it("rejects unknown keys and bad status codes", () => {
    expect(() => defineHttpErrors({ nope: { body: 1 } } as never)).toThrow(
      "nope is not a framework HTTP error",
    );
    expect(() => defineHttpErrors({ notFound: { status: 99 } })).toThrow(
      "notFound status must be an integer from 100 to 599",
    );
  });
});

describe("http error overrides", () => {
  it("overrides notFound on the app and leaves other keys default", async () => {
    const errors = defineHttpErrors({
      notFound: { status: 410, body: { gone: true } },
    });
    const app = createHttpApp({
      title: "Public",
      versions,
      routes: [
        defineRoute({
          method: "get",
          path: "/ready",
          version: "v1",
          responses: {
            Ok: response({
              code: 200,
              json: z.object({ ok: z.literal(true) }),
            }),
          },
          handler: ({ respond }) => respond.Ok({ ok: true }),
        }),
      ],
      errors,
    });
    const missing = await app.request("/v1/missing");
    expect(missing.status).toBe(410);
    await expect(missing.json()).resolves.toEqual({ gone: true });
    const badVersion = await app.request("/v9/ready");
    expect(badVersion.status).toBe(404);
    await expect(badVersion.json()).resolves.toEqual(
      frameworkErrors.unknownVersion,
    );
  });

  it("maps uncaught handler throws to internalError", async () => {
    const errors = defineHttpErrors({
      internalError: { status: 503, body: { down: true } },
    });
    const app = createHttpApp({
      title: "Public",
      versions,
      routes: [
        defineRoute({
          method: "get",
          path: "/boom",
          version: "v1",
          responses: {
            Ok: response({
              code: 200,
              json: z.object({ ok: z.literal(true) }),
            }),
          },
          handler: () => {
            throw new Error("secret");
          },
        }),
      ],
      errors,
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await app.request("/v1/boom");
    expect(result.status).toBe(503);
    await expect(result.json()).resolves.toEqual({ down: true });
    expect(error).toHaveBeenCalledWith(
      "GET /v1/boom",
      expect.objectContaining({ message: "secret" }),
    );
    error.mockRestore();
  });

  it("prints batch handler throws without returning them", async () => {
    const app = createHttpApp({
      title: "Public",
      versions,
      routes: [
        defineRoute({
          method: "get",
          path: "/boom",
          version: "v1",
          responses: {
            Ok: response({
              code: 200,
              json: z.object({ ok: z.literal(true) }),
            }),
          },
          handler: () => {
            throw new Error("batch secret");
          },
        }),
      ],
    });
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    const batch = await app.request("/v1/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requests: [{ method: "get", path: "/boom" }],
      }),
    });
    expect(batch.status).toBe(207);
    await expect(batch.json()).resolves.toEqual({
      results: [{ status: 500, body: frameworkErrors.internalError }],
    });
    expect(error).toHaveBeenCalledWith(
      "GET /v1/boom",
      expect.objectContaining({ message: "batch secret" }),
    );
    error.mockRestore();
  });

  it("applies overrides to batch item results", async () => {
    const errors = defineHttpErrors({
      notFound: { status: 404, body: { missing: true } },
    });
    const app = createHttpApp({
      title: "Public",
      versions,
      routes: [
        defineRoute({
          method: "get",
          path: "/ready",
          version: "v1",
          responses: {
            Ok: response({
              code: 200,
              json: z.object({ ok: z.literal(true) }),
            }),
          },
          handler: ({ respond }) => respond.Ok({ ok: true }),
        }),
      ],
      errors,
    });
    const batch = await app.request("/v1/batch", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        requests: [{ method: "get", path: "/missing" }],
      }),
    });
    expect(batch.status).toBe(207);
    await expect(batch.json()).resolves.toEqual({
      results: [{ status: 404, body: { missing: true } }],
    });
  });

  it("honors accessDenied overrides while Access runs", async () => {
    const errors = defineHttpErrors({
      accessDenied: { status: 403, body: { denied: true } },
    });
    const app = createHttpApp({
      title: "Public",
      versions,
      routes: [
        defineRoute({
          method: "get",
          path: "/secure",
          version: "v1",
          middleware: [
            cloudflareAccess({
              team: "example.cloudflareaccess.com",
              audience: "aud",
            }),
          ],
          responses: {
            Ok: response({
              code: 200,
              json: z.object({ ok: z.literal(true) }),
            }),
          },
          handler: ({ respond }) => respond.Ok({ ok: true }),
        }),
      ],
      errors,
    });
    const result = await app.request("/v1/secure");
    expect(result.status).toBe(403);
    await expect(result.json()).resolves.toEqual({ denied: true });
  });
});
