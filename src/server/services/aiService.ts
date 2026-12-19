import { GoogleGenAI } from "@google/genai";
import {
  extractJsonObject,
  normalizeServerBlueprint,
  type ServerBlueprint,
} from "../../utils/aiBlueprint.js";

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

const DEFAULT_GEMINI_MODEL = "gemini-helium";

let sharedGeminiClient: GoogleGenAI | null = null;
let sharedGeminiKeySnapshot = "";

function getGeminiClient(): GoogleGenAI | null {
  const key = (process.env.GEMINI_API_KEY || "").trim();
  if (!key) return null;
  if (!sharedGeminiClient || sharedGeminiKeySnapshot !== key) {
    sharedGeminiKeySnapshot = key;
    sharedGeminiClient = new GoogleGenAI({
      apiKey: key,
      httpOptions: { headers: { "User-Agent": "aistudio-build" } },
    });
  }
  return sharedGeminiClient;
}

function getOpenAICompatConfig(): {
  apiKey: string;
  baseUrl: string;
  model: string;
} | null {
  const apiKey = (process.env.AI_API_KEY || process.env.OPENAI_API_KEY || "").trim();
  const baseUrlRaw = (process.env.AI_BASE_URL || (process.env.OPENAI_API_KEY ? "https://api.openai.com/v1" : "")).trim();
  if (!baseUrlRaw) return null;

  // Validate configured URL scheme and block cloud metadata IP
  let parsed: URL;
  try {
    parsed = new URL(baseUrlRaw);
  } catch {
    return null;
  }
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") {
    return null;
  }
  if (parsed.hostname === "169.254.169.254" || parsed.hostname === "metadata.google.internal") {
    return null;
  }

  const isLocalHost = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  if (!apiKey && !isLocalHost) {
    return null;
  }

  const model = (process.env.AI_MODEL || "gpt-4o-mini").trim();
  return {
    apiKey,
    baseUrl: baseUrlRaw.replace(/\/+$/, ""),
    model,
  };
}

export function getAiStatus(): AiProviderStatus {
  const geminiConfigured = Boolean((process.env.GEMINI_API_KEY || "").trim());
  const openaiCfg = getOpenAICompatConfig();
  let openaiCompatibleHost: string | null = null;
  if (openaiCfg) {
    try {
      openaiCompatibleHost = new URL(openaiCfg.baseUrl).host;
    } catch {
      openaiCompatibleHost = null;
    }
  }

  const preferred = (process.env.AI_PROVIDER || "auto").toLowerCase();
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
    geminiModel: process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL,
    openaiCompatibleConfigured: Boolean(openaiCfg),
    openaiCompatibleModel: openaiCfg?.model || null,
    openaiCompatibleHost,
    envHint: "Configure GEMINI_API_KEY or AI_API_KEY + AI_BASE_URL + AI_MODEL on the server (Settings > Secrets or .env).",
  };
}

function resolveProvider(requested?: AiProviderId): "gemini" | "openai-compatible" {
  const status = getAiStatus();
  const pick = requested && requested !== "auto" ? requested : status.activeProvider;
  if (pick === "gemini") {
    if (!status.geminiConfigured) {
      throw new Error("GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets or .env.");
    }
    return "gemini";
  }
  if (pick === "openai-compatible") {
    if (!status.openaiCompatibleConfigured) {
      throw new Error(
        "No OpenAI-compatible provider is configured. Set AI_API_KEY, AI_BASE_URL, and AI_MODEL (or OPENAI_API_KEY) on the server."
      );
    }
    return "openai-compatible";
  }
  throw new Error(
    "No AI provider API key is configured on the server. Add GEMINI_API_KEY (or AI_API_KEY + AI_BASE_URL + AI_MODEL for any OpenAI-compatible provider) in Settings > Secrets or your server .env file."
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
  const ai = getGeminiClient();
  if (!ai) {
    throw new Error("GEMINI_API_KEY is not configured on the server. Add it in Settings > Secrets or .env.");
  }

  const model = process.env.GEMINI_MODEL || DEFAULT_GEMINI_MODEL;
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
