import { projectError } from "../errors/framework-errors.ts";

const duration = /^(\d+)(ms|s|m|h|d)$/i;

export function parseEvery(value: number | string, jobName: string) {
  if (typeof value === "number") {
    if (!Number.isInteger(value) || value <= 0) {
      throw projectError(
        "invalidJob",
        `${jobName} every must be a positive integer number of milliseconds`,
      );
    }
    return value;
  }
  if (typeof value !== "string" || value.trim() === "") {
    throw projectError(
      "invalidJob",
      `${jobName} every must be a duration such as 30s, 5m, or 1h`,
    );
  }
  const match = value.trim().match(duration);
  if (!match?.[1] || !match[2]) {
    throw projectError(
      "invalidJob",
      `${jobName} every must be a duration such as 30s, 5m, or 1h`,
    );
  }
  const amount = Number(match[1]);
  if (!Number.isInteger(amount) || amount <= 0) {
    throw projectError(
      "invalidJob",
      `${jobName} every must be a positive duration`,
    );
  }
  const unit = match[2].toLowerCase();
  if (unit === "ms") {
    return amount;
  }
  if (unit === "s") {
    return amount * 1000;
  }
  if (unit === "m") {
    return amount * 60_000;
  }
  if (unit === "h") {
    return amount * 3_600_000;
  }
  return amount * 86_400_000;
}
