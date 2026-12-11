import { AsyncLocalStorage } from "node:async_hooks";
import {
  frameworkError,
  frameworkErrors,
  projectError,
} from "../errors/framework-errors.ts";
import { processBrand } from "../process/slot.ts";

const httpErrorsBrand = processBrand("http-errors");

export type FrameworkErrorKey = keyof typeof frameworkErrors;

export type HttpErrorOverride = {
  status?: number;
  body?: unknown;
};

export type HttpErrorOverrideInput =
  | HttpErrorOverride
  | ((defaults: { status: number; body: unknown }) => HttpErrorOverride);

export type HttpErrorsDefinition = {
  overrides: Partial<Record<FrameworkErrorKey, HttpErrorOverrideInput>>;
};

const defaultStatus: Record<FrameworkErrorKey, number> = {
  notFound: 404,
  unknownVersion: 404,
  invalidRequest: 400,
  invalidResponse: 500,
  accessDenied: 401,
  methodNotAllowed: 405,
  internalError: 500,
};

const storage = new AsyncLocalStorage<HttpErrorsDefinition>();

export function defineHttpErrors(
  input: Partial<Record<FrameworkErrorKey, HttpErrorOverrideInput>> = {},
): HttpErrorsDefinition {
  if (typeof input !== "object" || input === null || Array.isArray(input)) {
    throw projectError(
      "invalidErrorsFile",
      "defineHttpErrors(...) expects an object of overrides",
    );
  }
  const overrides: Partial<Record<FrameworkErrorKey, HttpErrorOverrideInput>> =
    {};
  for (const [key, value] of Object.entries(input)) {
    if (!(key in frameworkErrors)) {
      throw projectError(
        "invalidErrorsFile",
        `${key} is not a framework HTTP error`,
      );
    }
    overrides[key as FrameworkErrorKey] = readOverride(
      key as FrameworkErrorKey,
      value,
    );
  }
  return Object.assign({ overrides }, { [httpErrorsBrand]: true as const });
}

export function isHttpErrors(value: unknown): value is HttpErrorsDefinition {
  return (
    typeof value === "object" &&
    value !== null &&
    httpErrorsBrand in value &&
    (value as Record<symbol, unknown>)[httpErrorsBrand] === true
  );
}

export function runWithHttpErrors<Result>(
  errors: HttpErrorsDefinition,
  run: () => Result,
): Result {
  return storage.run(errors, run);
}

export function resolveFrameworkError(
  key: FrameworkErrorKey,
  extra?: Record<string, unknown>,
) {
  const status = defaultStatus[key];
  const body = frameworkError(key, extra);
  const override = activeHttpErrors().overrides[key];
  if (override === undefined) {
    return { status, body };
  }
  const resolved =
    typeof override === "function" ? override({ status, body }) : override;
  return {
    status: resolved.status ?? status,
    body: resolved.body !== undefined ? resolved.body : body,
  };
}

export function frameworkResponse(
  key: FrameworkErrorKey,
  extra?: Record<string, unknown>,
) {
  const resolved = resolveFrameworkError(key, extra);
  return Response.json(resolved.body, { status: resolved.status });
}

export function logRuntimeError(method: string, path: string, error: unknown) {
  console.error(`${method.toUpperCase()} ${path}`, error);
}

const emptyErrors = defineHttpErrors({});

function activeHttpErrors() {
  return storage.getStore() ?? emptyErrors;
}

function readOverride(key: FrameworkErrorKey, value: unknown) {
  if (typeof value === "function") {
    return value as HttpErrorOverrideInput;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) {
    throw projectError(
      "invalidErrorsFile",
      `${key} override must be an object or a function`,
    );
  }
  const record = value as Record<string, unknown>;
  if (
    record.status !== undefined &&
    (!Number.isInteger(record.status) ||
      (record.status as number) < 100 ||
      (record.status as number) > 599)
  ) {
    throw projectError(
      "invalidErrorsFile",
      `${key} status must be an integer from 100 to 599`,
    );
  }
  if ("status" in record || "body" in record) {
    const known = new Set(["status", "body"]);
    for (const field of Object.keys(record)) {
      if (!known.has(field)) {
        throw projectError(
          "invalidErrorsFile",
          `${key} override has unknown field ${field}`,
        );
      }
    }
  }
  return {
    status: record.status as number | undefined,
    body: record.body,
  };
}
