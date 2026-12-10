import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { defineJob } from "./define.ts";
import {
  collectJobFiles,
  jobsFromModule,
  loadJobs,
  readJobFile,
} from "./load.ts";

describe("job files", () => {
  it("returns no jobs when the folder is missing", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "keja-jobs-missing-"));
    await expect(loadJobs(path.join(root, "missing"))).resolves.toEqual([]);
  });

  it("walks job modules and skips tests", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "keja-jobs-"));
    mkdirSync(path.join(root, "ops"), { recursive: true });
    writeFileSync(path.join(root, "purge.ts"), "");
    writeFileSync(path.join(root, "purge.test.ts"), "");
    writeFileSync(path.join(root, "ops", "rotate.ts"), "");
    const files = await collectJobFiles(root);
    expect(files).toEqual(["ops/rotate.ts", "purge.ts"]);
  });

  it("reads every job export and rejects a file with none", () => {
    const purge = defineJob({
      name: "purge",
      every: "5m",
      handler: () => {},
    });
    const rotate = defineJob({
      name: "rotate",
      cron: "0 0 * * *",
      handler: () => {},
    });
    expect(jobsFromModule({ default: purge, rotate })).toEqual([purge, rotate]);
    expect(() => readJobFile("helpers.ts", { value: 1 })).toThrow(
      "helpers.ts must export defineJob(...)",
    );
  });

  it("rejects duplicate job names across files", async () => {
    const root = mkdtempSync(path.join(tmpdir(), "keja-jobs-dup-"));
    writeFileSync(
      path.join(root, "a.ts"),
      `import { defineJob } from ${JSON.stringify(new URL("./define.ts", import.meta.url).href)};
export default defineJob({ name: "same", every: "1m", handler: () => {} });
`,
    );
    writeFileSync(
      path.join(root, "b.ts"),
      `import { defineJob } from ${JSON.stringify(new URL("./define.ts", import.meta.url).href)};
export default defineJob({ name: "same", every: "2m", handler: () => {} });
`,
    );
    await expect(loadJobs(root)).rejects.toThrow(
      "Job same is defined in a.ts and b.ts",
    );
  });
});
