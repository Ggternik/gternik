function tryDecodeURIComponent(value) {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
}

/**
 * Parsea strings tipo:
 * - postgres://user:pass@host:5432/db
 * - postgresql://user:pass@host/db
 *
 * Nota: NO usa `new URL()` porque contraseñas con caracteres reservados (#, ?, etc.)
 * rompen parsers URL estándar.
 */
function parsePostgresConnectionString(conn) {
  const raw = String(conn || "").trim();
  if (!raw) throw new Error("DATABASE_URL vacía");

  const schemeIdx = raw.indexOf("://");
  if (schemeIdx < 0) {
    const preview = raw.length > 120 ? `${raw.slice(0, 120)}…` : raw;
    throw new Error(`DATABASE_URL inválida (falta ://). Valor recibido: ${preview}`);
  }

  const afterScheme = raw.slice(schemeIdx + "://".length);
  const at = afterScheme.lastIndexOf("@");

  let creds = "";
  let hostDb = afterScheme;
  if (at >= 0) {
    creds = afterScheme.slice(0, at);
    hostDb = afterScheme.slice(at + 1);
  }

  let user = "";
  let password = "";
  if (creds) {
    const csep = creds.indexOf(":");
    user = tryDecodeURIComponent(csep >= 0 ? creds.slice(0, csep) : creds);
    password = tryDecodeURIComponent(csep >= 0 ? creds.slice(csep + 1) : "");
  }

  const slash = hostDb.indexOf("/");
  const hostPort = slash >= 0 ? hostDb.slice(0, slash) : hostDb;
  let database = slash >= 0 ? hostDb.slice(slash + 1) : "postgres";

  let sslmode = null;
  const q = database.indexOf("?");
  if (q >= 0) {
    const qs = new URLSearchParams(database.slice(q + 1));
    sslmode = qs.get("sslmode");
    database = database.slice(0, q);
  }

  let host = hostPort;
  let port = 5432;

  if (hostPort.startsWith("[") && hostPort.includes("]")) {
    const end = hostPort.indexOf("]");
    host = hostPort.slice(1, end);
    const rest = hostPort.slice(end + 1);
    if (rest.startsWith(":")) {
      port = Number(rest.slice(1)) || 5432;
    }
  } else {
    const psep = hostPort.lastIndexOf(":");
    host = psep >= 0 ? hostPort.slice(0, psep) : hostPort;
    port = psep >= 0 ? Number(hostPort.slice(psep + 1)) : 5432;
  }

  if (!host) {
    const preview = raw.length > 120 ? `${raw.slice(0, 120)}…` : raw;
    throw new Error(`DATABASE_URL inválida (host vacío). Valor recibido: ${preview}`);
  }

  const ssl =
    sslmode === "require" || process.env.PGSSLMODE === "require"
      ? { rejectUnauthorized: false }
      : undefined;

  return { user, password, host, port, database, ssl };
}

module.exports = {
  parsePostgresConnectionString,
};
