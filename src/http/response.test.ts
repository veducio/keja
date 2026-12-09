import { describe, expect, it } from "vitest";
import { KejaResponse, kejaJson } from "./response.ts";

describe("KejaResponse", () => {
  it("chains header and cookie setters onto a JSON response", () => {
    const response = kejaJson({ ok: true }, { status: 200 })
      .header("x-trace", "1")
      .cookie("sid", "abc", { path: "/", httpOnly: true })
      .clearCookie("old", { path: "/" });

    expect(response).toBeInstanceOf(Response);
    expect(response).toBeInstanceOf(KejaResponse);
    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toContain("application/json");
    expect(response.headers.get("x-trace")).toBe("1");
    expect(response.headers.getSetCookie()).toEqual([
      "sid=abc; Path=/; HttpOnly",
      "old=; Path=/; Max-Age=0",
    ]);
  });
});
