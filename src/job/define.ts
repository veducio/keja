import { projectError } from "../errors/framework-errors.ts";
import { processBrand } from "../process/slot.ts";
import { type CronFields, parseCron } from "./cron.ts";
import { parseEvery } from "./interval.ts";

const jobBrand = processBrand("job");

export type JobDefinition = {
  name: string;
  everyMs: number | null;
  cron: string | null;
  cronFields: CronFields | null;
  runOnStart: boolean;
  critical: boolean;
  handler: () => void | Promise<void>;
};

export function defineJob(input: {
  name: string;
  every?: number | string;
  cron?: string;
  runOnStart?: boolean;
  critical?: boolean;
  handler: () => void | Promise<void>;
}): JobDefinition {
  if (typeof input.name !== "string" || input.name.trim() === "") {
    throw projectError("invalidJob", "Job name must be a non-empty string");
  }
  const name = input.name.trim();
  const hasEvery = input.every !== undefined;
  const hasCron = input.cron !== undefined;
  if (hasEvery === hasCron) {
    throw projectError(
      "invalidJob",
      `${name} must set exactly one of every or cron`,
    );
  }
  if (typeof input.handler !== "function") {
    throw projectError("invalidJob", `${name} handler must be a function`);
  }
  const everyMs = hasEvery
    ? parseEvery(input.every as number | string, name)
    : null;
  const cron =
    hasCron && typeof input.cron === "string" && input.cron.trim() !== ""
      ? input.cron.trim()
      : null;
  if (hasCron && cron === null) {
    throw projectError("invalidJob", `${name} cron must be a non-empty string`);
  }
  const cronFields = cron ? parseCron(cron, name) : null;
  return Object.assign(
    {
      name,
      everyMs,
      cron,
      cronFields,
      runOnStart: input.runOnStart === true,
      critical: input.critical === true,
      handler: input.handler,
    },
    { [jobBrand]: true as const },
  );
}

export function isJob(value: unknown): value is JobDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    jobBrand in value &&
    (value as Record<symbol, unknown>)[jobBrand] === true
  );
}
