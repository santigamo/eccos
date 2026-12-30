import { execFileSync } from "node:child_process";

const BUILD_DATE = new Date();

/**
 * When the served document last changed, taken from git rather than from file
 * mtimes — a fresh clone rewrites mtimes to checkout time, which would tell a
 * crawler that every page changed on every deploy. Falls back to the build date
 * if git is unavailable wherever the build runs.
 */
export function lastModified(cwd, ...paths) {
  try {
    const out = execFileSync("git", ["log", "-1", "--format=%cI", "--", ...paths], {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
    if (out) return new Date(out);
  } catch {
    // No git (or no history for these paths): the build date is the honest answer.
  }
  return BUILD_DATE;
}
