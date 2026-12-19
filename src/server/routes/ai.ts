import express from "express";
import fs from "fs-extra";
import path from "path";
import { requireAuth } from "../middleware/auth.js";
import {
  generateServerBlueprint,
  getAiStatus,
  runAiAssistantChat,
  type AiChatMessage,
  type AiProviderId,
} from "../services/aiService.js";
import { readJSON } from "../services/db.js";
import { serializeServerProperties, normalizeServerBlueprint } from "../../utils/aiBlueprint.js";

const router = express.Router();

// All AI endpoints require a valid session JWT or tigergp API Key (Bearer tigergp-...)
router.use(requireAuth);

router.get("/status", (req, res) => {
  res.json(getAiStatus());
});

router.post("/builder", async (req, res) => {
  try {
    const prompt = String(req.body?.prompt || "").trim();
    if (!prompt || prompt.length < 3) {
      return res.status(400).json({ error: "Please describe the Minecraft server you want to build." });
    }
    if (prompt.length > 4000) {
      return res.status(400).json({ error: "Prompt is too long (max 4000 characters)." });
    }

    const providerRaw = String(req.body?.provider || "auto").toLowerCase();
    const provider: AiProviderId =
      providerRaw === "gemini" || providerRaw === "openai-compatible" ? providerRaw : "auto";

    const result = await generateServerBlueprint({ prompt, provider });
    res.json({
      success: true,
      ...result,
      serverPropertiesPreview: serializeServerProperties(result.blueprint.serverProperties),
    });
  } catch (err: any) {
    const message = err?.message || "Failed to generate server blueprint.";
    const status = message.includes("not configured") ? 503 : 502;
    res.status(status).json({ error: message });
  }
});

router.post("/chat", async (req, res) => {
  try {
    const rawMessages = Array.isArray(req.body?.messages) ? req.body.messages : [];
    const messages: AiChatMessage[] = rawMessages
      .filter((m: any) => m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
      .map((m: any) => ({
        role: m.role,
        content: m.content.trim().slice(0, 4000),
      }))
      .filter((m: AiChatMessage) => m.content.length > 0)
      .slice(-20);

    if (messages.length === 0) {
      return res.status(400).json({ error: "Provide at least one message." });
    }

    const providerRaw = String(req.body?.provider || "auto").toLowerCase();
    const provider: AiProviderId =
      providerRaw === "gemini" || providerRaw === "openai-compatible" ? providerRaw : "auto";

    let serverContext = "";
    const serverId = typeof req.body?.serverId === "string" ? req.body.serverId.trim() : "";
    if (serverId) {
      const servers = (await readJSON("servers.json")) || [];
      const server = servers.find((s: any) => s.id === serverId);
      const reqUser = (req as any).user;
      if (server && (reqUser.role === "admin" || reqUser.role === "owner" || server.owner === reqUser.id)) {
        serverContext = `Server Name: ${server.name}\nSoftware: ${server.type} ${server.version}\nRAM: ${server.ram}GB\nPort: ${server.port}\nStatus: ${server.status}`;
      }
    }

    const result = await runAiAssistantChat({ messages, serverContext, provider });
    res.json({ success: true, ...result });
  } catch (err: any) {
    const message = err?.message || "Failed to generate AI response.";
    const status = message.includes("not configured") ? 503 : 502;
    res.status(status).json({ error: message });
  }
});

router.post("/apply-properties", async (req, res) => {
  try {
    const user = (req as any).user;
    const { serverId, blueprint } = req.body || {};
    if (!serverId || typeof serverId !== "string") {
      return res.status(400).json({ error: "serverId is required" });
    }
    const servers = (await readJSON("servers.json")) || [];
    const server = servers.find((s: any) => s.id === serverId);
    if (!server) {
      return res.status(404).json({ error: "Server not found" });
    }
    if (user.role !== "admin" && user.role !== "owner" && server.owner !== user.id) {
      return res.status(403).json({ error: "Forbidden" });
    }

    const safeBlueprint = normalizeServerBlueprint(blueprint || {});
    const content = serializeServerProperties(safeBlueprint.serverProperties);
    const serverDir = path.resolve(process.cwd(), ".data", "servers", path.basename(serverId));
    const propsPath = path.resolve(serverDir, "server.properties");
    if (!propsPath.startsWith(serverDir + path.sep)) {
      return res.status(400).json({ error: "Invalid server directory" });
    }

    if (await fs.pathExists(serverDir)) {
      // Merge with existing server.properties if present
      const existing: Record<string, string> = {};
      if (await fs.pathExists(propsPath)) {
        const raw = await fs.readFile(propsPath, "utf8");
        for (const line of raw.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith("#")) continue;
          const eq = trimmed.indexOf("=");
          if (eq > 0) {
            existing[trimmed.slice(0, eq).trim()] = trimmed.slice(eq + 1);
          }
        }
      }
      const merged = { ...existing, ...safeBlueprint.serverProperties };
      await fs.writeFile(propsPath, serializeServerProperties(merged), "utf8");
    }

    res.json({ success: true, applied: Object.keys(safeBlueprint.serverProperties).length, content });
  } catch (err: any) {
    res.status(500).json({ error: err?.message || "Failed to apply server.properties" });
  }
});

export default router;
