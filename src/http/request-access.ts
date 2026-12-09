import type { RequestAccess } from "../route/define.ts";
import { parseCookies } from "./cookies.ts";

export function requestAccess(request: Request): RequestAccess {
  const headers = request.headers;
  const cookies = parseCookies(headers.get("cookie"));
  return {
    headers,
    cookies,
    header: (name) => headers.get(name) ?? undefined,
    cookie: (name) => {
      if (!Object.hasOwn(cookies, name)) {
        return undefined;
      }
      return cookies[name];
    },
  };
}
