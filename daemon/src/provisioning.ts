export interface NormalizedJarRequest {
  software: string;
  version: string;
}

export function normalizeJarRequest(type?: string, version?: string): NormalizedJarRequest {
  const software = (type || "paper").toLowerCase().trim() || "paper";
  let normVersion = (version || "latest").trim();
  if (!normVersion || normVersion === "default") {
    normVersion = "latest";
  }
  if (normVersion === "26.1" || normVersion === "26.1.0") {
    normVersion = "26.1.2";
  }
  return { software, version: normVersion };
}

export function pickLatestBuildNumber(builds: unknown): number | null {
  if (!Array.isArray(builds) || builds.length === 0) {
    return null;
  }
  let best: number | null = null;
  for (const item of builds) {
    const num = typeof item === "number" ? item : Number(item);
    if (Number.isFinite(num) && num > 0) {
      if (best === null || num > best) {
        best = num;
      }
    }
  }
  return best;
}

export function pickLatestVersionFromFillProject(versionsObj: Record<string, string[]> | undefined): string | null {
  if (!versionsObj || typeof versionsObj !== "object") {
    return null;
  }
  const majors = Object.keys(versionsObj);
  for (const major of majors) {
    const list = versionsObj[major];
    if (!Array.isArray(list)) continue;
    const stable = list.find((v) => v && !v.includes("rc") && !v.includes("pre") && !v.includes("alpha"));
    if (stable) return stable;
    if (list[0]) return list[0];
  }
  return null;
}

export function buildFallbackJarUrls(type: string, version: string): string[] {
  const { software, version: normVersion } = normalizeJarRequest(type, version);
  const urls: string[] = [];

  if (software === "bungeecord" || software === "waterfall") {
    urls.push(
      "https://ci.md-5.net/job/BungeeCord/lastSuccessfulBuild/artifact/bootstrap/target/BungeeCord.jar",
      "https://hub.spigotmc.org/jenkins/job/BungeeCord/lastSuccessfulBuild/artifact/bootstrap/target/BungeeCord.jar"
    );
    return urls;
  }

  if (software === "velocity") {
    urls.push("https://ci.md-5.net/job/BungeeCord/lastSuccessfulBuild/artifact/bootstrap/target/BungeeCord.jar");
    return urls;
  }

  if (software === "spigot") {
    if (normVersion !== "latest") {
      urls.push(`https://download.getbukkit.org/spigot/spigot-${normVersion}.jar`);
    }
  }

  if (normVersion !== "latest") {
    urls.push(`https://api.purpurmc.org/v2/purpur/${encodeURIComponent(normVersion)}/latest/download`);
  }
  urls.push("https://api.purpurmc.org/v2/purpur/26.2/latest/download");
  urls.push("https://api.purpurmc.org/v2/purpur/1.21.4/latest/download");
  return Array.from(new Set(urls));
}

export function resolveDockerImageCandidates(javaVersion?: string): string[] {
  const cleaned = String(javaVersion || "21").replace(/[^0-9]/g, "") || "21";
  const candidates: string[] = [];

  if (cleaned === "26") {
    candidates.push("eclipse-temurin:25-jre", "eclipse-temurin:25-jre-noble", "eclipse-temurin:21-jre");
  } else if (cleaned === "25") {
    candidates.push("eclipse-temurin:25-jre", "eclipse-temurin:25-jre-noble", "eclipse-temurin:21-jre");
  } else if (cleaned === "21") {
    candidates.push("eclipse-temurin:21-jre", "eclipse-temurin:21-jre-noble");
  } else {
    candidates.push(`eclipse-temurin:${cleaned}-jre`, "eclipse-temurin:21-jre");
  }

  return Array.from(new Set(candidates));
}
