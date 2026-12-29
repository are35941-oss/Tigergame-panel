export const NODE_TOKEN_REGEX = /^[a-zA-Z0-9_-]{8,128}$/;
const UNSAFE_URL_CHARS = /[\s"'`$\\;|&<>]/;

export function sanitizePanelOrigin(rawUrl: string): string {
  const trimmed = String(rawUrl || "").trim().replace(/\/+$/, "");
  if (!trimmed || UNSAFE_URL_CHARS.test(trimmed)) {
    throw new Error("Invalid panel URL");
  }
  let parsed: URL;
  try {
    parsed = new URL(trimmed);
  } catch {
    throw new Error("Invalid panel URL");
  }
  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error("Panel URL must use http or https");
  }
  if (parsed.username || parsed.password || parsed.search || parsed.hash) {
    throw new Error("Panel URL must not include credentials, query strings, or fragments");
  }
  const cleanPath = parsed.pathname.replace(/\/+$/, "");
  return `${parsed.origin}${cleanPath}`;
}

export function isValidNodeTokenFormat(token: string): boolean {
  return NODE_TOKEN_REGEX.test(String(token || "").trim());
}

export const GITHUB_INSTALL_SH_URL =
  "https://raw.githubusercontent.com/are35941-oss/Tigergame-panel/main/install.sh";

export function buildOneLineCurlInstallCommand(panelUrl: string, token: string): string {
  const cleanPanel = sanitizePanelOrigin(panelUrl);
  const cleanToken = String(token || "").trim();
  if (!isValidNodeTokenFormat(cleanToken)) {
    throw new Error("Invalid node token format");
  }
  return `curl -fsSL ${GITHUB_INSTALL_SH_URL} | sudo bash -s -- --node --panel-url=${cleanPanel} --token=${cleanToken}`;
}

