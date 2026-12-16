import { afterEach, describe, expect, it } from "vitest";
import {
  argusConfigEntries,
  argusConfigEtag,
  argusConfigValue,
  argusConfigVersion,
  pollArgusConfig,
  resetArgusConfigState,
} from "./config.ts";

afterEach(() => {
  resetArgusConfigState();
});

describe("pollArgusConfig", () => {
  it("applies poll changes and stores the ETag", async () => {
    const result = await pollArgusConfig({
      url: "https://argus.veducio.com",
      username: "argus",
      password: "secret",
      prefix: "service/billing/",
      fetchImpl: async (url, init) => {
        expect(String(url)).toBe(
          "https://argus.veducio.com/v1/config/poll?prefix=service%2Fbilling%2F&since=0",
        );
        expect(init?.method).toBe("GET");
        expect(new Headers(init?.headers).get("authorization")).toBe(
          `Basic ${Buffer.from("argus:secret").toString("base64")}`,
        );
        expect(new Headers(init?.headers).get("if-none-match")).toBeNull();
        return new Response(
          JSON.stringify({
            prefix: "service/billing/",
            since: 0,
            max_version: 2,
            changes: [
              {
                key: "service/billing/timeout_ms",
                value: 5000,
                version: 2,
                updated_at: 100,
                updated_by: "ops",
              },
            ],
          }),
          {
            status: 200,
            headers: { etag: '"config-service/billing/-2"' },
          },
        );
      },
    });
    expect(result).toEqual({
      status: "updated",
      max_version: 2,
      etag: '"config-service/billing/-2"',
      changes: 1,
    });
    expect(argusConfigVersion()).toBe(2);
    expect(argusConfigEtag()).toBe('"config-service/billing/-2"');
    expect(argusConfigValue("service/billing/timeout_ms")).toBe(5000);
    expect(argusConfigEntries()).toEqual([
      {
        key: "service/billing/timeout_ms",
        value: 5000,
        version: 2,
        updated_at: 100,
        updated_by: "ops",
      },
    ]);
  });

  it("sends If-None-Match and treats 304 as unchanged", async () => {
    await pollArgusConfig({
      url: "https://argus.veducio.com",
      username: null,
      password: null,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            prefix: "",
            since: 0,
            max_version: 1,
            changes: [
              {
                key: "service/gateway/retries",
                value: 3,
                version: 1,
                updated_at: 1,
                updated_by: "seed",
              },
            ],
          }),
          { status: 200, headers: { etag: '"config--1"' } },
        ),
    });

    const headers: string[] = [];
    const result = await pollArgusConfig({
      url: "https://argus.veducio.com",
      username: null,
      password: null,
      fetchImpl: async (_url, init) => {
        headers.push(new Headers(init?.headers).get("if-none-match") ?? "");
        expect(String(_url)).toContain("since=1");
        return new Response(null, { status: 304 });
      },
    });
    expect(headers).toEqual(['"config--1"']);
    expect(result).toEqual({
      status: "not_modified",
      max_version: 1,
      etag: '"config--1"',
    });
    expect(argusConfigValue("service/gateway/retries")).toBe(3);
  });

  it("applies deletes from poll changes", async () => {
    await pollArgusConfig({
      url: "https://argus.veducio.com",
      username: null,
      password: null,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            prefix: "",
            since: 0,
            max_version: 1,
            changes: [
              {
                key: "service/gateway/timeout_ms",
                value: 1000,
                version: 1,
                updated_at: 1,
                updated_by: "seed",
              },
            ],
          }),
          { status: 200, headers: { etag: '"config--1"' } },
        ),
    });
    const result = await pollArgusConfig({
      url: "https://argus.veducio.com",
      username: null,
      password: null,
      fetchImpl: async () =>
        new Response(
          JSON.stringify({
            prefix: "",
            since: 1,
            max_version: 2,
            changes: [
              {
                key: "service/gateway/timeout_ms",
                version: 2,
                updated_at: 2,
                updated_by: "ops",
                deleted: true,
              },
            ],
          }),
          { status: 200, headers: { etag: '"config--2"' } },
        ),
    });
    expect(result).toMatchObject({ status: "updated", changes: 1 });
    expect(argusConfigValue("service/gateway/timeout_ms")).toBeUndefined();
    expect(argusConfigEntries()).toEqual([]);
  });
});
