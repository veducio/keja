---

title: Jobs
description: defineJob fields, jobs_path, and in-process scheduling rules.
---

A job is a `defineJob` export under `jobs_path`. Keja loads `*.ts` files (skips `*.test.ts`), starts the scheduler after HTTP listen, and restarts it on `keja dev` reload.

## `defineJob`

```ts
import { defineJob } from "@veducio/keja";

export default defineJob({
  name: "purge-expired",
  every: "5m",
  runOnStart: false,
  critical: false,
  handler: async () => {},
});
```

| Field        | Required                         | Description                                                                  |
| ------------ | -------------------------------- | ---------------------------------------------------------------------------- |
| `name`       | yes                              | Non-empty; unique across loaded jobs                                         |
| `every`      | exactly one of `every` \| `cron` | Positive ms number, or `Ns` / `Nm` / `Nh` / `Nd` (also `Nms`)                |
| `cron`       | exactly one of `every` \| `cron` | Five-field UTC cron: `minute hour day month weekday`                         |
| `handler`    | yes                              | Sync or async function                                                       |
| `runOnStart` | no                               | Default `false`. When `true`, run once when the scheduler starts             |
| `critical`   | no                               | Default `false`. When `true`, a thrown error exits the process with code `1` |

Empty job file / no `defineJob` export → `2032`. Bad definition → `2031`. Duplicate `name` → `2033`.

## `jobs_path`

| Field       | Default    | Description                                      |
| ----------- | ---------- | ------------------------------------------------ |
| `jobs_path` | `src/jobs` | Folder of job modules. Missing folder → no jobs. |

## Runtime

- Interval jobs use `setInterval` (unrefed).
- Cron jobs poll every second and fire at most once per matching UTC minute.
- If a previous run is still active, the next tick is skipped.
- Non-critical failures are logged; scheduling continues.
- Critical failures are logged, then `process.exit(1)`.
- Each process schedules independently. Multiple replicas duplicate runs; v1 has no distributed lock.

How-to: [How to schedule a job](/how-to-schedule-a-job).
