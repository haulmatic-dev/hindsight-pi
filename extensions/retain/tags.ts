import { execFileSync } from "node:child_process";
import { userInfo } from "node:os";
import { basename, resolve } from "node:path";
import type { HindsightConfig } from "../config.js";

export interface ScopeContext {
  sessionId?: string;
  parentId?: string;
  cwd: string;
  projectName?: string;
}

const cleanPath = (cwd: string): string => resolve(cwd).replace(/\\/g, "/");
export const getBasedir = (cwd: string): string => basename(cleanPath(cwd));
export const getProjectName = (config: Pick<HindsightConfig, "projectName">, cwd: string): string => config.projectName?.trim() || getBasedir(cwd);

export const placeholderValues = (config: Pick<HindsightConfig, "projectName">, ctx: ScopeContext): Record<string, string> => {
  const cwd = cleanPath(ctx.cwd);
  const session = ctx.sessionId || "unknown";
  const parent = ctx.parentId || session;
  const basedir = getBasedir(cwd);
  const project = config.projectName?.trim() || basedir;
  return {
    "{session}": `session:${session}`,
    "{parent}": `parent:${parent}`,
    "{cwd}": `cwd:${cwd}`,
    "{basedir}": `basedir:${basedir}`,
    "{project}": `project:${project}`,
  };
};

export const expandTagPlaceholders = (tags: string[] | null | undefined, config: Pick<HindsightConfig, "projectName">, ctx: ScopeContext): string[] | undefined => {
  if (!tags) return undefined;
  const values = placeholderValues(config, ctx);
  return [...new Set(tags.map((tag) => values[tag] ?? tag).filter(Boolean))];
};

export type TaxonomyKind = "transcript" | "lesson";

/**
 * Shared memory tag taxonomy (hydra docs/operations/memory-tag-taxonomy.md):
 * every memory carries plane, kind, tier and source. Everything pi writes is a
 * developer or agent statement, so tier:claimed. The source is pi unless
 * constantTags names one (a Hydra worker sets source:hydra-worker).
 */
export const taxonomyTags = (config: Pick<HindsightConfig, "constantTags">, kind: TaxonomyKind): string[] => {
  const constant = config.constantTags ?? [];
  const source = constant.find((tag) => tag.startsWith("source:")) ?? "source:pi";
  const tags = ["plane:experience", `kind:${kind}`, "tier:claimed", source];
  // dev: says who wrote it, like the Claude Code hook. Machine sources (Hydra workers) carry none.
  const handle = source === "source:pi" && !constant.some((tag) => tag.startsWith("dev:")) ? devHandle() : "";
  return handle ? [...tags, `dev:${handle}`] : tags;
};

let cachedHandle: string | undefined;

/** HINDSIGHT_DEV, else the local part of git user.email (never the full address), else the OS login. */
export const devHandle = (): string => {
  if (cachedHandle !== undefined) return cachedHandle;
  let raw = process.env.HINDSIGHT_DEV?.trim() ?? "";
  if (!raw) {
    try {
      raw = execFileSync("git", ["config", "user.email"], { encoding: "utf8", timeout: 2000, stdio: ["ignore", "pipe", "ignore"] }).trim().split("@")[0];
    } catch { raw = ""; }
  }
  if (!raw) {
    try { raw = userInfo().username; } catch { raw = ""; }
  }
  cachedHandle = raw.toLowerCase().replace(/[^a-z0-9._-]/g, "");
  return cachedHandle;
};

export const resetDevHandleForTests = (): void => { cachedHandle = undefined; };

export const buildAutomaticTags = (config: Pick<HindsightConfig, "constantTags" | "projectName">, ctx: ScopeContext, storeMethod: "auto" | "tool"): string[] => {
  const cwd = cleanPath(ctx.cwd);
  const session = ctx.sessionId || "unknown";
  const parent = ctx.parentId || session;
  return [...new Set([
    ...(config.constantTags ?? []),
    ...taxonomyTags(config, storeMethod === "tool" ? "lesson" : "transcript"),
    `session:${session}`,
    `parent:${parent}`,
    `cwd:${cwd}`,
    `basedir:${getBasedir(cwd)}`,
    `project:${getProjectName(config, cwd)}`,
    `store_method:${storeMethod}`,
  ])];
};

export const expandObservationScopes = (config: Pick<HindsightConfig, "observationScopes" | "projectName">, ctx: ScopeContext): HindsightConfig["observationScopes"] => {
  const scopes = config.observationScopes;
  if (!Array.isArray(scopes)) return scopes;
  const values = placeholderValues(config, ctx);
  return scopes.map((group) => group.map((tag) => values[tag] ?? tag));
};
