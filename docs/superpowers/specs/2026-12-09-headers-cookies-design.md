# Headers and cookies in Keja routes

## Goal

Handlers can read request headers/cookies (maps + helpers) and chain response header/cookie setters on `respond.*` results.

## Behavior

### Read (handler input)

Always available on the handler input:

- `headers: Headers`
- `cookies: Record<string, string>` (parsed Cookie header; last duplicate wins)
- `header(name: string): string | undefined` (case-insensitive)
- `cookie(name: string): string | undefined`

Wired from the dispatch `Request` for normal and batch routes.

### Reserved middleware fields

Reserved: `params`, `query`, `body`, `respond`, `headers`, `cookies`, `header`, `cookie`.

### Write (respond chain)

`respond.Name(body?)` returns `KejaResponse extends Response` with:

- `.header(name, value): this`
- `.cookie(name, value, options?): this`
- `.clearCookie(name, options?): this`

Cookie options: `path`, `domain`, `maxAge`, `expires`, `httpOnly`, `secure`, `sameSite` (`Strict` | `Lax` | `None`), `priority` (`Low` | `Medium` | `High`).

Invalid respond body still returns KejaResponse JSON with status 500.

### Cookie helpers

`src/http/cookies.ts`: parse/serialize/clear. No new dependencies. Decode on parse; encode on serialize.

## Out of scope

Zod request header/cookie schemas; signed cookies; OpenAPI docs for Set-Cookie.

## Docs

Update `docs/routes.md` with a short example.
