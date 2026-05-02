const path = require("path");
const express = require("express");
const cors = require("cors");
const { containerBootstrap } = require("@nlpjs/basic");
const { createPool, ping, enrichStructuredFromDb } = require("./database");

const CORPUS_PATH = path.join(__dirname, "corpus.json");
const PUBLIC_PATH = path.join(__dirname, "public");
const LOCALE = "es";
const PORT = Number(process.env.PORT) || 3000;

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
  if (pool) {
    console.log("PostgreSQL: pool creado (DATABASE_URL o PG*).");
  } else {
    console.log("PostgreSQL: sin configuración; /chat devuelve solo corpus (sin enriquecer desde BD).");
  }

  const app = express();
  app.use(cors());
  app.use(express.json({ limit: "512kb" }));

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
      const result = await nlp.process(LOCALE, trimmed);
      let structured = structuredFromResult(result);
      if (pool && structured) {
        structured = await enrichStructuredFromDb(pool, result.intent, structured);
      }

      res.json({
        ok: true,
        locale: result.locale || LOCALE,
        intent: result.intent,
        score: result.score,
        answer: result.answer || null,
        structured,
        entities: result.entities || [],
      });
    } catch (err) {
      console.error(err);
      res.status(500).json({ ok: false, error: err.message || "Error al procesar" });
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
