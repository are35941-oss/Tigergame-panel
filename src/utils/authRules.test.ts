import test from "node:test";
import assert from "node:assert/strict";
import {
  determineNewUserRole,
  resolveUserRole,
  normalizeUsername,
  validateRegistrationInput,
} from "./authRules";

test("determineNewUserRole assigns owner only to the very first user and user to everyone after", () => {
  assert.equal(determineNewUserRole([]), "owner");
  assert.equal(determineNewUserRole([{ id: "1", username: "first", role: "owner" }]), "user");
  assert.equal(determineNewUserRole([{ id: "1", username: "someone", role: "user" }]), "user");
});

test("resolveUserRole defaults missing or unknown roles to least-privilege user", () => {
  assert.equal(resolveUserRole("owner"), "owner");
  assert.equal(resolveUserRole("admin"), "admin");
  assert.equal(resolveUserRole("user"), "user");
  assert.equal(resolveUserRole(undefined), "user");
  assert.equal(resolveUserRole("superadmin"), "user");
});

test("normalizeUsername trims whitespace cleanly", () => {
  assert.equal(normalizeUsername("  TigerHost  "), "TigerHost");
  assert.equal(normalizeUsername(null), "");
});

test("validateRegistrationInput enforces length, allowed chars, and matching passwords", () => {
  const valid = validateRegistrationInput({
    username: "  New_User-1 ",
    password: "password123",
    confirmPassword: "password123",
  });
  assert.deepEqual(valid, { ok: true, username: "New_User-1", password: "password123" });

  assert.equal(
    validateRegistrationInput({ username: "ab", password: "password123", confirmPassword: "password123" }).ok,
    false
  );
  assert.equal(
    validateRegistrationInput({ username: "bad name!", password: "password123", confirmPassword: "password123" }).ok,
    false
  );
  assert.equal(
    validateRegistrationInput({ username: "validuser", password: "123", confirmPassword: "123" }).ok,
    false
  );
  assert.equal(
    validateRegistrationInput({ username: "validuser", password: "password123", confirmPassword: "mismatch" }).ok,
    false
  );
});
