import { afterEach, describe, expect, it } from "vitest";
import { defineConfig } from "../project/config.ts";
import {
  argusConfigValue,
  argusConfigVersion,
  resetArgusConfigState,
} from "./config.ts";
import { startArgusHeartbeat } from "./heartbeat.ts";

afterEach(() => {
  resetArgusConfigState();
});

describe("startArgusHeartbeat", () => {
  it("registers and polls config in the same beat", async () => {
    const argus = defineConfig({
      argus: {
        enabled: true,
        url: "https://argus.veducio.com",
        env: "staging",
        username: "argus",
        password: "secret",
        config_prefix: "service/billing/",
      },
    }).argus;
    if (!argus.enabled) {
      throw new Error("missing argus config");
    }
    const calls: { url: string; method: string; ifNoneMatch: string | null }[] =
      [];
    let polls = 0;
    const stop = startArgusHeartbeat({
      argus,
      identity: {
        name: "billing",
        public: ["http://192.168.1.10:3000"],
        service: ["http://192.168.1.10:3001"],
      },
      version: "0.11.0",
      intervalMs: 60_000,
      lead: true,
      fetchImpl: async (url, init) => {
        const headers = new Headers(init?.headers);
        calls.push({
          url: String(url),
          method: init?.method ?? "GET",
          ifNoneMatch: headers.get("if-none-match"),
        });
        if (String(url).includes("/v1/register")) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        if (String(url).includes("/v1/config/poll")) {
          polls += 1;
          if (polls === 1) {
            return new Response(
              JSON.stringify({
                prefix: "service/billing/",
                since: 0,
                max_version: 4,
                changes: [
                  {
                    key: "service/billing/timeout_ms",
                    value: 2500,
                    version: 4,
                    updated_at: 10,
                    updated_by: "panel",
                  },
                ],
              }),
              {
                status: 200,
                headers: { etag: '"config-service/billing/-4"' },
              },
            );
          }
          return new Response(null, { status: 304 });
        }
        if (String(url).includes("/v1/deregister")) {
          return new Response(JSON.stringify({ ok: true }), { status: 200 });
        }
        throw new Error(`unexpected url ${url}`);
      },
    });

    await expect.poll(() => argusConfigVersion(), { timeout: 1000 }).toBe(4);
    expect(calls.map((call) => call.url)).toEqual([
      "https://argus.veducio.com/v1/register",
      "https://argus.veducio.com/v1/register",
      "https://argus.veducio.com/v1/config/poll?prefix=service%2Fbilling%2F&since=0",
    ]);
    expect(
      calls.every((call, index) =>
        index < 2 ? call.method === "POST" : call.method === "GET",
      ),
    ).toBe(true);
    expect(argusConfigValue("service/billing/timeout_ms")).toBe(2500);
    await stop();
  });
});
