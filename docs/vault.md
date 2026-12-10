---

title: Vault
description: Vault KV v2 client reference.
---

Off until `vault.enabled` is `true`. Config: [Project](/project#vault).

## Config and env

| Field       | Default / env     | Description  |
| ----------- | ----------------- | ------------ |
| `enabled`   | —                 | Required     |
| `address`   | `VAULT_ADDR`      | Absolute URL |
| `token`     | `VAULT_TOKEN`     | Token        |
| `namespace` | `VAULT_NAMESPACE` | Optional     |

Startup: `GET /v1/auth/token/lookup-self`. Failure → `2024`.

## `vaultSecret`

```ts
import { vaultSecret } from "@veducio/keja";

const secret = await vaultSecret("secret/apps/keja");
```

Reads `GET /v1/{mount}/data/{path}`. The first path segment is the KV v2 mount; the rest is the secret path. Disabled → `DependencyNotMet`: `vaultSecret requires vault`.

## `createVault`

```ts
import { createVault } from "@veducio/keja";

const client = createVault({
  address: "https://vault.example",
  token: "s.token",
  namespace: null,
});
await client.secret("secret/apps/keja");
```

## Errors

`VaultError` on missing address/token, bad path, missing secret, or rejected token. Token is not included in the error. Paths must include a mount segment (`mount/...`). `404` → secret not found. Other failures may include Vault `errors` from the body.
