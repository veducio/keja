# Bun Version Gate Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Fail fast with a clear message when Bun is missing or below 1.4.4, and print usable text for non-Error throwables instead of `Failed to start`.

**Architecture:** Extend `checkBun` as the single version gate. Call it from CLI entry before commands and keep it as the first self-test step. Teach `formatUnknownFailure` to read `.message` / `String(error)` for values that are not `instanceof Error`.

**Tech Stack:** TypeScript, Bun, Vitest, existing Keja self-test + CLI error formatting.

## Global Constraints

- Minimum Bun version is exactly `1.4.4`.
- No new `ProjectError` codes for Bun; use SELF TEST failure UX.
- CLI early gate runs Bun check only (not full env self-test).
- Do not add code comments.
- Do not create git commits unless the user explicitly asks.

## File map

- Modify: `src/self-test/checks.ts` — `minBunVersion`, version compare, stricter `checkBun`
- Modify: `src/self-test/run.test.ts` — cover version failures / update success assumptions
- Modify: `src/cli/run-project.ts` — `formatUnknownFailure` for non-Error objects
- Modify: `src/cli/run-project.test.ts` — ResolveMessage-like cases
- Modify: `src/cli/index.ts` — early Bun gate before `runMain`
- Modify: `docs/install.md` — Bun 1.4.4+

---

### Task 1: Version-aware `checkBun`

**Files:**

- Modify: `src/self-test/checks.ts`
- Modify: `src/self-test/run.test.ts`

**Interfaces:**

- Produces: `export const minBunVersion = "1.4.4"`
- Produces: `checkBun(runtime)` fails when version `< 1.4.4` or unparseable

- [ ] **Step 1: Write the failing tests**

Add to `src/self-test/run.test.ts` (import `checkBun`, `minBunVersion` from `./checks.ts`):

```ts
describe("checkBun", () => {
  it("rejects versions below the minimum", () => {
    expect(checkBun({ version: "1.2.15" })).toEqual({
      ok: false,
      error:
        "Bun 1.2.15 is below the minimum required version 1.4.4\nUpgrade with bun upgrade (or reinstall from bun.sh)",
    });
  });

  it("accepts the minimum version and newer", () => {
    expect(checkBun({ version: minBunVersion })).toEqual({
      ok: true,
      version: minBunVersion,
    });
    expect(checkBun({ version: "1.5.0" })).toEqual({
      ok: true,
      version: "1.5.0",
    });
  });

  it("rejects unparseable versions", () => {
    expect(checkBun({ version: "not-a-version" })).toEqual({
      ok: false,
      error: "Bun version not-a-version could not be parsed",
    });
  });
});
```

Keep the existing “Process is not running in Bun” test via `runSelfTest`.

- [ ] **Step 2: Run tests to verify they fail**

Run: `bunx vitest run src/self-test/run.test.ts`
Expected: FAIL on the new `checkBun` cases (old `checkBun` accepts any non-empty version).

- [ ] **Step 3: Implement version check**

In `src/self-test/checks.ts`:

```ts
export const minBunVersion = "1.4.4";

export function checkBun(runtime: BunRuntime | undefined): BunCheck {
  if (
    runtime == null ||
    typeof runtime.version !== "string" ||
    runtime.version === ""
  ) {
    return { ok: false, error: "Process is not running in Bun" };
  }
  const parsed = parseSemverCore(runtime.version);
  if (!parsed) {
    return {
      ok: false,
      error: `Bun version ${runtime.version} could not be parsed`,
    };
  }
  if (compareSemverCore(parsed, parseSemverCore(minBunVersion)!) < 0) {
    return {
      ok: false,
      error: `Bun ${runtime.version} is below the minimum required version ${minBunVersion}\nUpgrade with bun upgrade (or reinstall from bun.sh)`,
    };
  }
  return { ok: true, version: runtime.version };
}

function parseSemverCore(version: string) {
  const match = /^(\d+)\.(\d+)\.(\d+)/.exec(version.trim());
  if (!match) {
    return null;
  }
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
  };
}

function compareSemverCore(
  left: { major: number; minor: number; patch: number },
  right: { major: number; minor: number; patch: number },
) {
  if (left.major !== right.major) {
    return left.major - right.major;
  }
  if (left.minor !== right.minor) {
    return left.minor - right.minor;
  }
  return left.patch - right.patch;
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bunx vitest run src/self-test/run.test.ts`
Expected: PASS

