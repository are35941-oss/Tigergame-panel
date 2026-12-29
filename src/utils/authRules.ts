export type UserRole = "owner" | "admin" | "user";

export function determineNewUserRole(existingUsers: unknown): UserRole {
  const list = Array.isArray(existingUsers) ? existingUsers : [];
  return list.length === 0 ? "owner" : "user";
}

export function resolveUserRole(role: unknown): UserRole {
  if (role === "owner" || role === "admin" || role === "user") {
    return role;
  }
  return "user";
}

export function normalizeUsername(raw: unknown): string {
  return typeof raw === "string" ? raw.trim() : "";
}

export function validateRegistrationInput(input: {
  username?: unknown;
  password?: unknown;
  confirmPassword?: unknown;
}): { ok: true; username: string; password: string } | { ok: false; error: string } {
  const username = normalizeUsername(input.username);
  const password = typeof input.password === "string" ? input.password : "";
  const confirmPassword = typeof input.confirmPassword === "string" ? input.confirmPassword : "";

  if (!username || !password || !confirmPassword) {
    return { ok: false, error: "Username, password, and confirm password are required" };
  }
  if (username.length < 3 || username.length > 32) {
    return { ok: false, error: "Username must be between 3 and 32 characters" };
  }
  if (!/^[a-zA-Z0-9_.-]+$/.test(username)) {
    return { ok: false, error: "Username can only contain letters, numbers, dots, underscores, and hyphens" };
  }
  if (password.length < 6) {
    return { ok: false, error: "Password must be at least 6 characters" };
  }
  if (password !== confirmPassword) {
    return { ok: false, error: "Passwords do not match" };
  }
  return { ok: true, username, password };
}
