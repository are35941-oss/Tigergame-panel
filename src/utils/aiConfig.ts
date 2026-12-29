export type AiProviderPreference = "auto" | "gemini" | "openai-compatible";

export function maskSecretKey(rawKey?: string | null): string | null {
  const trimmed = String(rawKey || "").trim();
  if (!trimmed) return null;
  if (trimmed.length <= 4) return "••••";
  return `••••••••${trimmed.slice(-4)}`;
}

function isPrivateOrLoopbackHostname(hostname: string): boolean {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (
    lower === "localhost" ||
    lower === "::1" ||
    lower === "0.0.0.0" ||
    lower === "metadata.google.internal" ||
    lower.endsWith(".local") ||
    lower.endsWith(".internal")
  ) {
    return true;
  }

  // IPv6 private/link-local
  if (lower.startsWith("fe80:") || lower.startsWith("fc") || lower.startsWith("fd")) {
    return true;
  }

  // IPv4 dotted quad check
  const parts = lower.split(".");
  if (parts.length === 4 && parts.every((p) => /^\d+$/.test(p))) {
    const [a, b] = parts.map(Number);
    if (a === 127) return true;
    if (a === 10) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 0) return true;
  }

  return false;
}

export function validateAiBaseUrl(rawUrl: string): { valid: true; normalized: string } | { valid: false; error: string } {
  const trimmed = String(rawUrl || "").trim();
  if (!trimmed) {
    return { valid: true, normalized: "" };
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    return { valid: false, error: "Invalid AI Base URL format. Include https:// (e.g. https://api.openai.com/v1)." };
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return { valid: false, error: "AI Base URL must use https:// or http://." };
  }
  if (isPrivateOrLoopbackHostname(parsed.hostname)) {
    return { valid: false, error: "Private, loopback, and cloud metadata addresses are not allowed for AI Base URL." };
  }
  return { valid: true, normalized: trimmed.replace(/\/+$/, "") };
}
