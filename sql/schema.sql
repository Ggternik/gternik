-- Gternik: datos dinámicos para enriquecer respuestas del bot (PostgreSQL)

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

CREATE INDEX IF NOT EXISTS idx_lugares_activo ON lugares_publicos (activo) WHERE activo = TRUE;
CREATE INDEX IF NOT EXISTS idx_tramites_activo ON tramites_publicos (activo) WHERE activo = TRUE;
