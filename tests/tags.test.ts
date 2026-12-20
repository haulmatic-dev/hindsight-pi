import { afterEach, describe, expect, it } from "vitest";
import { buildAutomaticTags, expandObservationScopes, expandTagPlaceholders, getProjectName, resetDevHandleForTests, taxonomyTags } from "../extensions/retain/tags.js";

describe("retain tags and scopes", () => {
  const config = { constantTags: ["harness:pi"], projectName: "stable-project", observationScopes: [["{project}"], ["{cwd}"]] } as any;
  const ctx = { cwd: "/tmp/somewhere/project", sessionId: "s1", parentId: "p1" };

  it("expands project independent of cwd", () => {
    expect(getProjectName(config, ctx.cwd)).toBe("stable-project");
    expect(expandTagPlaceholders(["{project}", "user:me"], config, ctx)).toEqual(["project:stable-project", "user:me"]);
  });

  it("builds automatic retain tags", () => {
    expect(buildAutomaticTags(config, ctx, "auto")).toEqual(expect.arrayContaining([
      "harness:pi",
      "session:s1",
      "parent:p1",
      "project:stable-project",
      "store_method:auto",
      "plane:experience",
      "kind:transcript",
      "tier:claimed",
      "source:pi",
    ]));
  });

  it("tags explicit saves as claimed lessons", () => {
    expect(buildAutomaticTags(config, ctx, "tool")).toEqual(expect.arrayContaining(["kind:lesson", "tier:claimed"]));
  });

  it("takes the source from constantTags when one is set (Hydra workers)", () => {
    const worker = { ...config, constantTags: ["source:hydra-worker"] };
    const tags = taxonomyTags(worker, "transcript");
    expect(tags).toContain("source:hydra-worker");
    expect(tags).not.toContain("source:pi");
    expect(buildAutomaticTags(worker, ctx, "auto").filter((t) => t.startsWith("source:"))).toEqual(["source:hydra-worker"]);
  });

  describe("dev tag", () => {
    const saved = process.env.HINDSIGHT_DEV;
    afterEach(() => {
      if (saved === undefined) delete process.env.HINDSIGHT_DEV; else process.env.HINDSIGHT_DEV = saved;
      resetDevHandleForTests();
    });

    it("tags pi writes with HINDSIGHT_DEV, sanitised", () => {
      process.env.HINDSIGHT_DEV = "Dheera K";
      resetDevHandleForTests();
      expect(taxonomyTags(config, "lesson")).toContain("dev:dheerak");
    });

    it("never puts a full email address in the tag", () => {
      delete process.env.HINDSIGHT_DEV;
      resetDevHandleForTests();
      const dev = taxonomyTags(config, "lesson").find((t) => t.startsWith("dev:"));
      expect(dev ?? "").not.toContain("@");
    });

    it("leaves machine sources and an explicit dev: alone", () => {
      process.env.HINDSIGHT_DEV = "someone";
      resetDevHandleForTests();
      expect(taxonomyTags({ constantTags: ["source:hydra-worker"] }, "transcript").some((t) => t.startsWith("dev:"))).toBe(false);
      expect(taxonomyTags({ constantTags: ["dev:fixed"] }, "lesson").filter((t) => t.startsWith("dev:"))).toEqual([]);
    });
  });

  it("expands observation scopes at queue time", () => {
    const scopes = expandObservationScopes(config, ctx) as string[][];
    expect(scopes[0]).toEqual(["project:stable-project"]);
    expect(scopes[1][0]).toMatch(/cwd:.*\/tmp\/somewhere\/project$/);
  });
});
