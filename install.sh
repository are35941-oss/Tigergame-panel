#!/usr/bin/env bash
# ==============================================================================
#  tigergp Distributed Hosting Panel & Node Daemon Installer
#  Supports: Control Panel, Remote Node Daemon, All-in-One (Both), Update,
#            Create Admin User, Restart, and Uninstall (systemd + Docker/JVM)
# ==============================================================================
set -euo pipefail

# --- Palette (Blue / Green / Cyan / Golden) ---
BLUE='\033[0;34m'
CYAN='\033[0;36m'
GREEN='\033[0;32m'
GOLD='\033[1;33m'
RED='\033[0;31m'
BOLD='\033[1m'
NC='\033[0m'

SCRIPT_SOURCE="${BASH_SOURCE[0]:-$0}"
SCRIPT_DIR="$(cd "$(dirname "$SCRIPT_SOURCE")" 2>/dev/null && pwd || pwd)"
CLONED_TMP_DIR=""

cleanup_cloned_repo() {
  if [[ -n "${CLONED_TMP_DIR:-}" && -d "${CLONED_TMP_DIR:-}" ]]; then
    rm -rf "$CLONED_TMP_DIR"
  fi
}
trap cleanup_cloned_repo EXIT

# --- Defaults (overridable via CLI flags or interactive prompts) ---
ACTION=""
REPO_URL="https://github.com/are35941-oss/Tigergame-panel.git"
REPO_BRANCH="main"
FORCE_UPDATE="false"
PANEL_DIR="/opt/tigergp-panel"
DAEMON_DIR="/opt/tigergp-daemon"
DAEMON_DATA_DIR="/var/lib/tigergp-daemon"
PANEL_PORT="3000"
DAEMON_PORT="8080"
DAEMON_BIND="0.0.0.0"
RUNTIME_TYPE="docker"
APP_URL=""
JWT_SECRET_VAL=""
DAEMON_WS_SECRET_VAL=""
DAEMON_TOKEN_VAL=""
PANEL_URL_VAL=""
SKIP_FIREWALL="false"
NON_INTERACTIVE="false"
IN_PLACE="false"

log_info()    { echo -e "${CYAN}[tigergp]${NC} $*"; }
log_ok()      { echo -e "${GREEN}[  OK  ]${NC} $*"; }
log_warn()    { echo -e "${GOLD}[ WARN ]${NC} $*"; }
log_err()     { echo -e "${RED}[ERROR ]${NC} $*" >&2; }

banner() {
  clear 2>/dev/null || true
  echo -e "${BLUE}======================================================================${NC}"
  echo -e "${GOLD}${BOLD}   TIGERGP${NC} ${CYAN}— Distributed Control Panel & Node Daemon Installer${NC}"
  echo -e "${BLUE}======================================================================${NC}"
}

