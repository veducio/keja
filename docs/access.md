---

title: Cloudflare Access
description: Config-driven Access JWT and Basic Auth, plus requireAuth middleware.
---

Auth is configured in `keja.config.ts` under `auth`, then enforced with route middleware. Do not put Access on server `_middleware.ts` (it cannot pass fields to the handler).

## Config

```ts
import { defineConfig } from "@veducio/keja";

export default defineConfig({
  env: "development",
  auth: {
    basic_enabled: true,
    credentials: [{ username: "argus", password: "secret" }],
    cloudflare_access: {
      enabled: true,
      team_domain: "example.cloudflareaccess.com",
      audience: "your-audience-tag",
      bypass_in_dev: true,
      dev_identity: "dev@local",
    },
  },
});
```

### `auth`

| Field                   | Default | Description                                     |
| ----------------------- | ------- | ----------------------------------------------- |
| `basic_enabled`         | `false` | Accept HTTP Basic Auth                          |
| `disabled`              | omit    | Legacy inverse of `basic_enabled` (do not both) |
| `username` / `password` | omit    | Legacy single Basic credential                  |
| `credentials`           | `[]`    | Basic Auth user list when Basic is enabled      |
| `cloudflare_access`     | off     | Cloudflare Access JWT validation                |

Basic credentials are required when Basic is enabled.

### `auth.cloudflare_access`

| Field           | Default / env           | Description                                      |
| --------------- | ----------------------- | ------------------------------------------------ |
| `enabled`       | —                       | Required boolean                                 |
| `team_domain`   | `CF_ACCESS_TEAM_DOMAIN` | Hostname or `https` origin                       |
| `audience`      | `CF_ACCESS_AUD`         | Access audience tag                              |
| `bypass_in_dev` | `false`                 | Explicit Access JWT bypass in Keja development   |
| `dev_identity`  | `dev@local`             | Email used when the development bypass is active |

`enabled` stays off until both team domain and audience are set (config or env). Missing values when middleware requires Access → project error `2019`.

## Keja environment

Top-level `env` in `defineConfig`, else the `ENV` environment variable. Config wins when both are set. This is separate from `argus.env` and from `NODE_ENV`.

## Middleware

`cloudflareAccess()` and `requireAuth()` are the same dual-auth middleware. They read project auth config, with optional per-call `team` / `audience` / Basic overrides.

```ts
import { cloudflareAccess, defineRoute, response } from "@veducio/keja";
import { z } from "zod";

export default defineRoute({
  method: "get",
  path: "/me",
  version: "v1",
  middleware: [cloudflareAccess()],
  responses: {
    Me: response({ code: 200, json: z.object({ email: z.string() }) }),
  },
  handler: ({ access, authActor, respond }) =>
    respond.Me({ email: access?.email ?? authActor }),
});
```

| Detail       | Value                                               |
| ------------ | --------------------------------------------------- |
| Token header | `Cf-Access-Jwt-Assertion`                           |
| Fallback     | `CF_Authorization` cookie                           |
| JWKS         | `{issuer}/cdn-cgi/access/certs` (cached per issuer) |
| Dual auth    | Access JWT or optional Basic Auth                   |
| Failure      | HTTP `401`, framework `1005`                        |

## Development bypass

Bypass is active only when **both** are true:

1. `auth.cloudflare_access.bypass_in_dev` is `true`
2. Resolved Keja environment is exactly `development`

Then JWT validation is skipped and the request is authenticated as `dev_identity` (default `dev@local`). Keja logs:

```txt
WARNING: Cloudflare Access JWT validation is bypassed because auth.cloudflare_access.bypass_in_dev is enabled and Keja env is development. Do not use this outside local development.
```

If Keja `env` is anything else (`production`, `staging`, unset, …), the flag is ignored and JWT validation continues. `NODE_ENV` alone never enables the bypass. Basic Auth still works normally when Basic is enabled.

## Identity

Always: `sub`, `iss`, `aud`, `exp`, `iat`. Optional when present: `email`, `country`, `type`. Handlers also receive `authActor` (Access email/subject, or Basic username).

## `verifyAccessJwt`

`verifyAccessJwt(token, { team, audience })` returns the same identity. Pass `getKey` in tests to supply a verification key.
