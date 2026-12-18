import crypto from "crypto";
import fs from "fs";
import path from "path";
import jwt from "jsonwebtoken";

let cachedRuntimeKey: string | null = null;

function getPersistedRuntimeKey(): string {
  if (cachedRuntimeKey) return cachedRuntimeKey;
  const keyPath = path.join(process.cwd(), ".data", ".node-master.key");
  try {
    if (fs.existsSync(keyPath)) {
      const existing = fs.readFileSync(keyPath, "utf8").trim();
      if (existing.length >= 32) {
        cachedRuntimeKey = existing;
        return existing;
      }
    }
    fs.mkdirSync(path.dirname(keyPath), { recursive: true });
    const generated = crypto.randomBytes(32).toString("hex");
    fs.writeFileSync(keyPath, generated, { mode: 0o600 });
    cachedRuntimeKey = generated;
    return generated;
  } catch {
    cachedRuntimeKey = crypto.randomBytes(32).toString("hex");
    return cachedRuntimeKey;
  }
}

function getSigningSecret(): string {
  return process.env.JWT_SECRET || getPersistedRuntimeKey();
}

export function getDaemonWsSecret(): string {
  return process.env.DAEMON_WS_SECRET || getSigningSecret();
}

function getEncryptionKey(): Buffer {
  const source = process.env.NODE_TOKEN_ENCRYPTION_KEY || getSigningSecret();
  return crypto.createHash("sha256").update(source).digest();
}

export function sha256Hex(value: string): string {
  return crypto.createHash("sha256").update(value).digest("hex");
}

export function generateDaemonToken(prefix = "tgnd_"): string {
  return `${prefix}${crypto.randomBytes(24).toString("hex")}`;
}

export function encryptNodeToken(plaintext: string): string {
  const key = getEncryptionKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptNodeToken(ciphertext: string): string {
  if (!ciphertext || !ciphertext.includes(":")) {
    throw new Error("Stored node token is malformed");
  }
  const [ivHex, tagHex, dataHex] = ciphertext.split(":");
  const key = getEncryptionKey();
  const decipher = crypto.createDecipheriv("aes-256-gcm", key, Buffer.from(ivHex, "hex"));
  decipher.setAuthTag(Buffer.from(tagHex, "hex"));
  const decrypted = Buffer.concat([
    decipher.update(Buffer.from(dataHex, "hex")),
    decipher.final(),
  ]);
  return decrypted.toString("utf8");
}

export function signDaemonWsToken(payload: {
  serverId: string;
  userId: string;
  nodeId: string;
  permissions: string[];
}): string {
  return jwt.sign(
    {
      sub: payload.userId,
      serverId: payload.serverId,
      nodeId: payload.nodeId,
      permissions: payload.permissions,
      aud: "tigergp-daemon-ws",
    },
    getDaemonWsSecret(),
    { expiresIn: "5m" }
  );
}

/**
 * Validates that a remote Daemon endpoint uses only HTTP/HTTPS semantics
 * and blocks cloud link-local metadata endpoints (SSRF guard).
 */
export function buildSafeDaemonBaseUrl(fqdnOrIp: string, daemonPort: number, useSsl = false): string {
  const host = String(fqdnOrIp || "").trim();
  if (!host || /[\s/@?\\#]/.test(host)) {
    throw new Error("Invalid node FQDN or IP address");
  }

  const lower = host.toLowerCase();
  if (lower === "169.254.169.254" || lower.startsWith("169.254.") || lower === "metadata.google.internal") {
    throw new Error("Forbidden link-local or cloud metadata address");
  }

  if (!Number.isInteger(daemonPort) || daemonPort < 1 || daemonPort > 65535) {
    throw new Error("Daemon port must be between 1 and 65535");
  }

  const protocol = useSsl ? "https:" : "http:";
  const url = new URL(`${protocol}//${host}:${daemonPort}`);
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("Unsupported protocol");
  }
  return url.origin;
}
