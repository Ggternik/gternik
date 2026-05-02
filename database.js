const { Pool } = require("pg");

/**
 * Pool solo si hay configuración (DATABASE_URL o PGHOST/PGUSER típico).
 */
function createPool() {
  if (process.env.DATABASE_URL) {
    return new Pool({
      connectionString: process.env.DATABASE_URL,
      max: 10,
      idleTimeoutMillis: 30_000,
    });
  }
  if (process.env.PGHOST || process.env.PGUSER || process.env.PGDATABASE) {
    return new Pool({
      host: process.env.PGHOST || "127.0.0.1",
      port: Number(process.env.PGPORT || 5432),
      database: process.env.PGDATABASE || "postgres",
      user: process.env.PGUSER || "postgres",
      password: process.env.PGPASSWORD || "",
      max: 10,
    });
  }
  return null;
}

async function ping(pool) {
  const r = await pool.query("SELECT 1 AS ok");
  return r.rows[0]?.ok === 1;
}

/**
 * Dirección y contacto para intenciones tipo ubicación (salud.hospital).
 */
async function fetchLugarPorIntent(pool, intentSlug) {
  const { rows } = await pool.query(
    `SELECT titulo, direccion, telefono, horario, mapa_url, resumen, acciones_json
     FROM lugares_publicos
     WHERE intent_slug = $1 AND activo = TRUE
     LIMIT 1`,
    [intentSlug]
  );
  return rows[0] || null;
}

/**
 * Requisitos y pasos para trámites (tramites.*).
 */
async function fetchTramitePorIntent(pool, intentSlug) {
  const { rows } = await pool.query(
    `SELECT oficina, aranceles_nota, pasos, documentos, acciones
     FROM tramites_publicos
     WHERE intent_slug = $1 AND activo = TRUE
     LIMIT 1`,
    [intentSlug]
  );
  return rows[0] || null;
}

function mergeLugarEnPayload(payload, row) {
  if (!payload) return;
  payload.title = row.titulo;
  payload.address = row.direccion;
  if (row.telefono) payload.phone = row.telefono;
  if (row.horario) payload.hours = row.horario;
  if (row.mapa_url) payload.mapUrl = row.mapa_url;
  if (row.resumen) payload.summary = row.resumen;
  if (row.acciones_json != null) payload.actions = row.acciones_json;
}

function mergeTramiteEnPayload(payload, row) {
  if (!payload) return;
  payload.office = row.oficina;
  if (row.aranceles_nota) payload.feesNote = row.aranceles_nota;
  if (row.pasos) payload.steps = row.pasos;
  if (row.documentos) payload.documents = row.documentos;
  if (row.acciones != null) payload.actions = row.acciones;
}

/**
 * Copia el objeto structured del NLP y sobrescribe payload con datos de BD si existen.
 */
async function enrichStructuredFromDb(pool, intent, structured) {
  if (!pool || !structured || intent === "None" || !structured.payload) {
    return structured;
  }
  const clone = JSON.parse(JSON.stringify(structured));
  const type = clone.responseType;

  try {
    if (type === "location" && intent === "salud.hospital") {
      const row = await fetchLugarPorIntent(pool, intent);
      if (row) mergeLugarEnPayload(clone.payload, row);
    } else if (type === "procedure" && intent.startsWith("tramites.")) {
      const row = await fetchTramitePorIntent(pool, intent);
      if (row) mergeTramiteEnPayload(clone.payload, row);
    }
  } catch (err) {
    console.error("[db] enrichStructuredFromDb:", err.message);
  }

  return clone;
}

module.exports = {
  createPool,
  ping,
  fetchLugarPorIntent,
  fetchTramitePorIntent,
  enrichStructuredFromDb,
};
