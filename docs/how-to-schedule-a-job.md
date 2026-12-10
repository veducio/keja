---

title: How to schedule a job
description: Run work on an interval or cron schedule inside the Keja process.
---

Add an in-process background job that runs on a fixed interval or a UTC cron expression.

## Prerequisites

- A project from [Install](/install) that runs with `bun run dev` or `bun run start`

## Steps

### 1. Create a job file

Default folder is `src/jobs` (or your `jobs_path`). One file per job. Missing folder means no jobs.

```ts
import { defineJob } from "@veducio/keja";

export default defineJob({
  name: "purge-expired",
  every: "5m",
  handler: async () => {
    // ...
  },
});
```

`every` is a positive millisecond number, or a duration string (`30s`, `5m`, `1h`, `1d`).

### 2. Or use a cron schedule

Set `cron` instead of `every`. Use a standard five-field UTC expression (`minute hour day month weekday`).

```ts
import { defineJob } from "@veducio/keja";

export default defineJob({
  name: "nightly-report",
  cron: "0 3 * * *",
  runOnStart: false,
  critical: false,
  handler: async () => {
    // ...
  },
});
```

Exactly one of `every` or `cron` is required. `name` must be unique across loaded jobs.

### 3. Confirm it loads

With `keja dev` running, save the file. You should see `reloading...` then `no issues found`. The scheduler restarts with the new jobs after HTTP is up.

Optional flags:

- `runOnStart: true` — run once as soon as the scheduler starts (default `false`)
- `critical: true` — log and exit the process with code `1` on handler failure (default log and continue)

## Done

Jobs run in each Keja process independently. If you run multiple replicas, each replica schedules the same jobs; there is no distributed lock in v1. Field rules: [Jobs](/jobs).
