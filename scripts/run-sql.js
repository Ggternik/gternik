const fs = require("fs");
const path = require("path");
const { Client } = require("pg");
const { parsePostgresConnectionString } = require("../dbUrl");

function readEnvFile(envPath) {
  const result = {};
  if (!fs.existsSync(envPath)) return result;
  const raw = fs.readFileSync(envPath, "utf8");
  for (const line of raw.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith("#")) continue;
    const idx = trimmed.indexOf("=");
    if (idx < 0) continue;
    const key = trimmed.slice(0, idx).trim();
    const value = trimmed.slice(idx + 1).trim();
    result[key] = value;
  }
  return result;
}

async function ensureDatabase(cfg) {
  const adminClient = new Client({ ...cfg, database: "postgres" });
  await adminClient.connect();
  const exists = await adminClient.query("SELECT 1 FROM pg_database WHERE datname = 'gternik'");
  if (exists.rowCount === 0) {
    await adminClient.query('CREATE DATABASE "gternik"');
    console.log("Base creada: gternik");
  } else {
    console.log("Base ya existía: gternik");
  }
  await adminClient.end();
}

async function applySqlFiles(cfg) {
  const client = new Client(cfg);
  await client.connect();
  const schema = fs.readFileSync(path.join(process.cwd(), "sql", "schema.sql"), "utf8");
  await client.query(schema);
  const seed = fs.readFileSync(path.join(process.cwd(), "sql", "seed.sql"), "utf8");
  await client.query(seed);
  await client.end();
  console.log("OK: schema.sql y seed.sql ejecutados.");
}

async function main() {
  const envFile = readEnvFile(path.join(process.cwd(), ".env"));
  const conn = process.env.DATABASE_URL || envFile.DATABASE_URL;
  if (!conn) {
    throw new Error("DATABASE_URL no encontrado en entorno ni en .env");
  }
  const cfg = parsePostgresConnectionString(conn);
  await ensureDatabase(cfg);
  await applySqlFiles({ ...cfg, database: "gternik" });
}

main().catch((err) => {
  console.error("ERROR:", err.message);
  process.exit(1);
});
