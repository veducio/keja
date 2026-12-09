import { describe, expect, it } from "vitest";
import {
  parseCookies,
  serializeClearCookie,
  serializeCookie,
} from "./cookies.ts";

describe("parseCookies", () => {
  it("parses a Cookie header into a map", () => {
    expect(parseCookies("a=1; b=two")).toEqual({ a: "1", b: "two" });
  });

  it("keeps the last value when names repeat", () => {
    expect(parseCookies("a=1; a=2")).toEqual({ a: "2" });
  });

  it("decodes percent-encoded names and values", () => {
    expect(parseCookies("a%20b=hello%20world")).toEqual({
      "a b": "hello world",
    });
  });

  it("returns an empty object for missing or blank headers", () => {
    expect(parseCookies(null)).toEqual({});
    expect(parseCookies("")).toEqual({});
    expect(parseCookies("   ")).toEqual({});
  });
});

describe("serializeCookie", () => {
  it("encodes name and value", () => {
    expect(serializeCookie("a b", "hello world")).toBe("a%20b=hello%20world");
  });

  it("appends standard attributes", () => {
    expect(
      serializeCookie("sid", "abc", {
        path: "/",
        domain: "example.com",
        maxAge: 60,
        httpOnly: true,
        secure: true,
        sameSite: "Lax",
        priority: "High",
      }),
    ).toBe(
      "sid=abc; Path=/; Domain=example.com; Max-Age=60; HttpOnly; Secure; SameSite=Lax; Priority=High",
    );
  });

  it("serializes Expires as UTC HTTP date", () => {
    const expires = new Date(Date.UTC(2026, 0, 2, 3, 4, 5));
    expect(serializeCookie("sid", "abc", { expires })).toBe(
      "sid=abc; Expires=Fri, 02 Jan 2026 03:04:05 GMT",
    );
  });
});

describe("serializeClearCookie", () => {
  it("emits an expired empty cookie", () => {
    expect(serializeClearCookie("sid", { path: "/" })).toBe(
      "sid=; Path=/; Max-Age=0",
    );
  });
});
