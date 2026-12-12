import { describe, expect, it } from "vitest";
import { z } from "zod";
import { defineRoute, redirect, response } from "./define.ts";

const ok = response({ code: 200, json: z.object({ id: z.string() }) });

describe("defineRoute", () => {
  it("rejects a method, a path, and a schema that are not usable", () => {
    expect(() =>
      route({
        method: "GET" as "get",
        path: "/posts",
        responses: { Ok: ok },
      }),
    ).toThrow("Method GET must be get, post, put, patch, or delete");
    expect(() =>
      route({
        method: "get",
        path: "posts",
        responses: { Ok: ok },
      }),
    ).toThrow("Path posts must start with /");
    expect(() =>
      route({
        method: "get",
        path: "/posts",
        responses: {
          Posts: response({
            code: 200,
            json: z.array(undefined as never),
          }),
        },
      }),
    ).toThrow("GET /posts response Posts must be a Zod schema");
  });

  it("accepts a nested path and a response array", () => {
    expect(() =>
      route({
        method: "get",
        path: "/orgs/:orgId/teams/:teamId",
        responses: {
          Teams: response({
            code: 200,
            json: z.object({
              teams: z.array(z.object({ id: z.string() })),
            }),
          }),
        },
      }),
    ).not.toThrow();
  });

  it("exposes request headers and cookies and chains respond setters", async () => {
    const defined = defineRoute({
      method: "get",
      path: "/session",
      version: "v1",
      responses: {
        Ok: response({ code: 200, json: z.object({ sid: z.string() }) }),
      },
      handler: ({ header, cookie, cookies, headers, respond }) => {
        expect(headers.get("x-trace")).toBe("abc");
        expect(header("X-Trace")).toBe("abc");
        expect(cookie("sid")).toBe("s1");
        expect(cookies.sid).toBe("s1");
        return respond
          .Ok({ sid: "s1" })
          .header("x-out", "1")
          .cookie("sid", "s2");
      },
    });
    const result = await defined.handle({
      fields: {},
      headers: new Headers({
        "x-trace": "abc",
        cookie: "sid=s1",
      }),
      cookies: { sid: "s1" },
      header: (name) => (name.toLowerCase() === "x-trace" ? "abc" : undefined),
      cookie: (name) => (name === "sid" ? "s1" : undefined),
    });
    expect(result.headers.get("x-out")).toBe("1");
    expect(result.headers.getSetCookie()).toContain("sid=s2");
    await expect(result.json()).resolves.toEqual({ sid: "s1" });
  });

  it("returns a redirect with cookies and rejects a bad location", async () => {
    const defined = defineRoute({
      method: "get",
      path: "/next",
      version: "v1",
      responses: {
        Next: redirect(),
      },
      handler: ({ respond }) =>
        respond
          .Next("https://app.example/home")
          .cookie("access_token", "token", {
            path: "/",
            httpOnly: true,
          }),
    });
    const result = await defined.handle({
      fields: {},
      headers: new Headers(),
      cookies: {},
      header: () => undefined,
      cookie: () => undefined,
    });
    expect(result.status).toBe(302);
    expect(result.headers.get("location")).toBe("https://app.example/home");
    expect(result.headers.getSetCookie()).toEqual([
      "access_token=token; Path=/; HttpOnly",
    ]);
    expect(defined.responses[0]).toMatchObject({
      code: 302,
      redirect: true,
      schema: null,
    });

    const invalid = defineRoute({
      method: "get",
      path: "/next",
      version: "v1",
      responses: {
        Next: redirect({ code: 303 }),
      },
      handler: ({ respond }) => respond.Next("javascript:alert(1)"),
    });
    const rejected = await invalid.handle({
      fields: {},
      headers: new Headers(),
      cookies: {},
      header: () => undefined,
      cookie: () => undefined,
    });
    expect(rejected.status).toBe(500);
    await expect(rejected.json()).resolves.toMatchObject({ code: 1004 });
  });
});

function route(definition: {
  method: "get" | "post" | "put" | "patch" | "delete";
  path: string;
  responses: Record<string, { code: number; json: z.ZodType }>;
}) {
  return defineRoute({
    ...definition,
    version: "v1",
    handler: () => new Response(),
  });
}
