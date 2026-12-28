import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeJarRequest,
  pickLatestBuildNumber,
  pickLatestVersionFromFillProject,
  buildFallbackJarUrls,
  resolveDockerImageCandidates,
} from "./src/provisioning.ts";

test("normalizeJarRequest maps defaults and 26.1 alias cleanly", () => {
  assert.deepEqual(normalizeJarRequest("Paper", "26.1"), { software: "paper", version: "26.1.2" });
  assert.deepEqual(normalizeJarRequest(undefined, ""), { software: "paper", version: "latest" });
  assert.deepEqual(normalizeJarRequest("PURPUR", "1.21.4"), { software: "purpur", version: "1.21.4" });
});

test("pickLatestBuildNumber selects highest positive build regardless of sort order", () => {
  assert.equal(pickLatestBuildNumber([232, 231, 230]), 232);
  assert.equal(pickLatestBuildNumber([10, 42, 99]), 99);
  assert.equal(pickLatestBuildNumber([]), null);
  assert.equal(pickLatestBuildNumber(null), null);
});

test("pickLatestVersionFromFillProject prefers non-rc stable versions", () => {
  const picked = pickLatestVersionFromFillProject({
    "26.4": ["26.4-rc-1", "26.4"],
    "1.21": ["1.21.4"],
  });
  assert.equal(picked, "26.4");
});

test("buildFallbackJarUrls never uses sunset api.papermc.io/v2", () => {
  for (const type of ["paper", "waterfall", "velocity", "purpur", "vanilla", "spigot"]) {
    const urls = buildFallbackJarUrls(type, "1.21.4");
    assert.ok(urls.length > 0, `expected fallback URLs for ${type}`);
    for (const u of urls) {
      assert.equal(u.includes("api.papermc.io/v2"), false, `unexpected v2 URL: ${u}`);
    }
  }
});

test("resolveDockerImageCandidates prioritizes requested JRE and provides safe fallback", () => {
  assert.deepEqual(resolveDockerImageCandidates("25"), [
    "eclipse-temurin:25-jre",
    "eclipse-temurin:25-jre-noble",
    "eclipse-temurin:21-jre",
  ]);
  assert.deepEqual(resolveDockerImageCandidates("21"), [
    "eclipse-temurin:21-jre",
    "eclipse-temurin:21-jre-noble",
  ]);
  assert.deepEqual(resolveDockerImageCandidates("17"), [
    "eclipse-temurin:17-jre",
    "eclipse-temurin:21-jre",
  ]);
});
