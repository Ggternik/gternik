const path = require("path");
const fs = require("fs");

function loadDatabaseUrlFromEnvFile(envPath) {
  if (!fs.existsSync(envPath)) return;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim().replace(/^\ufeff/, "");
    if (!trimmed || trimmed.startsWith("#")) continue;
    if (!trimmed.startsWith("DATABASE_URL=")) continue;
    let value = trimmed.slice("DATABASE_URL=".length).trim();
    if (
      (value.startsWith('"') && value.endsWith('"') && value.length >= 2) ||
      (value.startsWith("'") && value.endsWith("'") && value.length >= 2)
    ) {
      value = value.slice(1, -1);
    }
    process.env.DATABASE_URL = value;
    return;
  }
}

const ENV_PATH = path.join(__dirname, ".env");
require("dotenv").config({ path: ENV_PATH, override: true });
loadDatabaseUrlFromEnvFile(ENV_PATH);
const express = require("express");
const cors = require("cors");
const { containerBootstrap } = require("@nlpjs/basic");
const {
  createPool,
  ping,
  enrichStructuredFromDb,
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
} = require("./database");
const { createTransportFromEnv, sendLeadEmail } = require("./handoff");

const CORPUS_PATH = path.join(__dirname, "corpus.json");
const PUBLIC_PATH = path.join(__dirname, "public");
const LOCALE = "es";
const PORT = Number(process.env.PORT) || 3000;
const ADMIN_TOKEN = process.env.ADMIN_TOKEN || "";

function structuredFromResult(result) {
  const answers = result.answers || [];
  const exact = answers.find((a) => a.answer === result.answer);
  if (exact && exact.opts) return exact.opts;
  if (answers.length === 1 && answers[0].opts) return answers[0].opts;
  return null;
}

async function createNlp() {
  const container = containerBootstrap({
    isChild: true,
    loadEnv: false,
    use: ["Basic", "LangEs"],
  });
  const nlp = container.get("nlp");
  nlp.settings.autoSave = false;
  await nlp.addCorpus(CORPUS_PATH);
  await nlp.train();
  return nlp;
}

