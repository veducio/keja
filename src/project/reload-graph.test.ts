import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  freshImportUrl,
  loadKejaModuleSource,
  resolveProjectImport,
} from "./reload-graph.ts";

describe("project reload imports", () => {
  const root = path.resolve("keja-app");
  const route = path.join(root, "src", "public", "posts.ts");

  it("adds a generation to a project file import", () => {
    expect(freshImportUrl(route, "4")).toBe(`keja:${route}?keja=4`);
  });

  it("follows a relative import out of the route directory", () => {
    const resolved = resolveProjectImport({
      importer: `keja:${route}`,
      specifier: "../data.ts",
      projectRoot: root,
      generation: "4",
    });
    const file = path.join(root, "src", "data.ts");
    expect(resolved).toEqual({
      path: `${file}?keja=4`,
      namespace: "keja",
      file,
      outside: false,
    });
  });

  it("adds a TypeScript extension to an extensionless relative import", () => {
    const project = mkdtempSync(path.join(tmpdir(), "keja-reload-"));
    const repositories = path.join(project, "src", "db", "repositories.ts");
    const importer = path.join(
      project,
      "src",
      "public",
      "config",
      "tenants.ts",
    );
    mkdirSync(path.dirname(repositories), { recursive: true });
    mkdirSync(path.dirname(importer), { recursive: true });
    writeFileSync(repositories, "export {}\n");
    try {
      const resolved = resolveProjectImport({
        importer: `keja:${importer}`,
        specifier: "../../db/repositories",
        projectRoot: project,
        generation: "4",
      });
      expect(resolved?.file).toBe(repositories);
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("follows the next file imported by that dependency", () => {
    const data = path.join(root, "src", "data.ts");
    const resolved = resolveProjectImport({
      importer: `keja:${data}?keja=4`,
      specifier: "./schema.ts",
      projectRoot: root,
      generation: "4",
    });
    const file = path.join(root, "src", "schema.ts");
    expect(resolved?.path).toBe(`${file}?keja=4`);
    expect(resolved?.file).toBe(file);
  });

  it("keeps an explicit extension and adds one when the import omits it", () => {
    const project = mkdtempSync(path.join(tmpdir(), "keja-reload-"));
    const hydra = path.join(project, "src", "integrations", "hydra.ts");
    const clients = path.join(project, "src", "common", "oauthclients.ts");
    const job = path.join(project, "src", "jobs", "register.ts");
    mkdirSync(path.dirname(hydra), { recursive: true });
    mkdirSync(path.dirname(clients), { recursive: true });
    mkdirSync(path.dirname(job), { recursive: true });
    writeFileSync(hydra, "export const hydra = {}\n");
    writeFileSync(clients, "export const clients = {}\n");
    writeFileSync(
      job,
      [
        'import { defineJob } from "@veducio/keja";',
        'import { hydra } from "../integrations/hydra";',
        'import { clients } from "../common/oauthclients.ts";',
        "export default defineJob;",
        "",
      ].join("\n"),
    );
    try {
      expect(loadKejaModuleSource(job)).toBe(
        [
          'import { defineJob } from "@veducio/keja";',
          'import { hydra } from "../integrations/hydra.ts";',
          'import { clients } from "../common/oauthclients.ts";',
          "export default defineJob;",
          "",
        ].join("\n"),
      );
    } finally {
      rmSync(project, { recursive: true, force: true });
    }
  });

  it("leaves package imports cached", () => {
    expect(
      resolveProjectImport({
        importer: `keja:${route}`,
        specifier: "@veducio/keja",
        projectRoot: root,
        generation: "4",
      }),
    ).toBeNull();
  });
});
