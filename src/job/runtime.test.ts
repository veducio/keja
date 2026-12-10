import { afterEach, describe, expect, it, vi } from "vitest";
import { defineJob } from "./define.ts";
import { startJobScheduler } from "./runtime.ts";

afterEach(() => {
  vi.useRealTimers();
});

describe("startJobScheduler", () => {
  it("skips a tick while the previous run is still active", async () => {
    vi.useFakeTimers();
    let resolveRun: (() => void) | undefined;
    let starts = 0;
    const job = defineJob({
      name: "slow",
      every: 1000,
      handler: () =>
        new Promise<void>((resolve) => {
          starts += 1;
          resolveRun = resolve;
        }),
    });
    const scheduler = startJobScheduler([job]);
    await vi.advanceTimersByTimeAsync(1000);
    expect(starts).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    expect(starts).toBe(1);
    resolveRun?.();
    await Promise.resolve();
    await vi.advanceTimersByTimeAsync(1000);
    expect(starts).toBe(2);
    scheduler.stop();
  });

  it("logs a non-critical failure and keeps scheduling", async () => {
    vi.useFakeTimers();
    const logError = vi.fn();
    const exit = vi.fn();
    const job = defineJob({
      name: "flaky",
      every: 1000,
      handler: async () => {
        throw new Error("boom");
      },
    });
    const scheduler = startJobScheduler([job], { logError, exit });
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.resolve();
    expect(logError).toHaveBeenCalledWith(
      "Job flaky failed",
      expect.any(Error),
    );
    expect(exit).not.toHaveBeenCalled();
    scheduler.stop();
  });

  it("exits when a critical job fails", async () => {
    vi.useFakeTimers();
    const logError = vi.fn();
    const exit = vi.fn();
    const job = defineJob({
      name: "must-work",
      every: 1000,
      critical: true,
      handler: async () => {
        throw new Error("fatal");
      },
    });
    const scheduler = startJobScheduler([job], { logError, exit });
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.resolve();
    expect(exit).toHaveBeenCalledWith(1);
    scheduler.stop();
  });

  it("runs once immediately when runOnStart is set", async () => {
    let starts = 0;
    const job = defineJob({
      name: "boot",
      every: 60_000,
      runOnStart: true,
      handler: async () => {
        starts += 1;
      },
    });
    const scheduler = startJobScheduler([job]);
    await Promise.resolve();
    expect(starts).toBe(1);
    scheduler.stop();
  });

  it("fires a due cron minute once", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-03-10T12:00:00.000Z"));
    let starts = 0;
    const job = defineJob({
      name: "noon",
      cron: "0 12 * * *",
      handler: async () => {
        starts += 1;
      },
    });
    const scheduler = startJobScheduler([job], {
      now: () => new Date(),
    });
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.resolve();
    expect(starts).toBe(1);
    await vi.advanceTimersByTimeAsync(1000);
    await Promise.resolve();
    expect(starts).toBe(1);
    scheduler.stop();
  });
});
