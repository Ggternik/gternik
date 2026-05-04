-- Gternik: datos dinámicos para enriquecer respuestas del bot (PostgreSQL)

CREATE TABLE IF NOT EXISTS tenants (
  id            BIGSERIAL PRIMARY KEY,
  tenant_key    TEXT NOT NULL UNIQUE,
  display_name  TEXT NOT NULL,
  handoff_email TEXT,
  handoff_whatsapp_url TEXT,
  status        TEXT NOT NULL DEFAULT 'active',
  created_at    TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at    TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE tenants IS 'Empresas/clientes del SaaS (multi-tenant).';
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS handoff_email TEXT;
ALTER TABLE tenants ADD COLUMN IF NOT EXISTS handoff_whatsapp_url TEXT;

CREATE TABLE IF NOT EXISTS knowledge_items (
  id             BIGSERIAL PRIMARY KEY,
  tenant_id      BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  intent_slug    TEXT,
  title          TEXT NOT NULL,
  content        TEXT NOT NULL,
  source_type    TEXT NOT NULL DEFAULT 'faq',
  metadata_json  JSONB,
  active         BOOLEAN NOT NULL DEFAULT TRUE,
  created_at     TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at     TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE knowledge_items IS 'FAQs/documentos por tenant para respuestas contextualizadas.';

CREATE TABLE IF NOT EXISTS conversations (
  id                  BIGSERIAL PRIMARY KEY,
  tenant_id           BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  channel             TEXT NOT NULL DEFAULT 'web',
  status              TEXT NOT NULL DEFAULT 'open',
  visitor_external_id TEXT,
  visitor_name        TEXT,
  visitor_email       TEXT,
  created_at          TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at          TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE conversations IS 'Sesiones de chat por tenant.';

CREATE TABLE IF NOT EXISTS messages (
  id               BIGSERIAL PRIMARY KEY,
  conversation_id  BIGINT NOT NULL REFERENCES conversations(id) ON DELETE CASCADE,
  tenant_id        BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  role             TEXT NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
  content          TEXT NOT NULL,
  intent_slug      TEXT,
  confidence       DOUBLE PRECISION,
  raw_json         JSONB,
  created_at       TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE messages IS 'Mensajes de cada conversación (usuario y bot).';

CREATE TABLE IF NOT EXISTS leads (
  id                BIGSERIAL PRIMARY KEY,
  tenant_id         BIGINT NOT NULL REFERENCES tenants(id) ON DELETE CASCADE,
  conversation_id   BIGINT REFERENCES conversations(id) ON DELETE SET NULL,
  name              TEXT,
  email             TEXT,
  phone             TEXT,
  note              TEXT,
  source            TEXT NOT NULL DEFAULT 'chat_widget',
  status            TEXT NOT NULL DEFAULT 'new',
  created_at        TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at        TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

COMMENT ON TABLE leads IS 'Leads capturados por tenant.';

CREATE TABLE IF NOT EXISTS lugares_publicos (
  intent_slug   TEXT PRIMARY KEY,
  titulo        TEXT NOT NULL,
  direccion     TEXT NOT NULL,
  telefono      TEXT,
  horario       TEXT,
  mapa_url      TEXT,
  resumen       TEXT,
  acciones_json JSONB,
  activo        BOOLEAN NOT NULL DEFAULT TRUE
);

COMMENT ON TABLE lugares_publicos IS 'Direcciones y datos de contacto por intención (ej. salud.hospital).';

CREATE TABLE IF NOT EXISTS tramites_publicos (
  intent_slug    TEXT PRIMARY KEY,
  oficina        TEXT NOT NULL,
  aranceles_nota TEXT,
  pasos          JSONB NOT NULL DEFAULT '[]'::jsonb,
  documentos     JSONB NOT NULL DEFAULT '[]'::jsonb,
  acciones       JSONB,
  activo         BOOLEAN NOT NULL DEFAULT TRUE
);

COMMENT ON TABLE tramites_publicos IS 'Requisitos y pasos de trámites por intención (ej. tramites.licencia).';

CREATE INDEX IF NOT EXISTS idx_tenants_key ON tenants (tenant_key);
CREATE INDEX IF NOT EXISTS idx_knowledge_tenant_active ON knowledge_items (tenant_id, active);
CREATE INDEX IF NOT EXISTS idx_conversations_tenant_created ON conversations (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_messages_conversation_created ON messages (conversation_id, created_at);
CREATE INDEX IF NOT EXISTS idx_messages_tenant_created ON messages (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_leads_tenant_created ON leads (tenant_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_lugares_activo ON lugares_publicos (activo) WHERE activo = TRUE;
CREATE INDEX IF NOT EXISTS idx_tramites_activo ON tramites_publicos (activo) WHERE activo = TRUE;
