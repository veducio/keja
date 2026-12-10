---

title: How to customize HTTP errors
description: Override Keja framework HTTP status and body per server.
---

Replace Keja’s default JSON for framework HTTP errors (404, 400, and the rest) on the public or service server.

## Prerequisites

- A project from [Install](/install)

## Steps

### 1. Add `_errors.ts` for that server

Create `src/public/_errors.ts` (or `src/service/_errors.ts`). Nested `_errors.ts` files are ignored.

```ts
import { defineHttpErrors } from "@veducio/keja";

export default defineHttpErrors({
  notFound: {
    status: 404,
    body: { error: "missing" },
  },
  invalidRequest: ({ status, body }) => ({
    status,
    body: {
      error: "bad_request",
      issues: (body as { issues?: unknown }).issues,
    },
  }),
  internalError: {
    status: 500,
    body: { error: "server_error" },
  },
});
```

Omitted keys keep Keja defaults. Each override may set `status`, `body`, or both. A function receives the default `{ status, body }` (including extras such as `issues`).

### 2. Confirm

With `keja dev` running, save the file, then request a missing route:

```shell
curl http://127.0.0.1:3000/v1/does-not-exist
```

You should see your body and status. Batch item results use the same map.

## Done

Field list and keys: [HTTP errors](/http-errors). Framework codes: [Errors](/errors).
