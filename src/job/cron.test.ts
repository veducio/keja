import { describe, expect, it } from "vitest";
import { cronMatches, cronMinuteKey, parseCron } from "./cron.ts";

describe("cron", () => {
  it("matches a five-field UTC expression", () => {
    const fields = parseCron("*/5 9-17 * * 1-5", "work");
    expect(cronMatches(fields, new Date("2026-03-10T09:05:00.000Z"))).toBe(
      true,
    );
    expect(cronMatches(fields, new Date("2026-03-10T09:06:00.000Z"))).toBe(
      false,
    );
    expect(cronMatches(fields, new Date("2026-03-14T09:05:00.000Z"))).toBe(
      false,
    );
  });

  it("treats weekday 7 as Sunday", () => {
    const fields = parseCron("0 0 * * 7", "sunday");
    expect(cronMatches(fields, new Date("2026-03-15T00:00:00.000Z"))).toBe(
      true,
    );
  });

  it("builds a stable minute key", () => {
    expect(cronMinuteKey(new Date("2026-03-10T09:05:30.000Z"))).toBe(
      "2026-03-10-09-05",
    );
  });

  it("rejects an invalid field", () => {
    expect(() => parseCron("* * * *", "x")).toThrow(
      "x cron must have 5 fields",
    );
    expect(() => parseCron("60 * * * *", "x")).toThrow(
      "x cron minute is out of range",
    );
  });
});