async function main() {
  const nlp = await createNlp();
  const pool = createPool();
  const mailTransport = createTransportFromEnv();
  if (pool) {
    console.log("PostgreSQL: pool creado (DATABASE_URL o PG*).");
  } else {
    console.log("PostgreSQL: sin configuración; /chat devuelve solo corpus (sin enriquecer desde BD).");
  }
  if (mailTransport) {
    console.log("Handoff email: SMTP configurado.");
  } else {
    console.log("Handoff email: SMTP no configurado (solo registro en BD).");
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "512kb" }));

  function extractTenantKey(req) {
    if (typeof req.body?.tenantKey === "string") return req.body.tenantKey;
    if (typeof req.query?.tenantKey === "string") return req.query.tenantKey;
    if (typeof req.headers["x-tenant-key"] === "string") return req.headers["x-tenant-key"];
    return "default";
  }

  function requireAdmin(req, res, next) {
    if (!ADMIN_TOKEN) {
      res.status(503).json({ ok: false, error: "ADMIN_TOKEN no configurado en el servidor" });
      return;
    }
    const token = req.headers["x-admin-token"];
    if (typeof token !== "string" || token !== ADMIN_TOKEN) {
      res.status(401).json({ ok: false, error: "No autorizado" });
      return;
    }
    next();
  }

  app.get("/health", async (_req, res) => {
    let database = null;
    if (pool) {
      try {
        database = { ok: await ping(pool) };
      } catch (e) {
        database = { ok: false, error: e.message };
      }
    }
    res.json({
      ok: true,
      locale: LOCALE,
      corpus: path.basename(CORPUS_PATH),
      database,
    });
  });

  app.post("/chat", async (req, res) => {
    const text =
      typeof req.body?.message === "string"
        ? req.body.message
        : typeof req.body?.text === "string"
          ? req.body.text
          : "";

    const trimmed = text.trim();
    if (!trimmed) {
      res.status(400).json({ ok: false, error: "message o text requerido (string no vacío)" });
      return;
    }

    try {
      const requestedTenantKey = extractTenantKey(req);
      const tenant = pool ? await resolveTenant(pool, requestedTenantKey) : null;
      const requestedConversationId = Number(req.body?.conversationId);
      let conversationId = null;
      if (tenant) {
        if (Number.isInteger(requestedConversationId) && requestedConversationId > 0) {
          const existing = await getConversationForTenant(pool, tenant.id, requestedConversationId);
          conversationId = existing ? requestedConversationId : null;
        }
        if (!conversationId) {
          conversationId = await createConversation(pool, tenant.id, {
            externalId: req.body?.visitorId,
            name: req.body?.visitorName,
            email: req.body?.visitorEmail,
          });
        } else {
          await touchConversation(pool, conversationId);
        }
      }

      if (tenant && conversationId) {
        await insertMessage(pool, {
          conversationId,
          tenantId: tenant.id,
          role: "user",
          content: trimmed,
          rawJson: { tenantKey: requestedTenantKey },
        });
      }

      const result = await nlp.process(LOCALE, trimmed);
      let structured = structuredFromResult(result);
      if (pool && structured) {
        structured = await enrichStructuredFromDb(pool, result.intent, structured);
      }

      if (tenant && conversationId) {
        await insertMessage(pool, {
          conversationId,
          tenantId: tenant.id,
          role: "assistant",
          content: result.answer || "",
          intentSlug: result.intent,
          confidence: result.score,
          rawJson: {
            structured,
            entities: result.entities || [],
          },
        });
      }

      res.json({
        ok: true,
        locale: result.locale || LOCALE,
        intent: result.intent,
        score: result.score,
        answer: result.answer || null,
        structured,
        entities: result.entities || [],
        tenant: tenant
          ? {
              key: tenant.tenant_key,
              name: tenant.display_name,
            }
          : null,
        conversationId,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al procesar" });
    }
  });

  app.post("/leads", async (req, res) => {
    if (!pool) {
      res.status(503).json({ ok: false, error: "PostgreSQL no configurado" });
      return;
    }
    try {
      const tenant = await resolveTenant(pool, extractTenantKey(req));
      if (!tenant) {
        res.status(404).json({ ok: false, error: "Tenant no encontrado o inactivo" });
        return;
      }
      const name = typeof req.body?.name === "string" ? req.body.name.trim() : "";
      const email = typeof req.body?.email === "string" ? req.body.email.trim() : "";
      const phone = typeof req.body?.phone === "string" ? req.body.phone.trim() : "";
      const note = typeof req.body?.note === "string" ? req.body.note.trim() : "";
      if (!name && !email && !phone) {
        res.status(400).json({ ok: false, error: "Ingresá al menos nombre, email o teléfono" });
        return;
      }
      const conversationIdRaw = Number(req.body?.conversationId);
      const conversationId = Number.isInteger(conversationIdRaw) && conversationIdRaw > 0 ? conversationIdRaw : null;
      const lead = await createLead(pool, tenant.id, {
        conversationId,
        name,
        email,
        phone,
        note,
        source: "chat_widget",
      });
      let handoff = { email: false };
      if (mailTransport && tenant.handoff_email) {
        try {
          const sent = await sendLeadEmail(mailTransport, {
            to: tenant.handoff_email,
            tenantKey: tenant.tenant_key,
            tenantName: tenant.display_name,
            lead,
          });
          handoff.email = sent;
        } catch (mailErr) {
          console.error("[handoff] email:", mailErr.message);
        }
      }
      res.status(201).json({
        ok: true,
        lead,
        handoff,
        tenant: { key: tenant.tenant_key, name: tenant.display_name },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al crear lead" });
    }
  });

  app.get("/admin/knowledge", requireAdmin, async (req, res) => {
    if (!pool) {
      res.status(503).json({ ok: false, error: "PostgreSQL no configurado" });
      return;
    }
    try {
      const tenant = await resolveTenant(pool, extractTenantKey(req));
      if (!tenant) {
        res.status(404).json({ ok: false, error: "Tenant no encontrado o inactivo" });
        return;
      }
      const includeInactive = String(req.query?.includeInactive || "").toLowerCase() === "true";
      const items = await listKnowledgeItems(pool, tenant.id, { includeInactive });
      res.json({
        ok: true,
        tenant: {
          key: tenant.tenant_key,
          name: tenant.display_name,
          handoffEmail: tenant.handoff_email || null,
          handoffWhatsappUrl: tenant.handoff_whatsapp_url || null,
        },
        count: items.length,
        items,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al listar knowledge items" });
    }
  });

  app.post("/admin/knowledge", requireAdmin, async (req, res) => {
    if (!pool) {
      res.status(503).json({ ok: false, error: "PostgreSQL no configurado" });
      return;
    }
    try {
      const tenant = await resolveTenant(pool, extractTenantKey(req));
      if (!tenant) {
        res.status(404).json({ ok: false, error: "Tenant no encontrado o inactivo" });
        return;
      }
      const title = typeof req.body?.title === "string" ? req.body.title.trim() : "";
      const content = typeof req.body?.content === "string" ? req.body.content.trim() : "";
      if (!title || !content) {
        res.status(400).json({ ok: false, error: "title y content son requeridos" });
        return;
      }
      const created = await createKnowledgeItem(pool, tenant.id, {
        intentSlug: typeof req.body?.intentSlug === "string" ? req.body.intentSlug.trim() : null,
        title,
        content,
        sourceType: typeof req.body?.sourceType === "string" ? req.body.sourceType.trim() : "faq",
        metadataJson: req.body?.metadataJson && typeof req.body.metadataJson === "object" ? req.body.metadataJson : null,
        active: req.body?.active !== false,
      });
      res.status(201).json({ ok: true, item: created });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al crear knowledge item" });
    }
  });

  app.put("/admin/knowledge/:id", requireAdmin, async (req, res) => {
    if (!pool) {
      res.status(503).json({ ok: false, error: "PostgreSQL no configurado" });
      return;
    }
    try {
      const itemId = Number(req.params.id);
      if (!Number.isInteger(itemId) || itemId <= 0) {
        res.status(400).json({ ok: false, error: "id inválido" });
        return;
      }
      const tenant = await resolveTenant(pool, extractTenantKey(req));
      if (!tenant) {
        res.status(404).json({ ok: false, error: "Tenant no encontrado o inactivo" });
        return;
      }
      const updated = await updateKnowledgeItem(pool, tenant.id, itemId, {
        intentSlug: typeof req.body?.intentSlug === "string" ? req.body.intentSlug.trim() : undefined,
        title: typeof req.body?.title === "string" ? req.body.title.trim() : undefined,
        content: typeof req.body?.content === "string" ? req.body.content.trim() : undefined,
        sourceType: typeof req.body?.sourceType === "string" ? req.body.sourceType.trim() : undefined,
        metadataJson: req.body?.metadataJson && typeof req.body.metadataJson === "object" ? req.body.metadataJson : undefined,
        active: typeof req.body?.active === "boolean" ? req.body.active : undefined,
      });
      if (!updated) {
        res.status(404).json({ ok: false, error: "Knowledge item no encontrado para ese tenant" });
        return;
      }
      res.json({ ok: true, item: updated });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al actualizar knowledge item" });
    }
  });

  app.put("/admin/tenant-handoff", requireAdmin, async (req, res) => {
    if (!pool) {
      res.status(503).json({ ok: false, error: "PostgreSQL no configurado" });
      return;
    }
    try {
      const tenant = await resolveTenant(pool, extractTenantKey(req));
      if (!tenant) {
        res.status(404).json({ ok: false, error: "Tenant no encontrado o inactivo" });
        return;
      }
      const handoffEmail = typeof req.body?.handoffEmail === "string" ? req.body.handoffEmail.trim() : "";
      const handoffWhatsappUrl =
        typeof req.body?.handoffWhatsappUrl === "string" ? req.body.handoffWhatsappUrl.trim() : "";
      const updatedTenant = await updateTenantHandoff(pool, tenant.id, {
        handoffEmail,
        handoffWhatsappUrl,
      });
      res.json({
        ok: true,
        tenant: {
          key: updatedTenant.tenant_key,
          name: updatedTenant.display_name,
          handoffEmail: updatedTenant.handoff_email,
          handoffWhatsappUrl: updatedTenant.handoff_whatsapp_url,
        },
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al actualizar handoff del tenant" });
    }
  });

  app.get("/admin/dashboard/overview", requireAdmin, async (req, res) => {
    if (!pool) {
      res.status(503).json({ ok: false, error: "PostgreSQL no configurado" });
      return;
    }
    try {
      const tenant = await resolveTenant(pool, extractTenantKey(req));
      if (!tenant) {
        res.status(404).json({ ok: false, error: "Tenant no encontrado o inactivo" });
        return;
      }
      const days = parseDaysParam(req.query?.days, 30);
      const overview = await getDashboardOverview(pool, tenant.id, days);
      const topIntents = await getTopIntents(pool, tenant.id, days, req.query?.intentLimit);
      const unknownSamples = await getUnknownSamples(pool, tenant.id, days, req.query?.unknownLimit);
      const conversations = await listRecentConversations(pool, tenant.id, days, req.query?.conversationLimit);
      const leads = await listRecentLeads(pool, tenant.id, days, req.query?.leadLimit);
      res.json({
        ok: true,
        tenant: { key: tenant.tenant_key, name: tenant.display_name },
        days,
        overview,
        topIntents,
        unknownSamples,
        conversations,
        leads,
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al cargar dashboard" });
    }
  });

  app.use(express.static(PUBLIC_PATH, { index: ["index.html"] }));

  app.use((_req, res) => {
    res.status(404).json({ ok: false, error: "Not found" });
  });

  app.listen(PORT, () => {
    console.log(`Gternik NLP listo — http://localhost:${PORT}`);
    console.log(`Interfaz web: http://localhost:${PORT}/`);
    console.log(`POST /chat  body: { "message": "..." }`);
  });

  const shutdown = async () => {
    if (pool) await pool.end().catch(() => {});
    process.exit(0);
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

main().catch((err) => {
  console.error("No se pudo iniciar:", err);
  process.exit(1);
});
