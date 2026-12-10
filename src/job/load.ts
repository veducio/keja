import { existsSync } from "node:fs";
import { readdir } from "node:fs/promises";
import path from "node:path";
import { pathToFileURL } from "node:url";
import { projectError } from "../errors/framework-errors.ts";
import { freshImportUrl } from "../project/reload-graph.ts";
import { isJob, type JobDefinition } from "./define.ts";

export async function loadJobs(directory: string, generation?: string) {
  if (!existsSync(directory)) {
    return [];
  }
  const jobs: JobDefinition[] = [];
  const seen = new Map<string, string>();
  for (const file of await collectJobFiles(directory)) {
    const absolute = path.join(directory, file);
    const href = generation
      ? freshImportUrl(absolute, generation)
      : pathToFileURL(absolute).href;
    const loaded = await import(href);
    const exported = readJobFile(file, loaded);
    for (const job of exported) {
      const previous = seen.get(job.name);
      if (previous) {
        throw projectError(
          "duplicateJob",
          `Job ${job.name} is defined in ${previous} and ${file}`,
        );
      }
      seen.set(job.name, file);
      jobs.push(job);
    }
  }
  return jobs;
}

export function readJobFile(file: string, module: object) {
  const exported = jobsFromModule(module);
  if (exported.length === 0) {
    throw projectError("invalidJobFile", `${file} must export defineJob(...)`);
  }
  return exported;
}

export function jobsFromModule(module: object) {
  const record = module as Record<string, unknown>;
  const names = Object.keys(record).filter((name) => name !== "default");
  const ordered = "default" in record ? ["default", ...names] : names;
  const jobs: JobDefinition[] = [];
  for (const name of ordered) {
    const value = record[name];
    if (isJob(value)) {
      jobs.push(value);
    }
  }
  return jobs;
}

export async function collectJobFiles(directory: string) {
  const files = await walk(directory, "");
  return files
    .filter((file) => file.endsWith(".ts") && !file.endsWith(".test.ts"))
    .sort();
}

async function walk(directory: string, prefix: string): Promise<string[]> {
  const entries = await readdir(directory, { withFileTypes: true });
  const files: string[] = [];
  for (const entry of entries) {
    const relative = prefix ? `${prefix}/${entry.name}` : entry.name;
    if (entry.isDirectory()) {
      files.push(...(await walk(path.join(directory, entry.name), relative)));
      continue;
    }
    if (entry.isFile()) {
      files.push(relative);
    }
  }
  return files;
}
