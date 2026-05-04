const nodemailer = require("nodemailer");

function createTransportFromEnv() {
  const host = process.env.SMTP_HOST;
  const port = Number(process.env.SMTP_PORT || 587);
  const user = process.env.SMTP_USER;
  const pass = process.env.SMTP_PASS;
  const secure = String(process.env.SMTP_SECURE || "").toLowerCase() === "true";

  if (!host || !user || !pass) {
    return null;
  }

  return nodemailer.createTransport({
    host,
    port,
    secure,
    auth: { user, pass },
  });
}

async function sendLeadEmail(transport, options) {
  if (!transport || !options?.to) return false;
  const from = process.env.SMTP_FROM || process.env.SMTP_USER;
  if (!from) return false;

  const subject = `[Gternik] Nuevo lead - ${options.tenantName || options.tenantKey || "tenant"}`;
  const text = [
    "Se registró un nuevo lead desde el widget.",
    "",
    `Tenant: ${options.tenantName || "-"} (${options.tenantKey || "-"})`,
    `Lead ID: ${options.lead?.id || "-"}`,
    `Conversación ID: ${options.lead?.conversation_id || "-"}`,
    "",
    `Nombre: ${options.lead?.name || "-"}`,
    `Email: ${options.lead?.email || "-"}`,
    `Teléfono: ${options.lead?.phone || "-"}`,
    `Nota: ${options.lead?.note || "-"}`,
    "",
    `Fecha: ${options.lead?.created_at || "-"}`,
  ].join("\n");

  await transport.sendMail({
    from,
    to: options.to,
    subject,
    text,
  });
  return true;
}

module.exports = {
  createTransportFromEnv,
  sendLeadEmail,
};
