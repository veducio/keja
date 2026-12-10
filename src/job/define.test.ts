import { describe, expect, it } from "vitest";
import { defineJob, isJob } from "./define.ts";

describe("defineJob", () => {
  it("keeps an interval job", () => {
    const job = defineJob({
      name: "purge-expired",
      every: "5m",
      handler: async () => {},
    });
    expect(isJob(job)).toBe(true);
    expect(job).toMatchObject({
      name: "purge-expired",
      everyMs: 300_000,
      cron: null,
      runOnStart: false,
      critical: false,
    });
  });

  it("keeps a cron job", () => {
    const job = defineJob({
      name: "nightly",
      cron: "0 3 * * *",
      runOnStart: true,
      critical: true,
      handler: () => {},
    });
    expect(job.everyMs).toBeNull();
    expect(job.cron).toBe("0 3 * * *");
    expect(job.cronFields?.minute.has(0)).toBe(true);
    expect(job.runOnStart).toBe(true);
    expect(job.critical).toBe(true);
  });

  it("parses every as milliseconds or a duration", () => {
    expect(
      defineJob({ name: "a", every: 1500, handler: () => {} }).everyMs,
    ).toBe(1500);
    expect(
      defineJob({ name: "b", every: "30s", handler: () => {} }).everyMs,
    ).toBe(30_000);
    expect(
      defineJob({ name: "c", every: "2h", handler: () => {} }).everyMs,
    ).toBe(7_200_000);
    expect(
      defineJob({ name: "d", every: "1d", handler: () => {} }).everyMs,
    ).toBe(86_400_000);
  });

  it("rejects a missing schedule, both schedules, and a blank name", () => {
    expect(() => defineJob({ name: "x", handler: () => {} } as never)).toThrow(
      "x must set exactly one of every or cron",
    );
    expect(() =>
      defineJob({
        name: "x",
        every: "1m",
        cron: "* * * * *",
        handler: () => {},
      }),
    ).toThrow("x must set exactly one of every or cron");
    expect(() =>
      defineJob({ name: "  ", every: "1m", handler: () => {} }),
    ).toThrow("Job name must be a non-empty string");
    expect(() => defineJob({ name: "x", every: 0, handler: () => {} })).toThrow(
      "x every must be a positive integer number of milliseconds",
    );
    expect(() =>
      defineJob({ name: "x", every: "soon", handler: () => {} }),
    ).toThrow("x every must be a duration such as 30s, 5m, or 1h");
    expect(() =>
      defineJob({ name: "x", cron: "bad", handler: () => {} }),
    ).toThrow("x cron must have 5 fields");
  });
});
