---

title: Responses
description: response() helpers and respond.Name in handlers.
---

Handlers return `respond.Name(...)`. Each key in `responses` becomes a helper with a fixed status code and Zod schema.

## `response`

```ts
responses: {
  Created: response({
    code: 201,
    json: z.object({ id: z.string(), name: z.string() }),
  }),
},
handler: ({ body, respond }) => respond.Created({ id: "1", name: body.name }),
```

| Field   | Required | Description                                    |
| ------- | -------- | ---------------------------------------------- |
| `code`  | yes      | Integer status `100`–`599` (`2010` if outside) |
| `json`  | yes      | Zod schema for the JSON body                   |
| `const` | no       | Fields merged onto the body; win over handler  |

If the handler result fails the schema, Keja returns HTTP `500` and framework error `1004` (includes Zod issues).

## Redirects

`redirect()` is a response with a `Location` header and no JSON body. The helper takes an `http` or `https` URL, or a path that starts with `/`. Chain `.cookie()` and `.header()` the same way as a JSON response. An empty or invalid location becomes framework error `1004`.

```ts
import { defineRoute, redirect, response } from "@veducio/keja";

responses: {
  Next: redirect(),
  Denied: response({
    code: 400,
    json: z.object({ error: z.string() }),
  }),
},
handler: ({ respond }) =>
  respond.Next("https://app.example/home").cookie("access_token", "token", {
    path: "/",
    httpOnly: true,
  }),
```

| Field  | Required | Description                                         |
| ------ | -------- | --------------------------------------------------- |
| `code` | no       | `301`, `302`, `303`, `307`, or `308`. Default `302` |

## Constant-only bodies

When every field is in `const`, the helper takes no arguments:

```ts
Gone: response({
  code: 410,
  json: z.object({ error: z.literal("GONE") }),
  const: { error: "GONE" },
}),
handler: ({ respond }) => respond.Gone(),
```
