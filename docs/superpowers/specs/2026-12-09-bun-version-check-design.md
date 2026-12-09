# Bun version gate and clearer startup failures

## Goal

When Bun is missing or below the minimum version, Keja must fail with an explicit message instead of continuing into project load and collapsing to `ERROR Project / Failed to start`. Non-`Error` throwables (for example Bun `ResolveMessage`) must also print a usable message.

## Decisions

- Approach: extend existing self-test Bun check; call the same check from CLI entry; improve `formatUnknownFailure`.
- Minimum Bun version: `1.4.4` (matches `packageManager` in Keja `package.json`).
- Gate placement: both CLI entry (before commands) and self-test (during `listen` / `keja start` boot).
- Scope includes better unknown-failure formatting; excludes fixing the Windows `keja:` reload plugin and Postgres setup.

## Behavior

### Bun check (`checkBun`)

Single source of truth in `src/self-test/checks.ts`:

- Export `minBunVersion = "1.4.4"`.
- If runtime is missing or `version` is missing/empty: fail with `Process is not running in Bun`.
- If version parses and is lower than `1.4.4`: fail with  
  `Bun <actual> is below the minimum required version 1.4.4`  
  and a tip line: `Upgrade with bun upgrade (or reinstall from bun.sh)`.
- Compare major.minor.patch numerically; ignore pre-release / build metadata for the comparison.
- Unparseable version strings fail the check with a clear message that the version could not be parsed.

### CLI early gate

In `src/cli/index.ts`, after `printStartup()` and before `runMain(main)`:

- Run only the Bun check (not full self-test), because commands like `init` do not require project env.
- On failure, print the existing SELF TEST failure layout for step `bun` and `process.exit(1)`.

### Self-test

`runSelfTest` continues to call `checkBun` first. Successful output still shows the detected Bun version. Failed version checks use the same SELF TEST failure UX already used for “not running in Bun”.

### Unknown failure formatting

In `src/cli/run-project.ts` `formatUnknownFailure`:

- Keep current nested Error handling when `error instanceof Error`.
- When the value is not an `Error`, prefer a non-empty string `message` property if present.
- Otherwise use `String(error)` when it is not the useless `"[object Object]"`.
- Only fall back to `Failed to start` when no usable text is available.

This surfaces Bun `ResolveMessage` text such as `Cannot find package 'keja:...'`.

## Tests

- `checkBun`: missing runtime, empty version, below minimum, exactly `1.4.4`, above minimum, unparseable version.
- `formatUnknownFailure` / `readProjectFailure`: ResolveMessage-like object with `message`; plain object without message still yields `Failed to start` when `String` is useless.
- Update existing self-test tests that assume any non-empty version string succeeds.

## Docs

Optional alignment in `docs/install.md`: change “Bun 1.4+” to “Bun 1.4.4+”. Include in the same change set.

## Non-goals

- Fixing hot-reload `keja:` plugin resolution on older Bun or Windows.
- Starting or validating Postgres as part of this gate.
- New `ProjectError` codes for Bun (self-test formatting is enough).
