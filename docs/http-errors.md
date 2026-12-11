---

title: HTTP errors
description: defineHttpErrors fields and per-server _errors.ts.
---

Optional `_errors.ts` in the public or service root overrides framework HTTP responses for that server. Keja still builds `Response.json(body, { status })`. Batch item `{ status, body }` values use the same map.

## `defineHttpErrors`

```ts
import { defineHttpErrors } from "@veducio/keja";

export default defineHttpErrors({
  notFound: { status: 404, body: { error: "missing" } },
});
```

| Key                | Default status | Notes                                              |
| ------------------ | -------------- | -------------------------------------------------- |
| `notFound`         | 404            | No route match                                     |
| `unknownVersion`   | 404            | Bad version token                                  |
| `invalidRequest`   | 400            | Schema / batch parse; may include `issues`         |
| `invalidResponse`  | 500            | Handler result failed schema; may include `issues` |
| `accessDenied`     | 401            | Cloudflare Access                                  |
| `methodNotAllowed` | 405            | Non-POST on the service server                     |
| `internalError`    | 500            | Uncaught handler or middleware throw               |

Each value is `{ status?: number, body?: unknown }` or `(defaults) =>` that shape. Omitted keys keep defaults. Unknown keys or status outside `100`–`599` → project error `2034`.

`internalError` never puts the thrown value or stack in the body. Keja prints the throw on stderr as `METHOD /path` plus the error.

## Files

| Location                    | Applies to     |
| --------------------------- | -------------- |
| `<public_path>/_errors.ts`  | Public server  |
| `<service_path>/_errors.ts` | Service server |

Missing file → Keja defaults. Invalid export → `2034`. Not loaded as a route.

How-to: [How to customize HTTP errors](/how-to-customize-http-errors).
