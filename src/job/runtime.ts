import { cronMatches, cronMinuteKey } from "./cron.ts";
import type { JobDefinition } from "./define.ts";

export type JobSchedulerOptions = {
  logError?: (message: string, error: unknown) => void;
  exit?: (code: number) => void;
  now?: () => Date;
};

export type JobScheduler = {
  stop: () => void;
};

export function startJobScheduler(
  jobs: readonly JobDefinition[],
  options: JobSchedulerOptions = {},
): JobScheduler {
  const stops: Array<() => void> = [];
  for (const job of jobs) {
    stops.push(startOneJob(job, options));
  }
  return {
    stop() {
      for (const stop of stops) {
        stop();
      }
    },
  };
}

function startOneJob(job: JobDefinition, options: JobSchedulerOptions) {
  let running = false;
  let stopped = false;
  let lastCronKey: string | null = null;
  const timers: Array<ReturnType<typeof setInterval>> = [];

  const run = () => {
    if (stopped || running) {
      return;
    }
    running = true;
    Promise.resolve()
      .then(() => job.handler())
      .catch((error: unknown) => {
        const message = `Job ${job.name} failed`;
        (options.logError ?? defaultLogError)(message, error);
        if (job.critical) {
          (options.exit ?? defaultExit)(1);
        }
      })
      .finally(() => {
        running = false;
      });
  };

  if (job.runOnStart) {
    run();
  }

  if (job.everyMs !== null) {
    const timer = setInterval(run, job.everyMs);
    timer.unref?.();
    timers.push(timer);
  }

  if (job.cronFields !== null) {
    const cronFields = job.cronFields;
    const timer = setInterval(() => {
      const date = (options.now ?? (() => new Date()))();
      const key = cronMinuteKey(date);
      if (key === lastCronKey) {
        return;
      }
      if (!cronMatches(cronFields, date)) {
        return;
      }
      lastCronKey = key;
      run();
    }, 1000);
    timer.unref?.();
    timers.push(timer);
  }

  return () => {
    stopped = true;
    for (const timer of timers) {
      clearInterval(timer);
    }
  };
}

function defaultLogError(message: string, error: unknown) {
  console.error(message, error);
}

function defaultExit(code: number) {
  process.exit(code);
}
