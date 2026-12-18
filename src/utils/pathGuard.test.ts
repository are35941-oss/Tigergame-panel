import test from "node:test";
import assert from "node:assert/strict";
import path from "path";
import { resolveScopedServerPath } from "./pathGuard";

test("resolveScopedServerPath allows root and nested relative paths", () => {
  const base = path.resolve("/srv/tigergp/servers/srv-1");
  assert.equal(resolveScopedServerPath(base, "/"), base);
  assert.equal(resolveScopedServerPath(base, ""), base);
  assert.equal(resolveScopedServerPath(base, "/plugins/Essentials.jar"), path.join(base, "plugins", "Essentials.jar"));
  assert.equal(resolveScopedServerPath(base, "config/paper.yml"), path.join(base, "config", "paper.yml"));
});

test("resolveScopedServerPath blocks directory traversal and sibling prefix tricks", () => {
  const base = path.resolve("/srv/tigergp/servers/srv-1");
  assert.throws(() => resolveScopedServerPath(base, "../../etc/passwd"), /traversal/i);
  assert.throws(() => resolveScopedServerPath(base, "/../srv-10/secret.txt"), /traversal/i);
  assert.throws(() => resolveScopedServerPath(base, "world/../../outside"), /traversal/i);
  assert.throws(() => resolveScopedServerPath(base, "bad\0path"), /null byte/i);
});