usage() {
  cat <<'EOF'
Usage: sudo bash install.sh [OPTIONS]

Modes (if omitted, launches interactive menu):
  --panel                 Install / configure tigergp Control Panel
  --node                  Connect this VPS as a lightweight Node Agent (only PANEL_URL + NODE_TOKEN)
  --daemon                Install / configure full tigergp Node Daemon (Docker/JVM worker)
  --both                  Install both Control Panel and Node Daemon on this host
  --one-click-update      Fetch latest from GitHub, backup config, rebuild & restart
  --update                Update existing Panel and/or Daemon from local repo
  --create-admin          Create an admin/owner user in the Control Panel
  --restart               Restart installed tigergp systemd services
  --uninstall             Stop and remove tigergp systemd services

Options:
  --repo=URL              Git repository URL (default: Tigergame-panel on GitHub)
  --branch=NAME           Git branch for one-click update (default: main)
  --force-update          Reset tracked local changes during one-click update
  --panel-dir=PATH        Control Panel install directory (default: /opt/tigergp-panel)
  --daemon-dir=PATH       Node Daemon install directory (default: /opt/tigergp-daemon)
  --data-dir=PATH         Daemon server data directory (default: /var/lib/tigergp-daemon)
  --in-place              Use current repository directory instead of copying to /opt/*
  --port=PORT             Panel HTTP port (default: 3000)
  --daemon-port=PORT      Node Daemon HTTP/WS port (default: 8080)
  --runtime=docker|local  Default execution runtime (default: docker)
  --app-url=URL           Public Panel URL (e.g. https://panel.example.com)
  --panel-url=URL         Panel URL used by Node Agent / Daemon push-heartbeats
  --token=TOKEN           One-time NODE_TOKEN generated in Panel -> Nodes
  --daemon-token=TOKEN    Alias for --token
  --ws-secret=SECRET      Shared WebSocket JWT secret (matches Panel DAEMON_WS_SECRET)
  --skip-firewall         Do not modify ufw / firewalld rules
  --non-interactive       Fail instead of prompting for missing values
  -h, --help              Show this help message
EOF
}

parse_args() {
  while [[ $# -gt 0 ]]; do
    local arg="$1"
    case "$arg" in
      --panel) ACTION="panel"; shift ;;
      --node|--agent) ACTION="node"; shift ;;
      --daemon) ACTION="daemon"; shift ;;
      --both) ACTION="both"; shift ;;
      --one-click-update) ACTION="one-click-update"; shift ;;
      --update) ACTION="update"; shift ;;
      --create-admin) ACTION="create-admin"; shift ;;
      --restart) ACTION="restart"; shift ;;
      --uninstall) ACTION="uninstall"; shift ;;
      --repo=*) REPO_URL="${arg#*=}"; shift ;;
      --branch=*) REPO_BRANCH="${arg#*=}"; shift ;;
      --force-update) FORCE_UPDATE="true"; shift ;;
      --panel-dir=*) PANEL_DIR="${arg#*=}"; shift ;;
      --daemon-dir=*) DAEMON_DIR="${arg#*=}"; shift ;;
      --data-dir=*) DAEMON_DATA_DIR="${arg#*=}"; shift ;;
      --in-place) IN_PLACE="true"; shift ;;
      --port=*) PANEL_PORT="${arg#*=}"; shift ;;
      --daemon-port=*) DAEMON_PORT="${arg#*=}"; shift ;;
      --runtime=*) RUNTIME_TYPE="${arg#*=}"; shift ;;
      --app-url=*) APP_URL="${arg#*=}"; shift ;;
      --panel-url=*) PANEL_URL_VAL="${arg#*=}"; shift ;;
      --panel-url|--panel) PANEL_URL_VAL="${2:-}"; shift 2 ;;
      --token=*) DAEMON_TOKEN_VAL="${arg#*=}"; shift ;;
      --token|-t) DAEMON_TOKEN_VAL="${2:-}"; shift 2 ;;
      --node-token=*) DAEMON_TOKEN_VAL="${arg#*=}"; shift ;;
      --daemon-token=*) DAEMON_TOKEN_VAL="${arg#*=}"; shift ;;
      --ws-secret=*) DAEMON_WS_SECRET_VAL="${arg#*=}"; shift ;;
      --skip-firewall) SKIP_FIREWALL="true"; shift ;;
      --non-interactive) NON_INTERACTIVE="true"; shift ;;
      -h|--help) usage; exit 0 ;;
      *)
        log_err "Unknown option: $arg"
        usage
        exit 1
        ;;
    esac
  done
}

require_root() {
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    log_err "Please run as root (e.g. sudo bash install.sh)"
    exit 1
  fi
}

validate_port() {
  local p="$1"
  if [[ ! "$p" =~ ^[0-9]+$ ]] || (( p < 1 || p > 65535 )); then
    log_err "Invalid port '$p'. Must be an integer between 1 and 65535."
    exit 1
  fi
}

prompt_val() {
  local var_name="$1"
  local prompt_text="$2"
  local default_val="$3"
  local current_val="${!var_name:-}"

  if [[ "$NON_INTERACTIVE" == "true" ]]; then
    if [[ -z "$current_val" ]]; then
      printf -v "$var_name" '%s' "$default_val"
    fi
    return
  fi

  local reply=""
  read -r -p "$(echo -e "${CYAN}${prompt_text}${NC} [${GOLD}${default_val}${NC}]: ")" reply
  if [[ -z "$reply" ]]; then
    printf -v "$var_name" '%s' "$default_val"
  else
    printf -v "$var_name" '%s' "$reply"
  fi
}

prompt_secret() {
  local var_name="$1"
  local prompt_text="$2"
  local current_val="${!var_name:-}"

  if [[ -n "$current_val" ]]; then
    return
  fi
  if [[ "$NON_INTERACTIVE" == "true" ]]; then
    return
  fi

  local reply=""
  read -r -s -p "$(echo -e "${CYAN}${prompt_text}${NC}: ")" reply
  echo ""
  printf -v "$var_name" '%s' "$reply"
}

detect_pkg_manager() {
  if command -v apt-get >/dev/null 2>&1; then
    echo "apt"
  elif command -v dnf >/dev/null 2>&1; then
    echo "dnf"
  elif command -v yum >/dev/null 2>&1; then
    echo "yum"
  elif command -v pacman >/dev/null 2>&1; then
    echo "pacman"
  else
    echo "unknown"
  fi
}

install_base_packages() {
  local pm
  pm="$(detect_pkg_manager)"
  log_info "Ensuring base system packages ($pm)..."
  case "$pm" in
    apt)
      export DEBIAN_FRONTEND=noninteractive
      apt-get update -qq
      apt-get install -y -qq curl git ca-certificates openssl gnupg rsync tar unzip openssh-client >/dev/null
      ;;
    dnf|yum)
      "$pm" install -y -q curl git ca-certificates openssl rsync tar unzip openssh-clients >/dev/null
      ;;
    pacman)
      pacman -Sy --noconfirm --needed curl git ca-certificates openssl rsync tar unzip openssh >/dev/null
      ;;
    *)
      log_warn "Unsupported package manager. Ensure curl, git, openssl, ssh, Node.js 20+, and Docker/Java are installed."
      ;;
  esac
}

ensure_nodejs() {
  local need_install="false"
  if ! command -v node >/dev/null 2>&1; then
    need_install="true"
  else
    local major
    major="$(node -v | sed 's/^v//' | cut -d. -f1)"
    if (( major < 20 )); then
      need_install="true"
    fi
  fi

  if [[ "$need_install" == "false" ]]; then
    log_ok "Node.js $(node -v) already installed."
    return
  fi

  log_info "Installing Node.js 20 LTS..."
  local pm
  pm="$(detect_pkg_manager)"
  case "$pm" in
    apt)
      curl -fsSL https://deb.nodesource.com/setup_20.x | bash - >/dev/null
      apt-get install -y -qq nodejs >/dev/null
      ;;
    dnf|yum)
      curl -fsSL https://rpm.nodesource.com/setup_20.x | bash - >/dev/null
      "$pm" install -y -q nodejs >/dev/null
      ;;
    pacman)
      pacman -Sy --noconfirm --needed nodejs npm >/dev/null
      ;;
    *)
      log_err "Cannot auto-install Node.js 20+ on this OS. Install Node.js 20+ manually and re-run."
      exit 1
      ;;
  esac
  log_ok "Node.js $(node -v) installed."
}

ensure_docker() {
  if command -v docker >/dev/null 2>&1; then
    systemctl enable --now docker >/dev/null 2>&1 || true
    log_ok "Docker Engine already installed."
    return
  fi

  log_info "Installing Docker Engine..."
  curl -fsSL https://get.docker.com | sh
  systemctl enable --now docker >/dev/null 2>&1 || true
  log_ok "Docker Engine installed and running."
}

ensure_java() {
  if command -v java >/dev/null 2>&1; then
    log_ok "Java runtime detected: $(java -version 2>&1 | head -n 1)"
    return
  fi

  log_info "Installing OpenJDK 21 JRE (for local JVM server execution)..."
  local pm
  pm="$(detect_pkg_manager)"
  case "$pm" in
    apt)
      apt-get install -y -qq openjdk-21-jre-headless >/dev/null || apt-get install -y -qq default-jre-headless >/dev/null
      ;;
    dnf|yum)
      "$pm" install -y -q java-21-openjdk-headless >/dev/null
      ;;
    pacman)
      pacman -Sy --noconfirm --needed jre21-openjdk-headless >/dev/null
      ;;
    *)
      log_warn "Install OpenJDK 21 manually to run local JVM servers."
      ;;
  esac
}

ensure_runtime_deps() {
  if [[ "$RUNTIME_TYPE" == "docker" ]]; then
    ensure_docker
  else
    ensure_java
  fi
}

gen_hex_secret() {
  openssl rand -hex 32
}

read_env_var() {
  local file="$1"
  local key="$2"
  if [[ -f "$file" ]]; then
    grep -E "^${key}=" "$file" | head -n1 | cut -d= -f2- | sed -e 's/^"//' -e 's/"$//' -e "s/^'//" -e "s/'$//"
  fi
}

sync_repo_to_dir() {
  local src="$1"
  local dest="$2"
  if [[ "$src" == "$dest" ]]; then
    return
  fi
  mkdir -p "$dest"
  if command -v rsync >/dev/null 2>&1; then
    rsync -a --delete \
      --exclude 'node_modules' \
      --exclude '.data' \
      --exclude '.git' \
      --exclude 'dist' \
      --exclude '.env' \
      "$src/" "$dest/"
  else
    tar -C "$src" \
      --exclude='node_modules' \
      --exclude='.data' \
      --exclude='.git' \
      --exclude='dist' \
      --exclude='.env' \
      -cf - . | tar -C "$dest" -xf -
  fi
}

open_firewall_port() {
  local spec="$1"
  if [[ "$SKIP_FIREWALL" == "true" ]]; then
    return
  fi
  if command -v ufw >/dev/null 2>&1 && ufw status 2>/dev/null | grep -q "Status: active"; then
    ufw allow "$spec" >/dev/null || true
  elif command -v firewall-cmd >/dev/null 2>&1 && systemctl is-active --quiet firewalld; then
    firewall-cmd --permanent --add-port="$spec" >/dev/null 2>&1 || true
    firewall-cmd --reload >/dev/null 2>&1 || true
  fi
}

write_panel_systemd() {
  local dir="$1"
  local node_bin
  node_bin="$(command -v node)"
  cat > /etc/systemd/system/tigergp-panel.service <<EOF
[Unit]
Description=tigergp Control Panel
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
User=root
WorkingDirectory=${dir}
Environment=NODE_ENV=production
EnvironmentFile=${dir}/.env
ExecStart=${node_bin} ${dir}/dist/server.cjs
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now tigergp-panel
}

write_daemon_systemd() {
  local dir="$1"
  local node_bin
  node_bin="$(command -v node)"
  cat > /etc/systemd/system/tigergp-daemon.service <<EOF
[Unit]
Description=tigergp Remote Node Daemon
After=network-online.target docker.service
Wants=network-online.target

[Service]
Type=simple
User=root
WorkingDirectory=${dir}
Environment=NODE_ENV=production
EnvironmentFile=${dir}/.env
ExecStart=${node_bin} ${dir}/dist/index.js
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
  systemctl daemon-reload
  systemctl enable --now tigergp-daemon
}

ensure_repo_source() {
  if [[ -f "${SCRIPT_DIR}/package.json" && -f "${SCRIPT_DIR}/daemon/package.json" ]]; then
    return
  fi
  log_info "Downloading latest repository from ${REPO_URL} (${REPO_BRANCH})..."
  CLONED_TMP_DIR="$(mktemp -d)"
  git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "$CLONED_TMP_DIR"
  SCRIPT_DIR="$CLONED_TMP_DIR"
}

install_panel() {
  log_info "Configuring tigergp Control Panel..."
  ensure_repo_source
  if [[ "$IN_PLACE" == "true" ]]; then
    PANEL_DIR="$SCRIPT_DIR"
  else
    prompt_val PANEL_DIR "Panel install directory" "$PANEL_DIR"
  fi
  prompt_val PANEL_PORT "Panel HTTP port" "$PANEL_PORT"
  validate_port "$PANEL_PORT"

  if [[ "$RUNTIME_TYPE" != "docker" && "$RUNTIME_TYPE" != "local" ]]; then
    RUNTIME_TYPE="docker"
  fi
  if [[ "$NON_INTERACTIVE" != "true" ]]; then
    prompt_val RUNTIME_TYPE "Default container runtime (docker or local)" "$RUNTIME_TYPE"
  fi
  if [[ "$RUNTIME_TYPE" != "docker" && "$RUNTIME_TYPE" != "local" ]]; then
    log_err "Invalid runtime '$RUNTIME_TYPE'. Expected 'docker' or 'local'."
    exit 1
  fi

  local default_ip
  default_ip="$(hostname -I 2>/dev/null | awk '{print $1}')"
  default_ip="${default_ip:-127.0.0.1}"
  prompt_val APP_URL "Public Panel URL" "http://${default_ip}:${PANEL_PORT}"

  ensure_runtime_deps

  if [[ ! -f "${SCRIPT_DIR}/package.json" ]]; then
    log_err "Could not find package.json in ${SCRIPT_DIR}."
    exit 1
  fi

  sync_repo_to_dir "$SCRIPT_DIR" "$PANEL_DIR"

  cd "$PANEL_DIR"
  log_info "Installing Panel npm dependencies..."
  npm install --no-audit --no-fund
  log_info "Building Panel client & server bundle..."
  npm run build

  mkdir -p "${PANEL_DIR}/.data"

  local env_file="${PANEL_DIR}/.env"
  local existing_jwt="" existing_ws=""
  if [[ -f "$env_file" ]]; then
    existing_jwt="$(read_env_var "$env_file" "JWT_SECRET")"
    existing_ws="$(read_env_var "$env_file" "DAEMON_WS_SECRET")"
  fi

  JWT_SECRET_VAL="${JWT_SECRET_VAL:-${existing_jwt:-$(gen_hex_secret)}}"
  DAEMON_WS_SECRET_VAL="${DAEMON_WS_SECRET_VAL:-${existing_ws:-$(gen_hex_secret)}}"
  local enable_docker="false"
  [[ "$RUNTIME_TYPE" == "docker" ]] && enable_docker="true"

  cat > "$env_file" <<EOF
NODE_ENV=production
PORT=${PANEL_PORT}
APP_URL=${APP_URL}
JWT_SECRET=${JWT_SECRET_VAL}
DAEMON_WS_SECRET=${DAEMON_WS_SECRET_VAL}
ENABLE_DOCKER=${enable_docker}
DOCKER_SOCKET_PATH=/var/run/docker.sock
EOF
  chmod 600 "$env_file"

  # Persist locked defaultRuntime into .data/settings.json without clobbering existing settings
  node -e '
    const fs = require("fs");
    const p = process.argv[1];
    let data = {};
    try { data = JSON.parse(fs.readFileSync(p, "utf8")); } catch {}
    data.defaultRuntime = process.argv[2];
    fs.writeFileSync(p, JSON.stringify(data, null, 2));
  ' "${PANEL_DIR}/.data/settings.json" "$RUNTIME_TYPE"

  write_panel_systemd "$PANEL_DIR"
  open_firewall_port "${PANEL_PORT}/tcp"
  open_firewall_port "6868/tcp"

  log_ok "tigergp Control Panel installed and running on ${APP_URL}"
  echo -e "${GOLD}  DAEMON_WS_SECRET (keep private; match this on worker Daemons):${NC}"
  echo -e "  ${GREEN}${DAEMON_WS_SECRET_VAL}${NC}"
}

install_node_agent() {
  log_info "Connecting VPS Node Agent to tigergp Panel..."

  if [[ -z "$PANEL_URL_VAL" ]]; then
    prompt_val PANEL_URL_VAL "Control Panel URL (e.g. https://panel.example.com)" ""
  fi
  if [[ -z "$DAEMON_TOKEN_VAL" ]]; then
    prompt_secret DAEMON_TOKEN_VAL "Enter NODE_TOKEN from Panel (Nodes -> Add Remote Node)"
  fi

  PANEL_URL_VAL="${PANEL_URL_VAL%/}"
  if [[ ! "$PANEL_URL_VAL" =~ ^https?://[a-zA-Z0-9._:/-]+$ ]]; then
    log_err "Valid PANEL_URL is required (pass --panel-url=https://your-panel.com)."
    exit 1
  fi
  if [[ ! "$DAEMON_TOKEN_VAL" =~ ^[a-zA-Z0-9_-]{8,128}$ ]]; then
    log_err "Valid NODE_TOKEN is required (pass --token=YOUR_NODE_TOKEN)."
    exit 1
  fi

  local node_dir="/opt/tigergp-node"
  if [[ "${EUID:-$(id -u)}" -ne 0 ]]; then
    node_dir="${HOME}/.tigergp-node"
  fi
  mkdir -p "$node_dir"

  log_info "Downloading node-agent.js from Panel or GitHub..."
  if ! curl -fsSL "${PANEL_URL_VAL}/api/nodes/agent.js" -o "${node_dir}/node-agent.js"; then
    local raw_base="${REPO_URL%.git}"
    raw_base="${raw_base/github.com/raw.githubusercontent.com}"
    curl -fsSL "${raw_base}/${REPO_BRANCH}/node-agent.js" -o "${node_dir}/node-agent.js"
  fi
  chmod 755 "${node_dir}/node-agent.js"
  node --check "${node_dir}/node-agent.js"

  umask 077
  cat > "${node_dir}/.env.agent" <<EOF
PANEL_URL=${PANEL_URL_VAL}
NODE_TOKEN=${DAEMON_TOKEN_VAL}
EOF
  chmod 600 "${node_dir}/.env.agent"

  if [[ -f "${node_dir}/agent.pid" ]]; then
    local old_pid
    old_pid="$(cat "${node_dir}/agent.pid" 2>/dev/null || true)"
    if [[ -n "$old_pid" ]] && kill -0 "$old_pid" 2>/dev/null; then
      kill "$old_pid" 2>/dev/null || true
      sleep 1
    fi
    rm -f "${node_dir}/agent.pid"
  fi

  local node_bin
  node_bin="$(command -v node)"

  if [[ "${EUID:-$(id -u)}" -eq 0 ]] && command -v systemctl >/dev/null 2>&1 && [[ -d /run/systemd/system ]]; then
    cat > /etc/systemd/system/tigergp-node.service <<EOF
[Unit]
Description=tigergp Lightweight Node Agent
After=network-online.target
Wants=network-online.target

[Service]
Type=simple
User=root
WorkingDirectory=${node_dir}
EnvironmentFile=${node_dir}/.env.agent
ExecStart=${node_bin} ${node_dir}/node-agent.js
Restart=always
RestartSec=5
LimitNOFILE=65536

[Install]
WantedBy=multi-user.target
EOF
    systemctl daemon-reload
    systemctl enable tigergp-node >/dev/null 2>&1 || true
    systemctl restart tigergp-node
    sleep 2
    if systemctl is-active --quiet tigergp-node; then
      log_ok "Node Agent is ONLINE and connected to ${PANEL_URL_VAL} via systemd (tigergp-node)!"
      log_info "View logs: journalctl -u tigergp-node -f"
    else
      log_err "tigergp-node failed to start. Check: journalctl -u tigergp-node -n 30"
      exit 1
    fi
  else
    nohup "$node_bin" "${node_dir}/node-agent.js" --panel "$PANEL_URL_VAL" --token "$DAEMON_TOKEN_VAL" > "${node_dir}/agent.log" 2>&1 &
    local agent_pid=$!
    echo "$agent_pid" > "${node_dir}/agent.pid"
    sleep 2
    if kill -0 "$agent_pid" 2>/dev/null; then
      log_ok "Node Agent is ONLINE (PID ${agent_pid}) and connected to ${PANEL_URL_VAL}!"
      log_info "View logs: tail -f ${node_dir}/agent.log"
    else
      log_err "Node Agent exited unexpectedly. Log:"
      cat "${node_dir}/agent.log" >&2 || true
      exit 1
    fi
  fi
}

install_daemon() {
  log_info "Configuring tigergp Node Daemon (Worker Agent)..."
  ensure_repo_source
  if [[ "$IN_PLACE" == "true" ]]; then
    DAEMON_DIR="${SCRIPT_DIR}/daemon"
  else
    prompt_val DAEMON_DIR "Daemon install directory" "$DAEMON_DIR"
  fi
  prompt_val DAEMON_DATA_DIR "Daemon server workspace directory" "$DAEMON_DATA_DIR"
  prompt_val DAEMON_PORT "Daemon API/WebSocket port" "$DAEMON_PORT"
  validate_port "$DAEMON_PORT"

  if [[ "$NON_INTERACTIVE" != "true" ]]; then
    prompt_val RUNTIME_TYPE "Execution runtime on this node (docker or local)" "$RUNTIME_TYPE"
  fi
  ensure_runtime_deps

  local daemon_src="${SCRIPT_DIR}/daemon"
  if [[ ! -f "${daemon_src}/package.json" ]]; then
    log_err "Could not find daemon/package.json in ${SCRIPT_DIR}."
    exit 1
  fi

  sync_repo_to_dir "$daemon_src" "$DAEMON_DIR"
  mkdir -p "$DAEMON_DATA_DIR"

  cd "$DAEMON_DIR"
  log_info "Installing Daemon npm dependencies..."
  npm install --no-audit --no-fund
  log_info "Compiling Daemon TypeScript..."
  npm run build

  local env_file="${DAEMON_DIR}/.env"
  local existing_token="" existing_ws="" existing_panel_url=""
  if [[ -f "$env_file" ]]; then
    existing_token="$(read_env_var "$env_file" "DAEMON_TOKEN")"
    existing_ws="$(read_env_var "$env_file" "PANEL_WS_JWT_SECRET")"
    existing_panel_url="$(read_env_var "$env_file" "PANEL_URL")"
  fi

  DAEMON_TOKEN_VAL="${DAEMON_TOKEN_VAL:-$existing_token}"
  DAEMON_WS_SECRET_VAL="${DAEMON_WS_SECRET_VAL:-$existing_ws}"
  PANEL_URL_VAL="${PANEL_URL_VAL:-$existing_panel_url}"

  if [[ -z "$DAEMON_TOKEN_VAL" ]]; then
    prompt_secret DAEMON_TOKEN_VAL "Enter DAEMON_TOKEN from Panel (Nodes -> Add Remote Node)"
  fi
  if [[ -z "$DAEMON_TOKEN_VAL" ]]; then
    DAEMON_TOKEN_VAL="tgnd_$(gen_hex_secret | cut -c1-48)"
    log_warn "No DAEMON_TOKEN entered. Generated placeholder token — update ${env_file} with your Panel Setup Token."
  fi

  if [[ -z "$DAEMON_WS_SECRET_VAL" ]]; then
    prompt_secret DAEMON_WS_SECRET_VAL "Enter PANEL_WS_JWT_SECRET (matches Panel DAEMON_WS_SECRET)"
  fi
  if [[ -z "$DAEMON_WS_SECRET_VAL" ]]; then
    DAEMON_WS_SECRET_VAL="$(gen_hex_secret)"
    log_warn "No PANEL_WS_JWT_SECRET entered. Generated one — ensure it matches Panel DAEMON_WS_SECRET for direct WS console."
  fi

  if [[ -z "$PANEL_URL_VAL" ]]; then
    prompt_val PANEL_URL_VAL "Control Panel URL for push heartbeats (optional)" ""
  fi

  local use_docker="true"
  [[ "$RUNTIME_TYPE" == "local" ]] && use_docker="false"

  cat > "$env_file" <<EOF
NODE_ENV=production
DAEMON_PORT=${DAEMON_PORT}
DAEMON_BIND=${DAEMON_BIND}
DATA_DIR=${DAEMON_DATA_DIR}
DAEMON_TOKEN=${DAEMON_TOKEN_VAL}
PANEL_WS_JWT_SECRET=${DAEMON_WS_SECRET_VAL}
PANEL_URL=${PANEL_URL_VAL}
USE_DOCKER=${use_docker}
DOCKER_SOCKET_PATH=/var/run/docker.sock
EOF
  chmod 600 "$env_file"

  write_daemon_systemd "$DAEMON_DIR"
  open_firewall_port "${DAEMON_PORT}/tcp"
  open_firewall_port "25565:25600/tcp"
  open_firewall_port "25565:25600/udp"

  log_ok "tigergp Node Daemon installed and running on port ${DAEMON_PORT}."
  log_info "Service status: systemctl status tigergp-daemon"
}

backup_panel_state() {
  local dir="$1"
  local ts
  ts="$(date +%Y%m%d_%H%M%S)"
  local backup_dir="${dir}/.update-backup-${ts}"
  mkdir -p "$backup_dir"
  [[ -f "${dir}/.env" ]] && cp -a "${dir}/.env" "${backup_dir}/.env"
  if [[ -d "${dir}/.data" ]]; then
    mkdir -p "${backup_dir}/.data"
    find "${dir}/.data" -maxdepth 1 -type f -exec cp -a {} "${backup_dir}/.data/" \;
  fi
  if [[ -d "${dir}/dist" ]]; then
    cp -a "${dir}/dist" "${backup_dir}/dist"
  fi
  echo "$backup_dir"
}

check_panel_health() {
  local port="$1"
  local attempts=10
  for ((i=1; i<=attempts; i++)); do
    if curl -fsS "http://127.0.0.1:${port}/api/health" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

one_click_update() {
  local target_panel="$PANEL_DIR"
  if [[ "$IN_PLACE" == "true" ]]; then
    target_panel="$SCRIPT_DIR"
  elif [[ ! -f "${target_panel}/package.json" && -f "${SCRIPT_DIR}/package.json" ]]; then
    target_panel="$SCRIPT_DIR"
  fi

  local tmp_repo=""
  cleanup_tmp() {
    if [[ -n "${tmp_repo:-}" && -d "${tmp_repo:-}" ]]; then
      rm -rf "${tmp_repo}"
    fi
  }
  trap cleanup_tmp RETURN

  log_info "Starting one-click tigergp update (${REPO_URL} @ ${REPO_BRANCH})..."

  local updated="false"
  local source_dir="$SCRIPT_DIR"

  if [[ -d "${target_panel}/" && -f "${target_panel}/package.json" ]]; then
    local backup_dir
    backup_dir="$(backup_panel_state "$target_panel")"
    log_ok "Saved safety backup to ${backup_dir}"

    if [[ -d "${target_panel}/.git" ]]; then
      cd "$target_panel"
      log_info "Pulling latest commits from origin/${REPO_BRANCH}..."
      git fetch --quiet origin "$REPO_BRANCH" || git fetch --quiet "$REPO_URL" "$REPO_BRANCH"
      if [[ "$FORCE_UPDATE" == "true" ]]; then
        git reset --hard "origin/${REPO_BRANCH}"
      else
        git pull --ff-only origin "$REPO_BRANCH" || {
          log_warn "Fast-forward pull skipped due to local changes; falling back to clean GitHub archive sync."
          tmp_repo="$(mktemp -d)"
          git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "$tmp_repo"
          sync_repo_to_dir "$tmp_repo" "$target_panel"
        }
      fi
      source_dir="$target_panel"
    else
      tmp_repo="$(mktemp -d)"
      log_info "Cloning latest ${REPO_BRANCH} snapshot from GitHub..."
      git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "$tmp_repo"
      sync_repo_to_dir "$tmp_repo" "$target_panel"
      source_dir="$tmp_repo"
    fi

    cd "$target_panel"
    log_info "Installing Panel dependencies..."
    npm install --no-audit --no-fund
    log_info "Rebuilding Panel client & server..."
    if ! npm run build; then
      log_err "Panel build failed! Restoring previous dist/ backup..."
      if [[ -d "${backup_dir}/dist" ]]; then
        rm -rf "${target_panel}/dist"
        cp -a "${backup_dir}/dist" "${target_panel}/dist"
      fi
      exit 1
    fi

    local detected_port
    detected_port="$(read_env_var "${target_panel}/.env" "PORT")"
    detected_port="${detected_port:-$PANEL_PORT}"

    if systemctl list-unit-files 2>/dev/null | grep -q "tigergp-panel.service"; then
      log_info "Restarting tigergp-panel systemd service..."
      systemctl restart tigergp-panel
      if check_panel_health "$detected_port"; then
        log_ok "Panel health check passed on port ${detected_port}."
      else
        log_warn "Panel restarted, waiting for health check on port ${detected_port}. Run: journalctl -u tigergp-panel -n 40"
      fi
    else
      log_ok "Panel updated and rebuilt (systemd service not registered; restart your process if running manually)."
    fi

    local rev="latest"
    if [[ -d "${target_panel}/.git" ]]; then
      rev="$(git -C "$target_panel" rev-parse --short HEAD 2>/dev/null || echo 'latest')"
    fi
    log_ok "Control Panel updated to ${rev}."
    updated="true"
  fi

  if [[ -d "$DAEMON_DIR" && -f "${DAEMON_DIR}/package.json" ]]; then
    if [[ -z "$tmp_repo" && ( "$updated" == "false" || ! -d "${source_dir}/daemon" ) ]]; then
      tmp_repo="$(mktemp -d)"
      git clone --depth 1 --branch "$REPO_BRANCH" "$REPO_URL" "$tmp_repo"
      source_dir="$tmp_repo"
    fi
    if [[ -d "${source_dir}/daemon" ]]; then
      log_info "Updating Node Daemon in ${DAEMON_DIR}..."
      sync_repo_to_dir "${source_dir}/daemon" "$DAEMON_DIR"
      cd "$DAEMON_DIR"
      npm install --no-audit --no-fund
      npm run build
      if systemctl list-unit-files 2>/dev/null | grep -q "tigergp-daemon.service"; then
        systemctl restart tigergp-daemon
      fi
      log_ok "Node Daemon updated and restarted."
      updated="true"
    fi
  fi

  if [[ "$updated" == "false" ]]; then
    log_err "No existing Panel (${target_panel}) or Daemon (${DAEMON_DIR}) installation found to update."
    exit 1
  fi
}

update_existing() {
  local updated="false"
  if [[ -d "$PANEL_DIR" && -f "${PANEL_DIR}/package.json" ]]; then
    log_info "Updating Panel in ${PANEL_DIR}..."
    sync_repo_to_dir "$SCRIPT_DIR" "$PANEL_DIR"
    cd "$PANEL_DIR"
    npm install --no-audit --no-fund
    npm run build
    systemctl restart tigergp-panel || true
    log_ok "Panel updated and restarted."
    updated="true"
  fi
  if [[ -d "$DAEMON_DIR" && -f "${DAEMON_DIR}/package.json" ]]; then
    log_info "Updating Node Daemon in ${DAEMON_DIR}..."
    sync_repo_to_dir "${SCRIPT_DIR}/daemon" "$DAEMON_DIR"
    cd "$DAEMON_DIR"
    npm install --no-audit --no-fund
    npm run build
    systemctl restart tigergp-daemon || true
    log_ok "Node Daemon updated and restarted."
    updated="true"
  fi
  if [[ "$updated" == "false" ]]; then
    log_warn "No existing Panel (${PANEL_DIR}) or Daemon (${DAEMON_DIR}) installation found."
  fi
}

create_admin_user() {
  local target_dir="$PANEL_DIR"
  if [[ ! -d "$target_dir" && -f "${SCRIPT_DIR}/scripts/createuser.ts" ]]; then
    target_dir="$SCRIPT_DIR"
  fi
  if [[ ! -f "${target_dir}/scripts/createuser.ts" ]]; then
    log_err "Panel directory not found at ${target_dir}."
    exit 1
  fi
  cd "$target_dir"
  npm run createuser
}

restart_services() {
  if systemctl list-unit-files | grep -q "tigergp-panel.service"; then
    systemctl restart tigergp-panel && log_ok "Restarted tigergp-panel"
  fi
  if systemctl list-unit-files | grep -q "tigergp-daemon.service"; then
    systemctl restart tigergp-daemon && log_ok "Restarted tigergp-daemon"
  fi
  if systemctl list-unit-files | grep -q "tigergp-node.service"; then
    systemctl restart tigergp-node && log_ok "Restarted tigergp-node"
  fi
}

uninstall_services() {
  for svc in tigergp-panel tigergp-daemon tigergp-node; do
    if systemctl list-unit-files | grep -q "${svc}.service"; then
      systemctl disable --now "$svc" || true
      rm -f "/etc/systemd/system/${svc}.service"
      log_ok "Removed systemd service ${svc}"
    fi
  done
  systemctl daemon-reload
  log_info "Application files and server data in ${PANEL_DIR} / ${DAEMON_DATA_DIR} were preserved for safety."
}

interactive_menu() {
  banner
  echo -e "  ${CYAN}1)${NC} Install ${BOLD}tigergp Control Panel${NC} (UI + API + Scheduler)"
  echo -e "  ${GREEN}2)${NC} Connect ${BOLD}VPS Node Agent${NC} (Fast Online — Only PANEL_URL + NODE_TOKEN)"
  echo -e "  ${CYAN}3)${NC} Install ${BOLD}tigergp Full Node Daemon${NC} (Docker/JVM Container Host)"
  echo -e "  ${CYAN}4)${NC} Install ${BOLD}Both${NC} (All-in-One Panel + Local Daemon)"
  echo -e "  ${GOLD}5)${NC} ${BOLD}One-Click Panel Updater${NC} (GitHub Pull + Backup + Rebuild)"
  echo -e "  ${CYAN}6)${NC} Update from Local Directory"
  echo -e "  ${CYAN}7)${NC} Create Admin / Owner User"
  echo -e "  ${CYAN}8)${NC} Restart tigergp Services"
  echo -e "  ${CYAN}9)${NC} Uninstall systemd Services"
  echo -e "  ${CYAN}0)${NC} Exit"
  echo ""
  local choice=""
  read -r -p "$(echo -e "${GOLD}Select an option [0-9]: ${NC}")" choice
  case "$choice" in
    1) ACTION="panel" ;;
    2) ACTION="node" ;;
    3) ACTION="daemon" ;;
    4) ACTION="both" ;;
    5) ACTION="one-click-update" ;;
    6) ACTION="update" ;;
    7) ACTION="create-admin" ;;
    8) ACTION="restart" ;;
    9) ACTION="uninstall" ;;
    0) exit 0 ;;
    *) log_err "Invalid selection."; exit 1 ;;
  esac
}

main() {
  parse_args "$@"
  if [[ "$ACTION" != "node" ]]; then
    require_root
  fi

  if [[ -z "$ACTION" ]]; then
    if [[ "$NON_INTERACTIVE" == "true" ]]; then
      log_err "Specify one of --panel, --node, --daemon, --both, --one-click-update, --update, --create-admin, --restart, or --uninstall in non-interactive mode."
      exit 1
    fi
    interactive_menu
    if [[ "$ACTION" != "node" ]]; then
      require_root
    fi
  fi

  case "$ACTION" in
    panel)
      install_base_packages
      ensure_nodejs
      install_panel
      ;;
    node)
      if [[ "${EUID:-$(id -u)}" -eq 0 ]]; then
        install_base_packages
        ensure_nodejs
      fi
      install_node_agent
      ;;
    daemon)
      install_base_packages
      ensure_nodejs
      install_daemon
      ;;
    both)
      install_base_packages
      ensure_nodejs
      install_panel
      PANEL_URL_VAL="${PANEL_URL_VAL:-http://127.0.0.1:${PANEL_PORT}}"
      install_daemon
      ;;
    one-click-update)
      ensure_nodejs
      one_click_update
      ;;
    update)
      ensure_nodejs
      update_existing
      ;;
    create-admin)
      create_admin_user
      ;;
    restart)
      restart_services
      ;;
    uninstall)
      uninstall_services
      ;;
    *)
      log_err "Unknown action: $ACTION"
      exit 1
      ;;
  esac
}

main "$@"
