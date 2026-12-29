import test from "node:test";
import assert from "node:assert/strict";
import { maskSecretKey, validateAiBaseUrl } from "./aiConfig";

test("maskSecretKey masks secrets and exposes at most last 4 characters", () => {
  assert.equal(maskSecretKey(""), null);
  assert.equal(maskSecretKey(null), null);
  assert.equal(maskSecretKey("abc"), "••••");
  assert.equal(maskSecretKey("AIzaSyTestKey1234"), "••••••••1234");
});

test("validateAiBaseUrl accepts valid public HTTPS URLs and blocks private/loopback/metadata hosts", () => {
  assert.deepEqual(validateAiBaseUrl("https://api.openai.com/v1/"), {
    valid: true,
    normalized: "https://api.openai.com/v1",
  });
  assert.equal(validateAiBaseUrl("").valid, true);
  assert.equal(validateAiBaseUrl("ftp://api.openai.com").valid, false);
  assert.equal(validateAiBaseUrl("http://169.254.169.254/latest/meta-data").valid, false);
  assert.equal(validateAiBaseUrl("http://127.0.0.1:11434/v1").valid, false);
  assert.equal(validateAiBaseUrl("http://192.168.1.50:8000/v1").valid, false);
  assert.equal(validateAiBaseUrl("http://10.0.0.5/v1").valid, false);
  assert.equal(validateAiBaseUrl("http://localhost:3000").valid, false);
});
