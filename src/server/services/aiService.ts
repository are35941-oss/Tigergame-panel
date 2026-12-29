import { GoogleGenAI } from "@google/genai";
import fs from "fs";
import path from "path";
import {
  extractJsonObject,
  normalizeServerBlueprint,
  type ServerBlueprint,
} from "../../utils/aiBlueprint.js";
import { decryptNodeToken, encryptNodeToken } from "../utils/secrets.js";
import {
  maskSecretKey,
  validateAiBaseUrl,
  type AiProviderPreference,
} from "../../utils/aiConfig.js";

export type AiProviderId = "auto" | "gemini" | "openai-compatible";

export interface AiChatMessage {
  role: "user" | "assistant";
  content: string;
}

export interface AiProviderStatus {
  activeProvider: "gemini" | "openai-compatible" | "none";
  geminiConfigured: boolean;
  geminiModel: string;
  openaiCompatibleConfigured: boolean;
  openaiCompatibleModel: string | null;
  openaiCompatibleHost: string | null;
  envHint: string;
}

export interface AdminAiConfigSummary {
  provider: AiProviderPreference;
  geminiConfigured: boolean;
  geminiSource: "admin" | "env" | "none";
  geminiKeyMasked: string | null;
  geminiModel: string;
  openaiCompatibleConfigured: boolean;
  openaiSource: "admin" | "env" | "none";
  openaiKeyMasked: string | null;
  aiBaseUrl: string;
  aiModel: string;
  privateStorage: true;
}

interface StoredAiSecrets {
  provider?: AiProviderPreference;
  geminiApiKeyEnc?: string;
  geminiModel?: string;
  openaiApiKeyEnc?: string;
  aiBaseUrl?: string;
  aiModel?: string;
  updatedAt?: string;
}

const DEFAULT_GEMINI_MODEL = "gemini-helium";
const AI_SECRETS_FILE = path.join(process.cwd(), ".data", "ai_secrets.json");

let sharedGeminiClient: GoogleGenAI | null = null;
let sharedGeminiKeySnapshot = "";

function readStoredAiSecrets(): StoredAiSecrets {
  try {
    if (!fs.existsSync(AI_SECRETS_FILE)) return {};
    const raw = fs.readFileSync(AI_SECRETS_FILE, "utf8");
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? parsed : {};
  } catch {
    return {};
  }
}

function writeStoredAiSecrets(data: StoredAiSecrets): void {
  fs.mkdirSync(path.dirname(AI_SECRETS_FILE), { recursive: true });
  fs.writeFileSync(AI_SECRETS_FILE, JSON.stringify(data, null, 2), { mode: 0o600 });
}

function decryptStoredKey(enc?: string): string {
  if (!enc) return "";
  try {
    return decryptNodeToken(enc).trim();
  } catch {
    return "";
  }
}

function getEffectiveGeminiConfig(): { apiKey: string; model: string; source: "admin" | "env" | "none" } {
  const stored = readStoredAiSecrets();
  const adminKey = decryptStoredKey(stored.geminiApiKeyEnc);
  const envKey = (process.env.GEMINI_API_KEY || "").trim();
  const model = (stored.geminiModel || process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL).trim() || DEFAULT_GEMINI_MODEL;
  if (adminKey) return { apiKey: adminKey, model, source: "admin" };
  if (envKey) return { apiKey: envKey, model, source: "env" };
  return { apiKey: "", model, source: "none" };
}

