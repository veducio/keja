export type CookieSameSite = "Strict" | "Lax" | "None";
export type CookiePriority = "Low" | "Medium" | "High";

export type CookieOptions = {
  path?: string;
  domain?: string;
  maxAge?: number;
  expires?: Date;
  httpOnly?: boolean;
  secure?: boolean;
  sameSite?: CookieSameSite;
  priority?: CookiePriority;
};

export function parseCookies(header: string | null | undefined) {
  const cookies: Record<string, string> = {};
  if (header == null || header.trim() === "") {
    return cookies;
  }
  for (const part of header.split(";")) {
    const piece = part.trim();
    if (piece === "") {
      continue;
    }
    const eq = piece.indexOf("=");
    const rawName = eq === -1 ? piece : piece.slice(0, eq);
    const rawValue = eq === -1 ? "" : piece.slice(eq + 1);
    const name = decodeCookiePart(rawName.trim());
    if (name === "") {
      continue;
    }
    cookies[name] = decodeCookiePart(rawValue.trim());
  }
  return cookies;
}

export function serializeCookie(
  name: string,
  value: string,
  options: CookieOptions = {},
) {
  const parts = [`${encodeCookiePart(name)}=${encodeCookiePart(value)}`];
  appendCookieOptions(parts, options);
  return parts.join("; ");
}

export function serializeClearCookie(
  name: string,
  options: Omit<CookieOptions, "maxAge" | "expires"> = {},
) {
  return serializeCookie(name, "", { ...options, maxAge: 0 });
}

function appendCookieOptions(parts: string[], options: CookieOptions) {
  if (options.path !== undefined) {
    parts.push(`Path=${options.path}`);
  }
  if (options.domain !== undefined) {
    parts.push(`Domain=${options.domain}`);
  }
  if (options.maxAge !== undefined) {
    parts.push(`Max-Age=${Math.trunc(options.maxAge)}`);
  }
  if (options.expires !== undefined) {
    parts.push(`Expires=${options.expires.toUTCString()}`);
  }
  if (options.httpOnly === true) {
    parts.push("HttpOnly");
  }
  if (options.secure === true) {
    parts.push("Secure");
  }
  if (options.sameSite !== undefined) {
    parts.push(`SameSite=${options.sameSite}`);
  }
  if (options.priority !== undefined) {
    parts.push(`Priority=${options.priority}`);
  }
}

function encodeCookiePart(value: string) {
  return encodeURIComponent(value);
}

function decodeCookiePart(value: string) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}
