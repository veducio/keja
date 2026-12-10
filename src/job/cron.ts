import { projectError } from "../errors/framework-errors.ts";

export type CronFields = {
  minute: ReadonlySet<number>;
  hour: ReadonlySet<number>;
  dayOfMonth: ReadonlySet<number>;
  month: ReadonlySet<number>;
  dayOfWeek: ReadonlySet<number>;
};

export function parseCron(value: string, jobName: string): CronFields {
  const parts = value.trim().split(/\s+/);
  if (parts.length !== 5) {
    throw projectError(
      "invalidJob",
      `${jobName} cron must have 5 fields (minute hour day month weekday)`,
    );
  }
  return {
    minute: parseField(parts[0] ?? "", 0, 59, jobName, "minute"),
    hour: parseField(parts[1] ?? "", 0, 23, jobName, "hour"),
    dayOfMonth: parseField(parts[2] ?? "", 1, 31, jobName, "day"),
    month: parseField(parts[3] ?? "", 1, 12, jobName, "month"),
    dayOfWeek: parseWeekday(parts[4] ?? "", jobName),
  };
}

export function cronMatches(fields: CronFields, date: Date) {
  const minute = date.getUTCMinutes();
  const hour = date.getUTCHours();
  const dayOfMonth = date.getUTCDate();
  const month = date.getUTCMonth() + 1;
  const dayOfWeek = date.getUTCDay();
  return (
    fields.minute.has(minute) &&
    fields.hour.has(hour) &&
    fields.dayOfMonth.has(dayOfMonth) &&
    fields.month.has(month) &&
    fields.dayOfWeek.has(dayOfWeek)
  );
}

export function cronMinuteKey(date: Date) {
  return [
    date.getUTCFullYear(),
    String(date.getUTCMonth() + 1).padStart(2, "0"),
    String(date.getUTCDate()).padStart(2, "0"),
    String(date.getUTCHours()).padStart(2, "0"),
    String(date.getUTCMinutes()).padStart(2, "0"),
  ].join("-");
}

function parseWeekday(value: string, jobName: string) {
  const values = parseField(value, 0, 7, jobName, "weekday");
  const days = new Set<number>();
  for (const day of values) {
    days.add(day === 7 ? 0 : day);
  }
  return days;
}

function parseField(
  value: string,
  min: number,
  max: number,
  jobName: string,
  field: string,
) {
  const values = new Set<number>();
  for (const part of value.split(",")) {
    const match = part.match(/^(?:\*|(\d+)(?:-(\d+))?)(?:\/(\d+))?$/);
    if (!match) {
      throw projectError(
        "invalidJob",
        `${jobName} cron ${field} is invalid: ${part}`,
      );
    }
    const start = part.startsWith("*") ? min : Number(match[1]);
    const end = part.startsWith("*")
      ? max
      : match[2] !== undefined
        ? Number(match[2])
        : start;
    const step = match[3] !== undefined ? Number(match[3]) : 1;
    if (
      !Number.isInteger(start) ||
      !Number.isInteger(end) ||
      !Number.isInteger(step) ||
      step <= 0 ||
      start < min ||
      end > max ||
      start > end
    ) {
      throw projectError(
        "invalidJob",
        `${jobName} cron ${field} is out of range: ${part}`,
      );
    }
    for (let current = start; current <= end; current += step) {
      values.add(current);
    }
  }
  return values;
}
