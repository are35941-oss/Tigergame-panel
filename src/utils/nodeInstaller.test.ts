import test from "node:test";
import assert from "node:assert/strict";
import {
  sanitizePanelOrigin,
  isValidNodeTokenFormat,
  buildOneLineCurlInstallCommand,
  buildNodeInstallScript,
} from "./nodeInstaller";

test("sanitizePanelOrigin normalizes trailing slashes and preserves origin/basePath", () => {
  assert.equal(sanitizePanelOrigin("https://panel.example.com/"), "https://panel.example.com");
  assert.equal(sanitizePanelOrigin("http://192.0.2.10:3000///"), "http://192.0.2.10:3000");
});

test("sanitizePanelOrigin rejects unsafe characters, queries, and non-http schemes", () => {
  assert.throws(() => sanitizePanelOrigin("https://panel.example.com;rm -rf /"));
  assert.throws(() => sanitizePanelOrigin("https://panel.example.com/?foo=bar"));
  assert.throws(() => sanitizePanelOrigin("ftp://panel.example.com"));
  assert.throws(() => sanitizePanelOrigin("https://user:pass@panel.example.com"));
});

test("isValidNodeTokenFormat enforces strict alphanumeric/underscore/hyphen tokens", () => {
  assert.equal(isValidNodeTokenFormat("tgnd_abc12345_XYZ"), true);
  assert.equal(isValidNodeTokenFormat("short"), false);
  assert.equal(isValidNodeTokenFormat("bad token;whoami"), false);
});

test("buildOneLineCurlInstallCommand returns GitHub install.sh one-line VPS node command", () => {
  const cmd = buildOneLineCurlInstallCommand("https://panel.tigercloud.bond/", "tgnd_abcd1234efgh");
  assert.equal(
    cmd,
    "curl -fsSL https://raw.githubusercontent.com/are35941-oss/Tigergame-panel/main/install.sh | sudo bash -s -- --node --panel-url=https://panel.tigercloud.bond --token=tgnd_abcd1234efgh"
  );
});

test("buildNodeInstallScript generates valid bash installer downloading agent.js and starting background service", async () => {
  const { execFileSync } = await import("node:child_process");
  const script = buildNodeInstallScript({
    panelUrl: "https://panel.tigercloud.bond/",
    defaultToken: "tgnd_abcd1234efgh",
  });
  assert.match(script, /^#!\/usr\/bin\/env bash/);
  assert.ok(script.includes('PANEL_URL="https://panel.tigercloud.bond"'));
  assert.ok(script.includes('NODE_TOKEN="tgnd_abcd1234efgh"'));
  assert.ok(script.includes("/api/nodes/agent.js"));
  assert.ok(script.includes('SERVICE_NAME="tigergp-node"'));
  assert.ok(script.includes("/etc/systemd/system/${SERVICE_NAME}.service"));
  execFileSync("bash", ["-n"], { input: script, stdio: ["pipe", "pipe", "pipe"] });
  execFileSync("bash", ["-n", "install.sh"], { stdio: ["pipe", "pipe", "pipe"] });
});
