import {
  type CookieOptions,
  serializeClearCookie,
  serializeCookie,
} from "./cookies.ts";

export class KejaResponse extends Response {
  header(name: string, value: string): this {
    this.headers.set(name, value);
    return this;
  }

  cookie(name: string, value: string, options?: CookieOptions): this {
    this.headers.append("Set-Cookie", serializeCookie(name, value, options));
    return this;
  }

  clearCookie(
    name: string,
    options?: Omit<CookieOptions, "maxAge" | "expires">,
  ): this {
    this.headers.append("Set-Cookie", serializeClearCookie(name, options));
    return this;
  }
}

export function kejaJson(
  data: unknown,
  init?: { status?: number; headers?: Headers },
): KejaResponse {
  const headers = new Headers(init?.headers);
  if (!headers.has("Content-Type")) {
    headers.set("Content-Type", "application/json; charset=UTF-8");
  }
  return new KejaResponse(JSON.stringify(data), {
    status: init?.status,
    headers,
  });
}

export function kejaRedirect(location: string, status = 302): KejaResponse {
  const headers = new Headers();
  headers.set("Location", location);
  return new KejaResponse(null, { status, headers });
}
