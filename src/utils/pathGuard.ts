import path from "path";

/**
 * Resolves an untrusted relative path strictly within `baseDir`.
 * Rejects null bytes, traversal segments escaping `baseDir`, and sibling prefix collisions.
 */
export function resolveScopedServerPath(baseDir: string, untrustedRelPath = "/"): string {
  if (typeof untrustedRelPath !== "string") {
    throw new Error("Invalid path type");
  }
  if (untrustedRelPath.includes("\0")) {
    throw new Error("Invalid path: null byte rejected");
  }

  const normalizedBase = path.resolve(baseDir);
  const cleanedRel = untrustedRelPath.replace(/^[/\\]+/, "");
  const resolved = path.resolve(normalizedBase, cleanedRel || ".");

  if (resolved !== normalizedBase && !resolved.startsWith(normalizedBase + path.sep)) {
    throw new Error("Forbidden path traversal attempt outside server directory");
  }

  return resolved;
}