function getGeminiClient(): { client: GoogleGenAI; model: string } | null {
  const { apiKey, model } = getEffectiveGeminiConfig();
  if (!apiKey) return null;
  if (!sharedGeminiClient || sharedGeminiKeySnapshot !== apiKey) {
    sharedGeminiKeySnapshot = apiKey;
    sharedGeminiClient = new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return { client: sharedGeminiClient, model };
}

function getOpenAICompatConfig(): {
  apiKey: string;
  baseUrl: string;
  model: string;
  source: "admin" | "env" | "none";
} | null {
  const stored = readStoredAiSecrets();
  const adminKey = decryptStoredKey(stored.openaiApiKeyEnc);
  const envKey = (process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "").trim();
  const apiKey = adminKey || envKey;
  const source: "admin" | "env" | "none" = adminKey ? "admin" : envKey ? "env" : "none";

  const baseUrlRaw = (
    stored.aiBaseUrl ||
    process.env.AI_BASE_URL ||
    (apiKey ? "https://api.openai.com/v1" : "")
  ).trim();
  if (!baseUrlRaw) return null;

  const validated = validateAiBaseUrl(baseUrlRaw);
  if (!validated.valid || !validated.normalized) {
    return null;
  }

  if (!apiKey) {
    return null;
  }

  const model = (stored.aiModel || process.env.AI_MODEL || "gpt-4o-mini").trim() || "gpt-4o-mini";
  return {
    apiKey,
    baseUrl: validated.normalized,
    model,
    source,
  };
}

export function getAdminAiConfigSummary(): AdminAiConfigSummary {
  const stored = readStoredAiSecrets();
  const gemini = getEffectiveGeminiConfig();
  const openai = getOpenAICompatConfig();
  const provider: AiProviderPreference =
    stored.provider === "gemini" || stored.provider === "openai-compatible"
      ? stored.provider
      : "auto";

  return {
    provider,
    geminiConfigured: Boolean(gemini.apiKey),
    geminiSource: gemini.source,
    geminiKeyMasked: maskSecretKey(gemini.apiKey),
    geminiModel: gemini.model,
    openaiCompatibleConfigured: Boolean(openai),
    openaiSource: openai ? openai.source : "none",
    openaiKeyMasked: openai ? maskSecretKey(openai.apiKey) : null,
    aiBaseUrl: stored.aiBaseUrl || process.env.AI_BASE_URL || "https://api.openai.com/v1",
    aiModel: stored.aiModel || process.env.AI_MODEL || "gpt-4o-mini",
    privateStorage: true,
  };
}

export function saveAdminAiConfig(input: {
  provider?: string;
  geminiApiKey?: string;
  geminiModel?: string;
  openaiApiKey?: string;
  aiBaseUrl?: string;
  aiModel?: string;
  clearGeminiKey?: boolean;
  clearOpenaiKey?: boolean;
}): AdminAiConfigSummary {
  const existing = readStoredAiSecrets();
  const next: StoredAiSecrets = { ...existing };

  if (input.provider !== undefined) {
    const p = String(input.provider).toLowerCase();
    if (p === "auto" || p === "gemini" || p === "openai-compatible") {
      next.provider = p;
    } else {
      throw new Error("Invalid AI provider selection.");
    }
  }

  if (input.geminiModel !== undefined) {
    next.geminiModel = String(input.geminiModel).trim().slice(0, 80) || DEFAULT_GEMINI_MODEL;
  }

  if (input.clearGeminiKey) {
    delete next.geminiApiKeyEnc;
  } else if (typeof input.geminiApiKey === "string" && input.geminiApiKey.trim()) {
    const raw = input.geminiApiKey.trim();
    if (raw.length < 10 || raw.length > 512) {
      throw new Error("Gemini API key length looks invalid.");
    }
    next.geminiApiKeyEnc = encryptNodeToken(raw);
  }

  if (input.aiBaseUrl !== undefined) {
    const check = validateAiBaseUrl(String(input.aiBaseUrl));
    if (!check.valid) {
      throw new Error(check.error);
    }
    next.aiBaseUrl = check.normalized || "https://api.openai.com/v1";
  }

  if (input.aiModel !== undefined) {
    next.aiModel = String(input.aiModel).trim().slice(0, 120) || "gpt-4o-mini";
  }

  if (input.clearOpenaiKey) {
    delete next.openaiApiKeyEnc;
  } else if (typeof input.openaiApiKey === "string" && input.openaiApiKey.trim()) {
    const raw = input.openaiApiKey.trim();
    if (raw.length < 8 || raw.length > 512) {
      throw new Error("Provider API key length looks invalid.");
    }
    next.openaiApiKeyEnc = encryptNodeToken(raw);
  }

  next.updatedAt = new Date().toISOString();
  writeStoredAiSecrets(next);

  // Reset cached Gemini client so any updated private key takes effect immediately
  sharedGeminiClient = null;
  sharedGeminiKeySnapshot = "";

  return getAdminAiConfigSummary();
}

export function getAiStatus(): AiProviderStatus {
  const stored = readStoredAiSecrets();
  const gemini = getEffectiveGeminiConfig();
  const geminiConfigured = Boolean(gemini.apiKey);
  const openaiCfg = getOpenAICompatConfig();
  let openaiCompatibleHost: string | null = null;
  if (openaiCfg) {
    try {
      openaiCompatibleHost = new URL(openaiCfg.baseUrl).host;
    } catch {
      openaiCompatibleHost = null;
    }
  }

  const preferred = (stored.provider || process.env.AI_PROVIDER || "auto").toLowerCase();
  let activeProvider: "gemini" | "openai-compatible" | "none" = "none";
  if (preferred === "openai-compatible" && openaiCfg) {
    activeProvider = "openai-compatible";
  } else if (preferred === "gemini" && geminiConfigured) {
    activeProvider = "gemini";
  } else if (geminiConfigured) {
    activeProvider = "gemini";
  } else if (openaiCfg) {
    activeProvider = "openai-compatible";
  }

  return {
    activeProvider,
    geminiConfigured,
    geminiModel: gemini.model,
    openaiCompatibleConfigured: Boolean(openaiCfg),
    openaiCompatibleModel: openaiCfg?.model || null,
    openaiCompatibleHost,
    envHint: "Configure your private AI API key in Admin Settings -> AI API Key (encrypted on server).",
  };
}

function resolveProvider(requested?: AiProviderId): "gemini" | "openai-compatible" {
  const status = getAiStatus();
  const pick = requested && requested !== "auto" ? requested : status.activeProvider;
  if (pick === "gemini") {
    if (!status.geminiConfigured) {
      throw new Error("Gemini API key is not configured. Add it privately in Admin Settings -> AI API Key.");
    }
    return "gemini";
  }
  if (pick === "openai-compatible") {
    if (!status.openaiCompatibleConfigured) {
      throw new Error(
        "No OpenAI-compatible provider key is configured. Add it privately in Admin Settings -> AI API Key."
      );
    }
    return "openai-compatible";
  }
  throw new Error(
    "No AI provider API key is configured. Add your private key in Admin Settings -> AI API Key."
  );
}

async function callOpenAICompatible(params: {
  systemInstruction: string;
  messages: AiChatMessage[];
  jsonMode?: boolean;
}): Promise<{ text: string; model: string }> {
  const cfg = getOpenAICompatConfig();
  if (!cfg) {
    throw new Error("OpenAI-compatible AI provider is not configured on the server.");
  }

  const headers: Record<string, string> = {
    "Content-Type": "application/json",
  };
  if (cfg.apiKey) {
    headers.Authorization = `Bearer ${cfg.apiKey}`;
  }

  const body: Record<string, any> = {
    model: cfg.model,
    messages: [
      { role: "system", content: params.systemInstruction },
      ...params.messages.map((m) => ({ role: m.role, content: m.content })),
    ],
  };
  if (params.jsonMode) {
    body.response_format = { type: "json_object" };
  }

  const response = await fetch(`${cfg.baseUrl}/chat/completions`, {
    method: "POST",
    headers,
    body: JSON.stringify(body),
    signal: AbortSignal.timeout(45000),
  });

  if (!response.ok) {
    const errText = await response.text().catch(() => "");
    throw new Error(`AI provider request failed (${response.status}): ${errText.slice(0, 300) || response.statusText}`);
  }

  const data = (await response.json()) as any;
  const text = data?.choices?.[0]?.message?.content;
  if (!text || typeof text !== "string") {
    throw new Error("AI provider returned an empty response.");
  }
  return { text, model: cfg.model };
}

async function callGemini(params: {
  systemInstruction: string;
  input: any;
  jsonSchema?: Record<string, any>;
}): Promise<{ text: string; model: string }> {
  const resolved = getGeminiClient();
  if (!resolved) {
    throw new Error("Gemini API key is not configured. Add it privately in Admin Settings -> AI API Key.");
  }
  const { client: ai, model } = resolved;
  const request: Record<string, any> = {
    model,
    input: params.input,
    system_instruction: params.systemInstruction,
    store: false,
  };

  if (params.jsonSchema) {
    request.response_format = {
      type: "text",
      mime_type: "application/json",
      schema: params.jsonSchema,
    };
  }

  const interaction = await ai.interactions.create(request as any);
  const text = interaction.output_text;
  if (!text) {
    throw new Error("Gemini returned an empty response.");
  }
  return { text, model };
}

const BLUEPRINT_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string", description: "Short clean server name" },
    type: {
      type: "string",
      description: "One of PAPER, PURPUR, SPIGOT, FABRIC, FORGE, NEOFORGE, VANILLA, VELOCITY, BUNGEECORD",
    },
    version: { type: "string", description: "Minecraft version such as 1.21.4 or 1.20.1" },
    ram: { type: "integer", description: "Recommended RAM in GB between 1 and 64" },
    diskMb: { type: "integer", description: "Recommended disk quota in MB" },
    summary: { type: "string", description: "Short 1-2 sentence explanation of this build" },
    recommendedPluginsOrMods: {
      type: "array",
      items: { type: "string" },
      description: "Recommended plugin or mod names matching the software type",
    },
    jvmFlags: {
      type: "array",
      items: { type: "string" },
      description: "Safe tuned JVM flags (e.g. Aikar flags)",
    },
    serverProperties: {
      type: "object",
      properties: {
        motd: { type: "string" },
        "max-players": { type: "string" },
        difficulty: { type: "string" },
        gamemode: { type: "string" },
        "view-distance": { type: "string" },
        "simulation-distance": { type: "string" },
        pvp: { type: "string" },
        "online-mode": { type: "string" },
        "white-list": { type: "string" },
      },
    },
    startupNotes: {
      type: "array",
      items: { type: "string" },
      description: "Concise setup/optimization tips for the admin",
    },
  },
  required: ["name", "type", "version", "ram", "summary"],
};