---

### Task 2: Clearer `formatUnknownFailure`

**Files:**

- Modify: `src/cli/run-project.ts`
- Modify: `src/cli/run-project.test.ts`

**Interfaces:**

- Consumes: existing `formatUnknownFailure(error: unknown): string`
- Produces: non-Error objects with `.message` print that message

- [ ] **Step 1: Write the failing tests**

Add to `src/cli/run-project.test.ts`:

```ts
it("prints ResolveMessage-like objects instead of Failed to start", () => {
  const failure = {
    name: "ResolveMessage",
    message:
      "Cannot find package 'keja:C:\\\\app\\\\keja.config.ts?keja=1' from 'C:\\\\app'",
  };
  expect(formatUnknownFailure(failure)).toBe(failure.message);
  expect(readProjectFailure(failure)).toEqual({
    scope: "Project",
    detail: failure.message,
  });
});

it("keeps Failed to start when there is no usable message", () => {
  expect(formatUnknownFailure({})).toBe("Failed to start");
  expect(formatUnknownFailure(null)).toBe("Failed to start");
});
```

- [ ] **Step 2: Run tests to verify they fail**

Run: `bunx vitest run src/cli/run-project.test.ts`
Expected: FAIL — current code returns `Failed to start` for non-Errors.

- [ ] **Step 3: Implement formatting**

Replace `formatUnknownFailure` in `src/cli/run-project.ts` with:

```ts
export function formatUnknownFailure(error: unknown) {
  if (!(error instanceof Error)) {
    if (
      typeof error === "object" &&
      error !== null &&
      "message" in error &&
      typeof (error as { message: unknown }).message === "string" &&
      (error as { message: string }).message !== ""
    ) {
      return (error as { message: string }).message;
    }
    if (typeof error === "string" && error !== "") {
      return error;
    }
    const text = String(error);
    if (text !== "" && text !== "[object Object]") {
      return text;
    }
    return "Failed to start";
  }
  const nested = nestedFailures(error);
  if (nested.length === 0) {
    return error.message;
  }
  return [
    error.message,
    ...nested.map((item) => formatNestedFailure(item)),
  ].join("\n");
}
```

- [ ] **Step 4: Run tests to verify they pass**

Run: `bunx vitest run src/cli/run-project.test.ts`
Expected: PASS

---

### Task 3: CLI early Bun gate + docs

**Files:**

- Modify: `src/cli/index.ts`
- Modify: `docs/install.md`

**Interfaces:**

- Consumes: `checkBun` from `../self-test/checks.ts`
- Consumes: `formatSelfTest` from `../self-test/run.ts`

- [ ] **Step 1: Add CLI gate**

In `src/cli/index.ts`, after `printStartup()` and before `runMain(main)`:

```ts
import { checkBun } from "../self-test/checks.ts";
import { formatSelfTest } from "../self-test/run.ts";

printStartup();
const bun = checkBun(globalThis.Bun);
if (!bun.ok) {
  console.error(
    formatSelfTest(
      { ok: false, step: "bun", error: bun.error },
      process.stderr.isTTY === true,
    ),
  );
  process.exit(1);
}
runMain(main);
```

- [ ] **Step 2: Align install docs**

In `docs/install.md`, change the prerequisite line from Bun 1.4+ to Bun 1.4.4+.

- [ ] **Step 3: Run focused verification**

Run:

```bash
bunx vitest run src/self-test/run.test.ts src/cli/run-project.test.ts
```

Expected: PASS

Manually sanity-check (optional): with system Bun `< 1.4.4`, `bun src/cli/index.ts dev` should print SELF TEST Bun failure and exit before project load.
