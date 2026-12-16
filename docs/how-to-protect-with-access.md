---

title: How to protect with Access
description: Require Cloudflare Access JWT (and optional Basic Auth) on a route.
---

Protect a route so only callers with a valid Cloudflare Access token—or optional Basic Auth—reach the handler.

## Prerequisites

- A Cloudflare Access application and audience tag
- The team domain for your Access team

## Steps

### 1. Configure auth

In `keja.config.ts`:

```ts
import { defineConfig } from "@veducio/keja";

export default defineConfig({
  auth: {
    cloudflare_access: {
      enabled: true,
      team_domain: "example.cloudflareaccess.com",
      audience: "your-audience-tag",
    },
  },
});
```

Or set env and keep the block enabled:

```txt
CF_ACCESS_TEAM_DOMAIN=example.cloudflareaccess.com
CF_ACCESS_AUD=your-audience-tag
```

```ts
export default defineConfig({
  auth: {
    cloudflare_access: { enabled: true },
  },
});
```

Optional Basic Auth beside Access:

```ts
export default defineConfig({
  auth: {
    basic_enabled: true,
    credentials: [{ username: "argus", password: "secret" }],
    cloudflare_access: {
      enabled: true,
      team_domain: "example.cloudflareaccess.com",
      audience: "your-audience-tag",
    },
  },
});
```

### 2. Attach route middleware

Do not put Access on server `_middleware.ts`. That file cannot pass fields to the handler. Use `cloudflareAccess()` or `requireAuth()` (aliases).

```ts
import { cloudflareAccess, defineRoute, response } from "@veducio/keja";
import { z } from "zod";

export default defineRoute({
  method: "get",
  path: "/me",
  version: "v1",
  middleware: [cloudflareAccess()],
  responses: {
    Me: response({
      code: 200,
      json: z.object({ email: z.string() }),
    }),
  },
  handler: ({ access, respond }) => respond.Me({ email: access.email ?? "" }),
});
```

You can still pass `team` / `audience` on the middleware call; otherwise Keja uses project config and `CF_ACCESS_*`. Missing values throw project error `2019` when the middleware is created.

### 3. Call the route through Access

The token is read from `Cf-Access-Jwt-Assertion`, or from the `CF_Authorization` cookie when the header is empty. A missing or rejected token returns HTTP `401` (framework error `1005`) unless Basic Auth succeeds.

### 4. Optional local bypass

For local work without Cloudflare Access JWTs, set Keja environment to `development` (`env` in `keja.config.ts`, or `ENV=development`) and enable the explicit flag:

```ts
export default defineConfig({
  env: "development",
  auth: {
    cloudflare_access: {
      enabled: true,
      team_domain: "example.cloudflareaccess.com",
      audience: "your-audience-tag",
      bypass_in_dev: true,
    },
  },
});
```

Both the flag and `env === "development"` are required. Any other Keja environment (including `production`) keeps JWT validation. Keja logs a warning when the bypass is used. Basic Auth still works when enabled. Full rules: [Cloudflare Access](/access).

## Done

The handler receives `access` after a valid Access JWT (or the development identity when the bypass is active), and `authActor` for either Access or Basic Auth.
