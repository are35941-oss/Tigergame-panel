export type SupportedServerSoftware =
  | "PAPER"
  | "PURPUR"
  | "SPIGOT"
  | "FABRIC"
  | "FORGE"
  | "NEOFORGE"
  | "VANILLA"
  | "VELOCITY"
  | "BUNGEECORD";

export interface ServerBlueprint {
  name: string;
  type: SupportedServerSoftware;
  version: string;
  ram: number;
  diskMb: number;
  summary: string;
  recommendedPluginsOrMods: string[];
  jvmFlags: string[];
  serverProperties: Record<string, string>;
  startupNotes: string[];
}

const ALLOWED_SOFTWARE = new Set<SupportedServerSoftware>([
  "PAPER",
  "PURPUR",
  "SPIGOT",
  "FABRIC",
  "FORGE",
  "NEOFORGE",
  "VANILLA",
  "VELOCITY",
  "BUNGEECORD",
]);

const SAFE_PROP_KEY = /^[a-zA-Z0-9._-]{1,64}$/;

export function normalizeSoftwareType(raw?: string): SupportedServerSoftware {
  const upper = String(raw || "PAPER").trim().toUpperCase();
  if (ALLOWED_SOFTWARE.has(upper as SupportedServerSoftware)) {
    return upper as SupportedServerSoftware;
  }
  if (upper.includes("PURPUR")) return "PURPUR";
  if (upper.includes("FABRIC")) return "FABRIC";
  if (upper.includes("NEOFORGE")) return "NEOFORGE";
  if (upper.includes("FORGE")) return "FORGE";
  if (upper.includes("VELOCITY")) return "VELOCITY";
  if (upper.includes("BUNGEE")) return "BUNGEECORD";
  if (upper.includes("SPIGOT")) return "SPIGOT";
  if (upper.includes("VANILLA")) return "VANILLA";
  return "PAPER";
}

export function sanitizeServerName(raw?: string): string {
  const cleaned = String(raw || "tigergp-mc-server")
    .trim()
    .replace(/[^a-zA-Z0-9 ._-]/g, "")
    .replace(/\s+/g, " ")
    .slice(0, 48);
  return cleaned || "tigergp-mc-server";
}

export function extractJsonObject(text: string): Record<string, any> {
  const raw = String(text || "").trim();
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1].trim() : raw;
  const firstBrace = candidate.indexOf("{");
  const lastBrace = candidate.lastIndexOf("}");
  if (firstBrace === -1 || lastBrace === -1 || lastBrace <= firstBrace) {
    throw new Error("AI response did not contain a valid JSON blueprint object.");
  }
  return JSON.parse(candidate.slice(firstBrace, lastBrace + 1));
}

export function normalizeServerBlueprint(input: Record<string, any>): ServerBlueprint {
  const ramNum = Number(input.ram);
  const ram = Number.isFinite(ramNum) ? Math.min(64, Math.max(1, Math.round(ramNum))) : 4;

  const diskNum = Number(input.diskMb ?? input.disk_mb);
  const diskMb = Number.isFinite(diskNum)
    ? Math.min(262144, Math.max(2048, Math.round(diskNum)))
    : Math.max(10240, ram * 2560);

  const rawVersion = String(input.version || "1.21.4").trim();
  const version = /^[0-9][0-9a-zA-Z._-]{0,24}$/.test(rawVersion) ? rawVersion : "1.21.4";

  const recommendedPluginsOrMods = Array.isArray(input.recommendedPluginsOrMods)
    ? input.recommendedPluginsOrMods
        .map((v) => String(v || "").trim())
        .filter(Boolean)
        .slice(0, 12)
    : [];

  const jvmFlags = Array.isArray(input.jvmFlags)
    ? input.jvmFlags
        .map((v) => String(v || "").trim())
        .filter((f) => f.startsWith("-") && !/[;&|`$]/.test(f))
        .slice(0, 20)
    : [];

  const serverProperties: Record<string, string> = {};
  if (input.serverProperties && typeof input.serverProperties === "object" && !Array.isArray(input.serverProperties)) {
    for (const [k, v] of Object.entries(input.serverProperties)) {
      if (SAFE_PROP_KEY.test(k)) {
        serverProperties[k] = String(v ?? "").replace(/[\r\n]/g, "").slice(0, 160);
      }
    }
  }

  const startupNotes = Array.isArray(input.startupNotes)
    ? input.startupNotes
        .map((v) => String(v || "").trim())
        .filter(Boolean)
        .slice(0, 10)
    : [];

  return {
    name: sanitizeServerName(input.name),
    type: normalizeSoftwareType(input.type),
    version,
    ram,
    diskMb,
    summary: String(input.summary || "AI-generated Minecraft server blueprint.").trim().slice(0, 400),
    recommendedPluginsOrMods,
    jvmFlags,
    serverProperties,
    startupNotes,
  };
}

export function serializeServerProperties(props: Record<string, string>): string {
  const lines = Object.entries(props)
    .filter(([k]) => SAFE_PROP_KEY.test(k))
    .map(([k, v]) => `${k}=${String(v).replace(/[\r\n]/g, "")}`);
  return lines.join("\n") + (lines.length ? "\n" : "");
}
