import { describe, expect, expectTypeOf, it } from "vitest";
import { z } from "zod";
import { KejaResponse } from "../http/response.ts";
import { defineRoute, response } from "./define.ts";
import {
  defineMiddleware,
  middlewareList,
  runMiddleware,
} from "./middleware.ts";

const context = {
  request: new Request("http://127.0.0.1/v1/items/ada"),
  version: "v1",
  params: { id: "ada" },
};

describe("defineMiddleware fields", () => {
  it("keeps fields when the middleware also returns another response", () => {
    const route = sessionRoute(false);
    expect(route.path).toBe("/oauth/userinfo");
  });
});

function sessionRoute(fail: boolean) {
  const subject: string = "ada";
  const scope: string = "openid";
  return defineRoute({
    method: "get",
    path: "/oauth/userinfo",
    version: "v1",
    middleware: [
      defineMiddleware(async ({ next }) => {
        if (fail) return new Response();
        const current = await next({ subject, scope });
        current.headers.set("x-keja", "1");
        if (!(current instanceof KejaResponse)) return current;
        return current.header("cache-control", "no-store");
      }),
      defineMiddleware(async ({ next }) => next()),
    ],
    responses: {
      Claims: response({
        code: 200,
        json: z.object({ sub: z.string() }),
      }),
    },
    handler: ({ subject: sessionSubject, scope: sessionScope, respond }) => {
      expectTypeOf(sessionSubject).toEqualTypeOf<string>();
      expectTypeOf(sessionScope).toEqualTypeOf<string>();
      return respond.Claims({ sub: `${sessionSubject}:${sessionScope}` });
    },
  });
}

describe("middlewareList", () => {
  it("accepts one middleware or a list of them", () => {
    const step = defineMiddleware(async ({ next }) => next());
    expect(middlewareList(step)).toEqual([step]);
    expect(middlewareList([step, step])).toEqual([step, step]);
    expect(middlewareList({})).toBeNull();
  });
});

describe("runMiddleware", () => {
  it("rejects a second next() call", async () => {
    const step = defineMiddleware(async ({ next }) => {
      await next();
      return next();
    });
    await expect(
      runMiddleware(
        [{ definition: step, allowFields: true }],
        context,
        () => new Response(),
      ),
    ).rejects.toThrow("next() was already called");
  });

  it("rejects values passed by server middleware", async () => {
    const step = defineMiddleware(async ({ next }) => next({ user: "ada" }));
    await expect(
      runMiddleware(
        [{ definition: step, allowFields: false }],
        context,
        () => new Response(),
      ),
    ).rejects.toThrow("Server middleware cannot pass values to next()");
  });

  it("rejects handler fields named params, query, body, respond, headers, cookies, header, or cookie", async () => {
    for (const key of [
      "params",
      "query",
      "body",
      "respond",
      "headers",
      "cookies",
      "header",
      "cookie",
    ] as const) {
      const step = defineMiddleware(async ({ next }) =>
        next({ [key]: true } as never),
      );
      await expect(
        runMiddleware(
          [{ definition: step, allowFields: true }],
          context,
          () => new Response(),
        ),
      ).rejects.toThrow(`Middleware cannot pass reserved field ${key}`);
    }
  });

  it("rejects next() when the rest of the chain does not return a Response", async () => {
    const step = defineMiddleware(async ({ next }) => {
      const response = await next();
      return response;
    });
    await expect(
      runMiddleware(
        [{ definition: step, allowFields: true }],
        context,
        () => undefined as never,
      ),
    ).rejects.toThrow("next() must resolve to a Response");
  });
});