export async function generateServerBlueprint(params: {
  prompt: string;
  provider?: AiProviderId;
}): Promise<{ blueprint: ServerBlueprint; provider: string; model: string }> {
  const chosen = resolveProvider(params.provider);
  const systemInstruction =
    "You are tigergp AI Builder, a senior Minecraft server architect. Generate a practical, production-ready Minecraft server blueprint matching the user's request as strict JSON. Only suggest compatible plugins (for PAPER/PURPUR/SPIGOT) or mods (for FABRIC/FORGE/NEOFORGE).";

  if (chosen === "gemini") {
    const res = await callGemini({
      systemInstruction,
      input: params.prompt,
      jsonSchema: BLUEPRINT_SCHEMA,
    });
    const parsed = extractJsonObject(res.text);
    return {
      blueprint: normalizeServerBlueprint(parsed),
      provider: "gemini",
      model: res.model,
    };
  }

  const res = await callOpenAICompatible({
    systemInstruction:
      systemInstruction +
      " Return ONLY a JSON object with keys: name, type, version, ram (number GB), diskMb (number), summary, recommendedPluginsOrMods (string[]), jvmFlags (string[]), serverProperties (object), startupNotes (string[]).",
    messages: [{ role: "user", content: params.prompt }],
    jsonMode: true,
  });
  const parsed = extractJsonObject(res.text);
  return {
    blueprint: normalizeServerBlueprint(parsed),
    provider: "openai-compatible",
    model: res.model,
  };
}

