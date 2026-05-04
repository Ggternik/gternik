(function () {
  const el = {
    tenantKey: document.getElementById("tenantKey"),
    adminToken: document.getElementById("adminToken"),
    days: document.getElementById("days"),
    btnRefresh: document.getElementById("btnRefresh"),
    status: document.getElementById("status"),
    kConversations: document.getElementById("k-conversations"),
    kUserMsgs: document.getElementById("k-user-msgs"),
    kBotMsgs: document.getElementById("k-bot-msgs"),
    kLeads: document.getElementById("k-leads"),
    kUnknowns: document.getElementById("k-unknowns"),
    tblIntents: document.getElementById("tbl-intents"),
    tblUnknowns: document.getElementById("tbl-unknowns"),
    tblConvos: document.getElementById("tbl-convos"),
    tblLeads: document.getElementById("tbl-leads"),
  };

  function setStatus(text, isError) {
    el.status.textContent = text || "";
    el.status.style.color = isError ? "#b91c1c" : "#374151";
  }

  function getTenantKey() {
    return String(el.tenantKey.value || "default").trim() || "default";
  }

  function getToken() {
    return String(el.adminToken.value || "").trim();
  }

  function getDays() {
    const n = Number(el.days.value);
    if (!Number.isFinite(n) || n <= 0) return 30;
    return Math.min(Math.floor(n), 365);
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function api(path) {
    const token = getToken();
    if (!token) {
      throw new Error("Ingresá ADMIN_TOKEN para continuar.");
    }
    const res = await fetch(path, {
      headers: { "x-admin-token": token },
    });
    const data = await res.json().catch(() => ({}));
    if (!res.ok || data.ok === false) {
      throw new Error(data.error || res.statusText || "Error en request");
    }
    return data;
  }

  function renderIntents(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      el.tblIntents.innerHTML = "<tr><td colspan=\"3\" class=\"muted\">Sin datos en la ventana seleccionada.</td></tr>";
      return;
    }
    el.tblIntents.innerHTML = rows
      .map(
        (r) =>
          "<tr>" +
          "<td><code>" + escapeHtml(r.intent || "") + "</code></td>" +
          "<td>" + escapeHtml(String(r.count ?? "")) + "</td>" +
          "<td>" + escapeHtml(r.avg_confidence != null ? Number(r.avg_confidence).toFixed(3) : "-") + "</td>" +
          "</tr>"
      )
      .join("");
  }

  function renderUnknowns(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      el.tblUnknowns.innerHTML = "<tr><td colspan=\"4\" class=\"muted\">Sin muestras en la ventana seleccionada.</td></tr>";
      return;
    }
    el.tblUnknowns.innerHTML = rows
      .map((r) => {
        const ctx =
          "Intent previo: " +
          escapeHtml(r.prev_intent || "-") +
          " | conf: " +
          escapeHtml(r.prev_confidence != null ? Number(r.prev_confidence).toFixed(3) : "-") +
          "<br><span class=\"muted\">Respuesta previa:</span> " +
          escapeHtml(String(r.prev_answer || "").slice(0, 220)) +
          (String(r.prev_answer || "").length > 220 ? "…" : "");
        return (
          "<tr>" +
          "<td>" + escapeHtml(String(r.user_at || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.conversation_id || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.user_text || "")) + "</td>" +
          "<td>" + ctx + "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function renderConvos(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      el.tblConvos.innerHTML = "<tr><td colspan=\"5\" class=\"muted\">Sin conversaciones en la ventana seleccionada.</td></tr>";
      return;
    }
    el.tblConvos.innerHTML = rows
      .map((r) => {
        const msgs = (r.user_messages || 0) + " / " + (r.assistant_messages || 0);
        const intent =
          (r.last_intent ? "<code>" + escapeHtml(r.last_intent) + "</code>" : "<span class=\"muted\">-</span>") +
          (r.last_confidence != null
            ? "<div class=\"muted\">conf " + escapeHtml(Number(r.last_confidence).toFixed(3)) + "</div>"
            : "");
        return (
          "<tr>" +
          "<td>" + escapeHtml(String(r.id || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.updated_at || "")) + "</td>" +
          "<td>" + escapeHtml(msgs) + "</td>" +
          "<td>" + intent + "</td>" +
          "<td>" + escapeHtml(String(r.last_user_text || "")) + "</td>" +
          "</tr>"
        );
      })
      .join("");
  }

  function renderLeads(rows) {
    if (!Array.isArray(rows) || !rows.length) {
      el.tblLeads.innerHTML = "<tr><td colspan=\"8\" class=\"muted\">Sin leads en la ventana seleccionada.</td></tr>";
      return;
    }
    el.tblLeads.innerHTML = rows
      .map(
        (r) =>
          "<tr>" +
          "<td>" + escapeHtml(String(r.created_at || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.id || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.conversation_id || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.name || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.email || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.phone || "")) + "</td>" +
          "<td>" + escapeHtml(String(r.note || "")) + "</td>" +
          "</tr>"
      )
      .join("");
  }

  async function refresh() {
    setStatus("Cargando métricas...", false);
    try {
      const tenantKey = getTenantKey();
      const days = getDays();
      const qs = new URLSearchParams({
        tenantKey,
        days: String(days),
        intentLimit: "15",
        unknownLimit: "25",
        conversationLimit: "30",
        leadLimit: "50",
      });
      const data = await api(`/admin/dashboard/overview?${qs.toString()}`);

      const o = data.overview || {};
      el.kConversations.textContent = String(o.conversations ?? "0");
      el.kUserMsgs.textContent = String(o.user_messages ?? "0");
      el.kBotMsgs.textContent = String(o.assistant_messages ?? "0");
      el.kLeads.textContent = String(o.leads ?? "0");
      el.kUnknowns.textContent = String(o.unknown_user_followups ?? "0");

      renderIntents(data.topIntents || []);
      renderUnknowns(data.unknownSamples || []);
      renderConvos(data.conversations || []);
      renderLeads(data.leads || []);

      setStatus(`Tenant: ${data.tenant?.name || tenantKey} | Ventana: últimos ${data.days} días`, false);
    } catch (err) {
      setStatus(err.message || "Error al cargar dashboard", true);
    }
  }

  el.btnRefresh.addEventListener("click", refresh);
  refresh();
})();
