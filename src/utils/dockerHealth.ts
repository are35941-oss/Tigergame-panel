import path from "path";

export interface DockerEnvLike {
  DOCKER_SOCKET_PATH?: string;
  DOCKER_HOST?: string;
  ENABLE_DOCKER?: string;
  XDG_RUNTIME_DIR?: string;
}

const cleanSocketPath = (p: string) => p.replace(/^unix:\/\//, "").trim();

export function getCandidateSocketPaths(env: DockerEnvLike): string[] {
  return [
    "/var/run/docker.sock",
    "/run/docker.sock",
    "/run/user/1000/docker.sock",
    "/root/.docker/run/docker.sock",
    env.XDG_RUNTIME_DIR ? path.join(env.XDG_RUNTIME_DIR, "docker.sock") : null,
  ].filter(Boolean) as string[];
}

export function resolveDockerSocketPath(
  env: DockerEnvLike,
  platform: string,
  existsFn: (p: string) => boolean
): string {
  if (platform === "win32") return "//./pipe/docker_engine";

  if (env.DOCKER_SOCKET_PATH) {
    const cleaned = cleanSocketPath(env.DOCKER_SOCKET_PATH);
    if (cleaned && existsFn(cleaned)) return cleaned;
  }
  if (env.DOCKER_HOST && env.DOCKER_HOST.startsWith("unix://")) {
    const cleaned = cleanSocketPath(env.DOCKER_HOST);
    if (cleaned && existsFn(cleaned)) return cleaned;
  }

  for (const candidate of getCandidateSocketPaths(env)) {
    if (existsFn(candidate)) return candidate;
  }

  return env.DOCKER_SOCKET_PATH ? cleanSocketPath(env.DOCKER_SOCKET_PATH) : "/var/run/docker.sock";
}

export function hasDockerEndpoint(
  env: DockerEnvLike,
  platform: string,
  existsFn: (p: string) => boolean
): boolean {
  if (env.ENABLE_DOCKER === "false") return false;
  if (platform === "win32") return true;
  if (env.DOCKER_HOST && !env.DOCKER_HOST.startsWith("unix://")) return true;

  if (env.DOCKER_SOCKET_PATH && existsFn(cleanSocketPath(env.DOCKER_SOCKET_PATH))) {
    return true;
  }
  if (env.DOCKER_HOST && env.DOCKER_HOST.startsWith("unix://") && existsFn(cleanSocketPath(env.DOCKER_HOST))) {
    return true;
  }

  return getCandidateSocketPaths(env).some((candidate) => existsFn(candidate));
}

export function shouldAttemptDockerPing(params: {
  enableDockerEnv?: string;
  hasEndpoint: boolean;
  hasDockerCli: boolean;
  hasSystemd: boolean;
}): { ping: boolean; reason: "disabled" | "no_socket_in_sandbox" | "ok" } {
  if (params.enableDockerEnv === "false") {
    return { ping: false, reason: "disabled" };
  }
  if (!params.hasEndpoint && (!params.hasDockerCli || !params.hasSystemd)) {
    return { ping: false, reason: "no_socket_in_sandbox" };
  }
  return { ping: true, reason: "ok" };
}