export async function runAiAssistantChat(params: {
  messages: AiChatMessage[];
  serverContext?: string;
  provider?: AiProviderId;
}): Promise<{ reply: string; provider: string; model: string }> {
  const chosen = resolveProvider(params.provider);
  const baseSystem =
    "You are tigergp AI Assistant, an expert Minecraft & multi-node game hosting engineer. Give concise, actionable advice for server setup, TPS optimization, crash diagnostics, plugins/mods, Docker/JVM flags, and Pinggy/Playit tunneling. Keep responses well structured with markdown.";
  const systemInstruction = params.serverContext
    ? `${baseSystem}\n\nActive server context:\n${params.serverContext.slice(0, 4000)}`
    : baseSystem;

  if (chosen === "gemini") {
    const inputBlocks = params.messages.map((m) => ({
      type: m.role === "user" ? "user_input" : "model_output",
      content: [{ type: "text", text: m.content }],
    }));
    const res = await callGemini({
      systemInstruction,
      input: inputBlocks,
    });
    return {
      reply: res.text,
      provider: "gemini",
      model: res.model,
    };
  }

  const res = await callOpenAICompatible({
    systemInstruction,
    messages: params.messages,
  });
  return {
    reply: res.text,
    provider: "openai-compatible",
    model: res.model,
  };
}
