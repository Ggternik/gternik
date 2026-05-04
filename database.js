const { Pool } = require("pg");
const { parsePostgresConnectionString } = require("./dbUrl");

/**
 * Pool solo si hay configuración (DATABASE_URL o PGHOST/PGUSER típico).
 */
function createPool() {
  if (process.env.DATABASE_URL) {
    const cfg = parsePostgresConnectionString(process.env.DATABASE_URL);
    return new Pool({
      ...cfg,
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

async function findTenantByKey(pool, tenantKey) {
  const key = String(tenantKey || "").trim();
  if (!key) return null;
  const { rows } = await pool.query(
    `SELECT id, tenant_key, display_name, handoff_email, handoff_whatsapp_url, status
     FROM tenants
     WHERE tenant_key = $1
     LIMIT 1`,
    [key]
  );
  return rows[0] || null;
}

async function findDefaultTenant(pool) {
  const { rows } = await pool.query(
    `SELECT id, tenant_key, display_name, handoff_email, handoff_whatsapp_url, status
     FROM tenants
     WHERE tenant_key = 'default'
     LIMIT 1`
  );
  return rows[0] || null;
}

async function resolveTenant(pool, tenantKey) {
  if (!pool) return null;
  const byKey = await findTenantByKey(pool, tenantKey);
  if (byKey && byKey.status === "active") return byKey;
  const fallback = await findDefaultTenant(pool);
  if (fallback && fallback.status === "active") return fallback;
  return null;
}

async function createConversation(pool, tenantId, visitor) {
  const { rows } = await pool.query(
    `INSERT INTO conversations (tenant_id, channel, visitor_external_id, visitor_name, visitor_email)
     VALUES ($1, 'web', $2, $3, $4)
     RETURNING id`,
    [tenantId, visitor?.externalId || null, visitor?.name || null, visitor?.email || null]
  );
  return rows[0]?.id || null;
}

async function getConversationForTenant(pool, tenantId, conversationId) {
  const id = Number(conversationId);
  if (!Number.isInteger(id) || id <= 0) return null;
  const { rows } = await pool.query(
    `SELECT id, tenant_id, channel, status, visitor_external_id, visitor_name, visitor_email, created_at, updated_at
     FROM conversations
     WHERE id = $1 AND tenant_id = $2
     LIMIT 1`,
    [id, tenantId]
  );
  return rows[0] || null;
}

async function touchConversation(pool, conversationId) {
  const id = Number(conversationId);
  if (!Number.isInteger(id) || id <= 0) return;
  await pool.query(`UPDATE conversations SET updated_at = NOW() WHERE id = $1`, [id]);
}

async function insertMessage(pool, params) {
  await pool.query(
    `INSERT INTO messages (conversation_id, tenant_id, role, content, intent_slug, confidence, raw_json)
     VALUES ($1, $2, $3, $4, $5, $6, $7::jsonb)`,
    [
      params.conversationId,
      params.tenantId,
      params.role,
      params.content,
      params.intentSlug || null,
      params.confidence ?? null,
      params.rawJson ? JSON.stringify(params.rawJson) : null,
    ]
  );
}

async function listKnowledgeItems(pool, tenantId, options = {}) {
  const includeInactive = Boolean(options.includeInactive);
  const params = [tenantId];
  let where = "WHERE tenant_id = $1";
  if (!includeInactive) {
    where += " AND active = TRUE";
  }
  const { rows } = await pool.query(
    `SELECT id, tenant_id, intent_slug, title, content, source_type, metadata_json, active, created_at, updated_at
     FROM knowledge_items
     ${where}
     ORDER BY updated_at DESC, id DESC`,
    params
  );
  return rows;
}

async function createKnowledgeItem(pool, tenantId, item) {
  const { rows } = await pool.query(
    `INSERT INTO knowledge_items (tenant_id, intent_slug, title, content, source_type, metadata_json, active)
     VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
     RETURNING id, tenant_id, intent_slug, title, content, source_type, metadata_json, active, created_at, updated_at`,
    [
      tenantId,
      item.intentSlug || null,
      item.title,
      item.content,
      item.sourceType || "faq",
      item.metadataJson ? JSON.stringify(item.metadataJson) : null,
      item.active !== false,
    ]
  );
  return rows[0];
}

async function updateKnowledgeItem(pool, tenantId, itemId, patch) {
  const { rows } = await pool.query(
    `UPDATE knowledge_items
     SET intent_slug = COALESCE($3, intent_slug),
         title = COALESCE($4, title),
         content = COALESCE($5, content),
         source_type = COALESCE($6, source_type),
         metadata_json = COALESCE($7::jsonb, metadata_json),
         active = COALESCE($8, active),
         updated_at = NOW()
     WHERE id = $1 AND tenant_id = $2
     RETURNING id, tenant_id, intent_slug, title, content, source_type, metadata_json, active, created_at, updated_at`,
    [
      itemId,
      tenantId,
      patch.intentSlug ?? null,
      patch.title ?? null,
      patch.content ?? null,
      patch.sourceType ?? null,
      patch.metadataJson !== undefined ? JSON.stringify(patch.metadataJson) : null,
      patch.active ?? null,
    ]
  );
  return rows[0] || null;
}

async function createLead(pool, tenantId, lead) {
  const { rows } = await pool.query(
    `INSERT INTO leads (tenant_id, conversation_id, name, email, phone, note, source, status)
     VALUES ($1, $2, $3, $4, $5, $6, $7, 'new')
     RETURNING id, tenant_id, conversation_id, name, email, phone, note, source, status, created_at`,
    [
      tenantId,
      lead.conversationId || null,
      lead.name || null,
      lead.email || null,
      lead.phone || null,
      lead.note || null,
      lead.source || "chat_widget",
    ]
  );
  return rows[0] || null;
}

async function updateTenantHandoff(pool, tenantId, values) {
  const { rows } = await pool.query(
    `UPDATE tenants
     SET handoff_email = $2,
         handoff_whatsapp_url = $3,
         updated_at = NOW()
     WHERE id = $1
     RETURNING id, tenant_key, display_name, handoff_email, handoff_whatsapp_url, status`,
    [tenantId, values.handoffEmail || null, values.handoffWhatsappUrl || null]
  );
  return rows[0] || null;
}

function parseDaysParam(value, fallback = 30) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.min(Math.floor(n), 365);
}

async function getDashboardOverview(pool, tenantId, days) {
  const { rows } = await pool.query(
    `WITH bounds AS (
       SELECT NOW() - ($2::int * INTERVAL '1 day') AS since
     ),
     convo AS (
       SELECT COUNT(*)::int AS conversations
       FROM conversations c, bounds b
       WHERE c.tenant_id = $1
         AND c.created_at >= b.since
     ),
     msgs AS (
       SELECT
         COUNT(*) FILTER (WHERE m.role = 'user')::int AS user_messages,
         COUNT(*) FILTER (WHERE m.role = 'assistant')::int AS assistant_messages
       FROM messages m, bounds b
       WHERE m.tenant_id = $1
         AND m.created_at >= b.since
     ),
     leads AS (
       SELECT COUNT(*)::int AS leads
       FROM leads l, bounds b
       WHERE l.tenant_id = $1
         AND l.created_at >= b.since
     ),
     unknowns AS (
       SELECT COUNT(*)::int AS unknown_user_followups
       FROM (
         SELECT
           m.*,
           LAG(m.role) OVER (PARTITION BY m.conversation_id ORDER BY m.created_at, m.id) AS prev_role,
           LAG(m.intent_slug) OVER (PARTITION BY m.conversation_id ORDER BY m.created_at, m.id) AS prev_intent,
           LAG(m.confidence) OVER (PARTITION BY m.conversation_id ORDER BY m.created_at, m.id) AS prev_confidence
         FROM messages m, bounds b
         WHERE m.tenant_id = $1
           AND m.created_at >= b.since
       ) x
       WHERE x.role = 'user'
         AND x.prev_role = 'assistant'
         AND (
           x.prev_intent IS NULL
           OR x.prev_intent = 'None'
           OR (x.prev_confidence IS NOT NULL AND x.prev_confidence < 0.35)
         )
     )
     SELECT
       (SELECT conversations FROM convo) AS conversations,
       (SELECT user_messages FROM msgs) AS user_messages,
       (SELECT assistant_messages FROM msgs) AS assistant_messages,
       (SELECT leads FROM leads) AS leads,
       (SELECT unknown_user_followups FROM unknowns) AS unknown_user_followups`,
    [tenantId, days]
  );
  return rows[0] || null;
}

async function getTopIntents(pool, tenantId, days, limit = 15) {
  const lim = Math.min(Math.max(Number(limit) || 15, 1), 50);
  const { rows } = await pool.query(
    `WITH bounds AS (
       SELECT NOW() - ($2::int * INTERVAL '1 day') AS since
     )
     SELECT
       m.intent_slug AS intent,
       COUNT(*)::int AS count,
       AVG(m.confidence)::float AS avg_confidence
     FROM messages m, bounds b
     WHERE m.tenant_id = $1
       AND m.role = 'assistant'
       AND m.created_at >= b.since
       AND m.intent_slug IS NOT NULL
       AND m.intent_slug <> 'None'
     GROUP BY m.intent_slug
     ORDER BY count DESC, avg_confidence DESC
     LIMIT $3`,
    [tenantId, days, lim]
  );
  return rows;
}

async function getUnknownSamples(pool, tenantId, days, limit = 25) {
  const lim = Math.min(Math.max(Number(limit) || 25, 1), 100);
  const { rows } = await pool.query(
    `WITH bounds AS (
       SELECT NOW() - ($2::int * INTERVAL '1 day') AS since
     ),
     ranked AS (
       SELECT
         m.id,
         m.conversation_id,
         m.content AS user_text,
         m.created_at AS user_at,
         prev.intent_slug AS prev_intent,
         prev.confidence AS prev_confidence,
         prev.content AS prev_answer
       FROM (
         SELECT
           m.*,
           LAG(m.id) OVER (PARTITION BY m.conversation_id ORDER BY m.created_at, m.id) AS prev_id
         FROM messages m, bounds b
         WHERE m.tenant_id = $1
           AND m.created_at >= b.since
       ) m
       JOIN messages prev ON prev.id = m.prev_id AND prev.tenant_id = $1
       WHERE m.role = 'user'
         AND prev.role = 'assistant'
         AND (
           prev.intent_slug IS NULL
           OR prev.intent_slug = 'None'
           OR (prev.confidence IS NOT NULL AND prev.confidence < 0.35)
         )
     )
     SELECT *
     FROM ranked
     ORDER BY user_at DESC
     LIMIT $3`,
    [tenantId, days, lim]
  );
  return rows;
}

async function listRecentConversations(pool, tenantId, days, limit = 30) {
  const lim = Math.min(Math.max(Number(limit) || 30, 1), 200);
  const { rows } = await pool.query(
    `WITH bounds AS (
       SELECT (NOW() - ($2::int * INTERVAL '1 day')) AS since
     ),
     base AS (
       SELECT c.*
       FROM conversations c, bounds b
       WHERE c.tenant_id = $1
         AND c.updated_at >= b.since
       ORDER BY c.updated_at DESC
       LIMIT $3
     )
     SELECT
       b.id,
       b.status,
       b.created_at,
       b.updated_at,
       (SELECT COUNT(*)::int
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'user'
          AND m.created_at >= bb.since) AS user_messages,
       (SELECT COUNT(*)::int
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'assistant'
          AND m.created_at >= bb.since) AS assistant_messages,
       (SELECT m.content
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'user'
          AND m.created_at >= bb.since
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) AS last_user_text,
       (SELECT m.created_at
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'user'
          AND m.created_at >= bb.since
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) AS last_user_at,
       (SELECT m.intent_slug
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'assistant'
          AND m.created_at >= bb.since
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) AS last_intent,
       (SELECT m.confidence
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'assistant'
          AND m.created_at >= bb.since
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) AS last_confidence,
       (SELECT m.created_at
        FROM messages m, bounds bb
        WHERE m.conversation_id = b.id
          AND m.tenant_id = $1
          AND m.role = 'assistant'
          AND m.created_at >= bb.since
        ORDER BY m.created_at DESC, m.id DESC
        LIMIT 1) AS last_assistant_at
     FROM base b`,
    [tenantId, days, lim]
  );
  return rows;
}

async function listRecentLeads(pool, tenantId, days, limit = 50) {
  const lim = Math.min(Math.max(Number(limit) || 50, 1), 200);
  const { rows } = await pool.query(
    `WITH bounds AS (
       SELECT NOW() - ($2::int * INTERVAL '1 day') AS since
     )
     SELECT
       l.id,
       l.conversation_id,
       l.name,
       l.email,
       l.phone,
       l.note,
       l.status,
       l.created_at
     FROM leads l, bounds b
     WHERE l.tenant_id = $1
       AND l.created_at >= b.since
     ORDER BY l.created_at DESC
     LIMIT $3`,
    [tenantId, days, lim]
  );
  return rows;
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
  resolveTenant,
  createConversation,
  getConversationForTenant,
  touchConversation,
  insertMessage,
  listKnowledgeItems,
  createKnowledgeItem,
  updateKnowledgeItem,
  createLead,
  updateTenantHandoff,
  parseDaysParam,
  getDashboardOverview,
  getTopIntents,
  getUnknownSamples,
  listRecentConversations,
  listRecentLeads,
  fetchLugarPorIntent,
  fetchTramitePorIntent,
  enrichStructuredFromDb,
};