export function buildNodeInstallScript(opts: {
  panelUrl: string;
  defaultToken?: string;
}): string {
  const cleanPanel = sanitizePanelOrigin(opts.panelUrl);
  const defaultToken = String(opts.defaultToken || "").trim();
  if (defaultToken && !isValidNodeTokenFormat(defaultToken)) {
    throw new Error("Invalid node token format");
  }

  return `#!/usr/bin/env bash
set -euo pipefail

PANEL_URL="${cleanPanel}"
NODE_TOKEN="${defaultToken}"
SERVICE_NAME="tigergp-node"

while [ "$#" -gt 0 ]; do
  case "$1" in
    --token|-t)
      NODE_TOKEN="\${2:-}"
      shift 2
      ;;
    --token=*)
      NODE_TOKEN="\${1#*=}"
      shift
      ;;
    --panel|-p)
      PANEL_URL="\${2:-}"
      shift 2
      ;;
    --panel=*)
      PANEL_URL="\${1#*=}"
      shift
      ;;
    *)
      shift
      ;;
  esac
done

PANEL_URL="\${PANEL_URL%/}"

if [ -z "$NODE_TOKEN" ]; then
  echo "[tigergp-node] ERROR: NODE_TOKEN is missing. Pass --token YOUR_NODE_TOKEN." >&2
  exit 1
fi

if ! [[ "$NODE_TOKEN" =~ ^[a-zA-Z0-9_-]{8,128}$ ]]; then
  echo "[tigergp-node] ERROR: Invalid NODE_TOKEN format." >&2
  exit 1
fi

if ! [[ "$PANEL_URL" =~ ^https?://[a-zA-Z0-9._:/-]+$ ]]; then
  echo "[tigergp-node] ERROR: Invalid PANEL_URL." >&2
  exit 1
fi

run_pkg() {
  if [ "$(id -u)" -eq 0 ]; then
    "$@"
  elif command -v sudo >/dev/null 2>&1; then
    sudo "$@"
  else
    echo "[tigergp-node] ERROR: Root or sudo is required to install Node.js/curl automatically." >&2
    exit 1
  fi
}

ensure_node_and_curl() {
  if ! command -v curl >/dev/null 2>&1; then
    echo "[tigergp-node] Installing curl..."
    if command -v apt-get >/dev/null 2>&1; then
      run_pkg apt-get update -qq && run_pkg apt-get install -y -qq curl ca-certificates
    elif command -v dnf >/dev/null 2>&1; then
      run_pkg dnf install -y -q curl ca-certificates
    elif command -v yum >/dev/null 2>&1; then
      run_pkg yum install -y -q curl ca-certificates
    elif command -v apk >/dev/null 2>&1; then
      run_pkg apk add --no-cache curl ca-certificates
    elif command -v pacman >/dev/null 2>&1; then
      run_pkg pacman -Sy --noconfirm curl ca-certificates
    fi
  fi

  local need_node=0
  if ! command -v node >/dev/null 2>&1; then
    need_node=1
  else
    local major
    major="$(node -v 2>/dev/null | sed 's/^v//' | cut -d. -f1 || echo 0)"
    if [ "\${major:-0}" -lt 18 ] 2>/dev/null; then
      need_node=1
    fi
  fi

  if [ "$need_node" -eq 1 ]; then
    echo "[tigergp-node] Installing Node.js 20 LTS..."
    if command -v apt-get >/dev/null 2>&1; then
      run_pkg apt-get update -qq
      run_pkg apt-get install -y -qq curl ca-certificates gnupg
      if [ "$(id -u)" -eq 0 ]; then
        curl -fsSL https://deb.nodesource.com/setup_20.x | bash -
      else
        curl -fsSL https://deb.nodesource.com/setup_20.x | sudo -E bash -
      fi
      run_pkg apt-get install -y -qq nodejs
    elif command -v dnf >/dev/null 2>&1; then
      if [ "$(id -u)" -eq 0 ]; then
        curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
      else
        curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo -E bash -
      fi
      run_pkg dnf install -y -q nodejs
    elif command -v yum >/dev/null 2>&1; then
      if [ "$(id -u)" -eq 0 ]; then
        curl -fsSL https://rpm.nodesource.com/setup_20.x | bash -
      else
        curl -fsSL https://rpm.nodesource.com/setup_20.x | sudo -E bash -
      fi
      run_pkg yum install -y -q nodejs
    elif command -v apk >/dev/null 2>&1; then
      run_pkg apk add --no-cache nodejs npm
    elif command -v pacman >/dev/null 2>&1; then
      run_pkg pacman -Sy --noconfirm nodejs
    else
      echo "[tigergp-node] ERROR: Unsupported package manager. Install Node.js 18+ manually." >&2
      exit 1
    fi
  fi
}

ensure_node_and_curl

NODE_BIN="$(command -v node)"
if [ "$(id -u)" -eq 0 ]; then
  INSTALL_DIR="/opt/tigergp-node"
else
  INSTALL_DIR="\${HOME}/.tigergp-node"
fi

mkdir -p "$INSTALL_DIR"
echo "[tigergp-node] Downloading latest TigerGP node agent..."
curl -fsSL "\${PANEL_URL}/api/nodes/agent.js" -o "\${INSTALL_DIR}/node-agent.js"
chmod 755 "\${INSTALL_DIR}/node-agent.js"
"$NODE_BIN" --check "\${INSTALL_DIR}/node-agent.js"

umask 077
cat > "\${INSTALL_DIR}/.env.agent" <<EOF
PANEL_URL=\${PANEL_URL}
NODE_TOKEN=\${NODE_TOKEN}
EOF
chmod 600 "\${INSTALL_DIR}/.env.agent"

if [ -f "\${INSTALL_DIR}/agent.pid" ]; then
  OLD_PID="$(cat "\${INSTALL_DIR}/agent.pid" 2>/dev/null || true)"
  if [ -n "$OLD_PID" ] && kill -0 "$OLD_PID" 2>/dev/null; then
    kill "$OLD_PID" 2>/dev/null || true
    sleep 1
  fi
  rm -f "\${INSTALL_DIR}/agent.pid"
fi

if [ "$(id -u)" -eq 0 ] && command -v systemctl >/dev/null 2>&1 && [ -d /run/systemd/system ]; then
  echo "[tigergp-node] Configuring systemd service (\${SERVICE_NAME})..."
  cat > "/etc/systemd/system/\${SERVICE_NAME}.service" <<EOF
[Unit]
Description=TigerGP Node Worker Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
WorkingDirectory=\${INSTALL_DIR}
EnvironmentFile=\${INSTALL_DIR}/.env.agent
ExecStart=\${NODE_BIN} \${INSTALL_DIR}/node-agent.js
Restart=always
RestartSec=5

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable "\${SERVICE_NAME}" >/dev/null 2>&1 || true
  systemctl restart "\${SERVICE_NAME}"
  sleep 2
  if systemctl is-active --quiet "\${SERVICE_NAME}"; then
    echo "[tigergp-node] SUCCESS: Node agent is running via systemd and connected to \${PANEL_URL}!"
    echo "[tigergp-node] Logs: journalctl -u \${SERVICE_NAME} -f"
  else
    echo "[tigergp-node] WARNING: Service started with errors. Check: journalctl -u \${SERVICE_NAME} -n 30" >&2
    exit 1
  fi
else
  echo "[tigergp-node] Starting background agent process..."
  nohup "$NODE_BIN" "\${INSTALL_DIR}/node-agent.js" --panel "$PANEL_URL" --token "$NODE_TOKEN" > "\${INSTALL_DIR}/agent.log" 2>&1 &
  AGENT_PID=$!
  echo "$AGENT_PID" > "\${INSTALL_DIR}/agent.pid"
  sleep 2
  if kill -0 "$AGENT_PID" 2>/dev/null; then
    echo "[tigergp-node] SUCCESS: Node agent is ONLINE (PID \${AGENT_PID}) and connected to \${PANEL_URL}!"
    echo "[tigergp-node] Logs: tail -f \${INSTALL_DIR}/agent.log"
  else
    echo "[tigergp-node] ERROR: Node agent failed to start. Log output:" >&2
    cat "\${INSTALL_DIR}/agent.log" >&2 || true
    exit 1
  fi
fi
`;
}
