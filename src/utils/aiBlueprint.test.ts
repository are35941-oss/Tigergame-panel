import test from "node:test";
import assert from "node:assert/strict";
import {
  extractJsonObject,
  normalizeServerBlueprint,
  normalizeSoftwareType,
  serializeServerProperties,
} from "./aiBlueprint";

test("normalizeSoftwareType maps aliases cleanly", () => {
  assert.equal(normalizeSoftwareType("PaperMC"), "PAPER");
  assert.equal(normalizeSoftwareType("fabric"), "FABRIC");
  assert.equal(normalizeSoftwareType("neoforge"), "NEOFORGE");
  assert.equal(normalizeSoftwareType("unknown-engine"), "PAPER");
});

test("extractJsonObject extracts fenced JSON blocks", () => {
  const parsed = extractJsonObject("Here is your plan:\n```json\n{\"name\":\"Tiger SMP\",\"type\":\"PAPER\",\"ram\":6}\n```");
  assert.equal(parsed.name, "Tiger SMP");
  assert.equal(parsed.ram, 6);
});

test("normalizeServerBlueprint clamps RAM/disk and filters unsafe JVM flags", () => {
  const bp = normalizeServerBlueprint({
    name: "SkyBlock 1.21.4 <Pro>!",
    type: "PURPUR",
    version: "1.21.4",
    ram: 200,
    diskMb: 100,
    jvmFlags: ["-XX:+UseG1GC", "-XX:MaxGCPauseMillis=200", "rm -rf /", "-Dfoo=bar;whoami"],
    serverProperties: {
      motd: "Welcome\nto Tiger SMP",
      "max-players": 30,
      "bad key!": "drop",
    },
    recommendedPluginsOrMods: ["LuckPerms", "Vault"],
  });

  assert.equal(bp.name, "SkyBlock 1.21.4 Pro");
  assert.equal(bp.type, "PURPUR");
  assert.equal(bp.ram, 64);
  assert.equal(bp.diskMb, 2048);
  assert.deepEqual(bp.jvmFlags, ["-XX:+UseG1GC", "-XX:MaxGCPauseMillis=200"]);
  assert.equal(bp.serverProperties.motd, "Welcometo Tiger SMP");
  assert.equal(bp.serverProperties["max-players"], "30");
  assert.equal("bad key!" in bp.serverProperties, false);
});

test("serializeServerProperties produces valid key=value lines", () => {
  const out = serializeServerProperties({ "view-distance": "8", "max-players": "20" });
  assert.equal(out, "view-distance=8\nmax-players=20\n");
});
