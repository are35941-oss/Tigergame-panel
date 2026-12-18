-- PostgreSQL Migration: Multi-Node (Controller–Daemon) Architecture for tigergp
-- Compatible with PostgreSQL 14+

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Remote / Local Execution Nodes
CREATE TABLE IF NOT EXISTS nodes (
    id                  UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name                VARCHAR(128) NOT NULL,
    fqdn_or_ip          VARCHAR(255) NOT NULL,
    daemon_port         INTEGER NOT NULL DEFAULT 8080 CHECK (daemon_port BETWEEN 1 AND 65535),
    use_ssl             BOOLEAN NOT NULL DEFAULT TRUE,
    daemon_token_hash   CHAR(64) NOT NULL,
    daemon_token_enc    TEXT NOT NULL,
    total_memory_mb     INTEGER NOT NULL CHECK (total_memory_mb > 0),
    total_disk_mb       INTEGER NOT NULL CHECK (total_disk_mb > 0),
    total_cpu_cores     NUMERIC(6, 2) NOT NULL DEFAULT 4 CHECK (total_cpu_cores > 0),
    free_memory_mb      INTEGER,
    free_disk_mb        INTEGER,
    cpu_usage_pct       NUMERIC(5, 2) DEFAULT 0,
    os_info             VARCHAR(255),
    location            VARCHAR(128) NOT NULL DEFAULT 'Global',
    status              VARCHAR(20) NOT NULL DEFAULT 'offline'
                            CHECK (status IN ('online', 'offline', 'maintenance')),
    last_heartbeat_at   TIMESTAMPTZ,
    created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_nodes_status ON nodes (status);
CREATE INDEX IF NOT EXISTS idx_nodes_location ON nodes (location);
CREATE UNIQUE INDEX IF NOT EXISTS idx_nodes_endpoint ON nodes (fqdn_or_ip, daemon_port);

-- 2. IP & Port Allocations per Node (prevents Minecraft port collisions)
CREATE TABLE IF NOT EXISTS node_allocations (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    node_id     UUID NOT NULL REFERENCES nodes(id) ON DELETE CASCADE,
    ip          INET NOT NULL DEFAULT '0.0.0.0',
    port        INTEGER NOT NULL CHECK (port BETWEEN 1 AND 65535),
    alias       VARCHAR(255),
    server_id   UUID UNIQUE,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT NOW(),
    CONSTRAINT uq_node_ip_port UNIQUE (node_id, ip, port)
);

CREATE INDEX IF NOT EXISTS idx_allocations_free ON node_allocations (node_id) WHERE server_id IS NULL;

-- 3. Servers Table Update (links every server to a host node + allocation)
ALTER TABLE servers
    ADD COLUMN IF NOT EXISTS node_id UUID REFERENCES nodes(id) ON DELETE RESTRICT,
    ADD COLUMN IF NOT EXISTS allocation_id UUID REFERENCES node_allocations(id) ON DELETE RESTRICT;

CREATE INDEX IF NOT EXISTS idx_servers_node_id ON servers (node_id);
CREATE UNIQUE INDEX IF NOT EXISTS idx_servers_allocation_id ON servers (allocation_id) WHERE allocation_id IS NOT NULL;
