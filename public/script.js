(function () {
  const API_CHAT = "/chat";
  const API_LEADS = "/leads";

  const widget = document.getElementById("chat-widget");
  const panel = document.getElementById("chat-panel");
  const messagesEl = document.getElementById("chat-messages");
  const form = document.getElementById("chat-form");
  const input = document.getElementById("chat-input");
  const sendBtn = document.getElementById("chat-send");
  const toggleBtn = document.getElementById("chat-toggle");
  const tenantKeyInput = document.getElementById("chat-tenant-key");
  const leadName = document.getElementById("lead-name");
  const leadEmail = document.getElementById("lead-email");
  const leadPhone = document.getElementById("lead-phone");
  const leadNote = document.getElementById("lead-note");
  const leadSend = document.getElementById("lead-send");
  let conversationId = null;

  function resolveTenantKey() {
    const qs = new URLSearchParams(window.location.search);
    const queryTenant = qs.get("tenantKey") || qs.get("tk");
    const configTenant = window.GTERNIK_CONFIG && window.GTERNIK_CONFIG.tenantKey;
    const hiddenTenant = tenantKeyInput && tenantKeyInput.value;
    const key = queryTenant || configTenant || hiddenTenant || "default";
    if (tenantKeyInput) tenantKeyInput.value = key;
    return key;
  }

  const tenantKey = resolveTenantKey();

  function appendMessage(className, htmlInner, metaText) {
    const wrap = document.createElement("div");
    wrap.className = "msg " + className;
    wrap.innerHTML = htmlInner;
    if (metaText) {
      const meta = document.createElement("div");
      meta.className = "msg-meta";
      meta.textContent = metaText;
      wrap.appendChild(meta);
    }
    messagesEl.appendChild(wrap);
    messagesEl.scrollTop = messagesEl.scrollHeight;
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  function formatBotPayload(structured) {
    if (!structured || !structured.payload) return "";
    const p = structured.payload;
    const bits = [];
    if (p.address) bits.push("<strong>Dirección:</strong> " + escapeHtml(p.address));
    if (p.phone) bits.push("<strong>Teléfono:</strong> " + escapeHtml(p.phone));
    if (p.hours) bits.push("<strong>Horarios:</strong> " + escapeHtml(p.hours));
    if (Array.isArray(p.steps) && p.steps.length) {
      bits.push("<strong>Pasos:</strong><br>" + p.steps.map((s) => "• " + escapeHtml(String(s))).join("<br>"));
    }
    if (Array.isArray(p.documents) && p.documents.length) {
      bits.push(
        "<strong>Documentos:</strong><br>" +
          p.documents.map((d) => "• " + escapeHtml(String(d))).join("<br>")
      );
    }
    return bits.length ? "<div class=\"msg-meta\" style=\"margin-top:0.5rem\">" + bits.join("<br><br>") + "</div>" : "";
  }

  async function sendMessage(text) {
    const trimmed = text.trim();
    if (!trimmed) return;

    appendMessage("msg-user", "<p>" + escapeHtml(trimmed) + "</p>", null);
    input.value = "";
    sendBtn.disabled = true;

    try {
      const res = await fetch(API_CHAT, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          message: trimmed,
          tenantKey,
          conversationId,
        }),
      });

      const data = await res.json().catch(() => ({}));

      if (!res.ok) {
        const errMsg = data.error || res.statusText || "Error al contactar el servidor";
        appendMessage("msg-error", "<p>" + escapeHtml(errMsg) + "</p>", null);
        return;
      }

      const answer = data.answer != null ? String(data.answer) : "Sin respuesta textual.";
      if (data.conversationId) {
        conversationId = data.conversationId;
      }
      const intent = data.intent ? "Intención: " + data.intent : "";
      const extra = formatBotPayload(data.structured);
      appendMessage("msg-bot", "<p>" + escapeHtml(answer) + "</p>" + extra, intent || null);
    } catch (e) {
      appendMessage(
        "msg-error",
        "<p>No se pudo conectar con el servidor. ¿Está corriendo <code>npm start</code> en el puerto 3000?</p>",
        null
      );
    } finally {
      sendBtn.disabled = false;
      input.focus();
    }
  }

  form.addEventListener("submit", function (e) {
    e.preventDefault();
    sendMessage(input.value);
  });

  async function sendLead() {
    const payload = {
      tenantKey,
      conversationId,
      name: String(leadName.value || "").trim(),
      email: String(leadEmail.value || "").trim(),
      phone: String(leadPhone.value || "").trim(),
      note: String(leadNote.value || "").trim(),
    };
    if (!payload.name && !payload.email && !payload.phone) {
      appendMessage("msg-error", "<p>Dejá al menos nombre, email o teléfono para contactarte.</p>", null);
      return;
    }
    leadSend.disabled = true;
    try {
      const res = await fetch(API_LEADS, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await res.json().catch(() => ({}));
      if (!res.ok || data.ok === false) {
        appendMessage("msg-error", "<p>" + escapeHtml(data.error || "No se pudo guardar tu contacto.") + "</p>", null);
        return;
      }
      appendMessage(
        "msg-bot",
        "<p>Gracias. Registré tus datos y te van a contactar pronto.</p>",
        data.lead?.id ? "Lead ID: " + data.lead.id : null
      );
      leadName.value = "";
      leadEmail.value = "";
      leadPhone.value = "";
      leadNote.value = "";
    } catch (_e) {
      appendMessage("msg-error", "<p>No se pudo enviar tus datos de contacto.</p>", null);
    } finally {
      leadSend.disabled = false;
    }
  }

  if (leadSend) {
    leadSend.addEventListener("click", sendLead);
  }

  toggleBtn.addEventListener("click", function () {
    const collapsed = widget.classList.toggle("collapsed");
    toggleBtn.setAttribute("aria-expanded", String(!collapsed));
    toggleBtn.querySelector(".chat-toggle-icon").textContent = collapsed ? "+" : "−";
    toggleBtn.setAttribute("title", collapsed ? "Abrir chat" : "Minimizar chat");
  });
})();
