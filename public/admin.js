(function () {
  const el = {
    tenantKey: document.getElementById("tenantKey"),
    adminToken: document.getElementById("adminToken"),
    btnRefresh: document.getElementById("btnRefresh"),
    handoffEmail: document.getElementById("handoffEmail"),
    handoffWhatsappUrl: document.getElementById("handoffWhatsappUrl"),
    btnSaveHandoff: document.getElementById("btnSaveHandoff"),
    itemId: document.getElementById("itemId"),
    intentSlug: document.getElementById("intentSlug"),
    title: document.getElementById("title"),
    content: document.getElementById("content"),
    sourceType: document.getElementById("sourceType"),
    active: document.getElementById("active"),
    btnSave: document.getElementById("btnSave"),
    btnClear: document.getElementById("btnClear"),
    status: document.getElementById("status"),
    items: document.getElementById("items"),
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

  function clearForm() {
    el.itemId.value = "";
    el.intentSlug.value = "";
    el.title.value = "";
    el.content.value = "";
    el.sourceType.value = "faq";
    el.active.value = "true";
  }

  function fillForm(item) {
    el.itemId.value = item.id;
    el.intentSlug.value = item.intent_slug || "";
    el.title.value = item.title || "";
    el.content.value = item.content || "";
    el.sourceType.value = item.source_type || "faq";
    el.active.value = item.active ? "true" : "false";
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function escapeHtml(s) {
    return String(s)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;");
  }

  async function api(path, options) {
    const token = getToken();
    if (!token) {
      throw new Error("Ingresá ADMIN_TOKEN para continuar.");
    }
    const response = await fetch(path, {
      ...options,
      headers: {
        "Content-Type": "application/json",
        "x-admin-token": token,
        ...(options?.headers || {}),
      },
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.ok === false) {
      throw new Error(data.error || response.statusText || "Error en request");
    }
    return data;
  }

  function renderItems(items) {
    if (!Array.isArray(items) || !items.length) {
      el.items.innerHTML = "<div class='meta'>No hay knowledge items cargados para este tenant.</div>";
      return;
    }
    el.items.innerHTML = items
      .map(
        (item) => `
      <article class="item">
        <h4>${escapeHtml(item.title || "")}</h4>
        <div class="meta">
          ID ${item.id} | intent: ${escapeHtml(item.intent_slug || "-")} | source: ${escapeHtml(item.source_type || "-")}
          <span class="status ${item.active ? "on" : "off"}">${item.active ? "Activo" : "Inactivo"}</span>
        </div>
        <p>${escapeHtml(item.content || "")}</p>
        <div class="row">
          <button type="button" data-action="edit" data-id="${item.id}">Editar</button>
          <button type="button" data-action="toggle" data-id="${item.id}" class="secondary">
            ${item.active ? "Desactivar" : "Activar"}
          </button>
        </div>
      </article>
    `
      )
      .join("");
  }

  async function refresh() {
    setStatus("Cargando items...", false);
    try {
      const tenantKey = getTenantKey();
      const data = await api(`/admin/knowledge?tenantKey=${encodeURIComponent(tenantKey)}&includeInactive=true`);
      renderItems(data.items || []);
      if (data.tenant) {
        el.handoffEmail.value = data.tenant.handoffEmail || "";
        el.handoffWhatsappUrl.value = data.tenant.handoffWhatsappUrl || "";
      }
      setStatus(`Tenant: ${data.tenant?.name || tenantKey} | Items: ${data.count || 0}`, false);
    } catch (err) {
      setStatus(err.message || "Error al cargar", true);
    }
  }

  async function saveHandoff() {
    try {
      const data = await api("/admin/tenant-handoff", {
        method: "PUT",
        body: JSON.stringify({
          tenantKey: getTenantKey(),
          handoffEmail: String(el.handoffEmail.value || "").trim(),
          handoffWhatsappUrl: String(el.handoffWhatsappUrl.value || "").trim(),
        }),
      });
      setStatus(`Handoff actualizado para tenant ${data.tenant?.name || getTenantKey()}`, false);
      await refresh();
    } catch (err) {
      setStatus(err.message || "No se pudo guardar handoff", true);
    }
  }

  async function save() {
    const tenantKey = getTenantKey();
    const title = String(el.title.value || "").trim();
    const content = String(el.content.value || "").trim();
    if (!title || !content) {
      setStatus("Título y contenido son obligatorios.", true);
      return;
    }
    const payload = {
      tenantKey,
      intentSlug: String(el.intentSlug.value || "").trim() || null,
      title,
      content,
      sourceType: String(el.sourceType.value || "faq"),
      active: el.active.value === "true",
    };
    const id = Number(el.itemId.value);
    try {
      if (id > 0) {
        await api(`/admin/knowledge/${id}`, { method: "PUT", body: JSON.stringify(payload) });
        setStatus(`Item ${id} actualizado`, false);
      } else {
        const data = await api("/admin/knowledge", { method: "POST", body: JSON.stringify(payload) });
        setStatus(`Item ${data.item?.id || ""} creado`, false);
      }
      clearForm();
      await refresh();
    } catch (err) {
      setStatus(err.message || "No se pudo guardar", true);
    }
  }

  async function toggleItem(id) {
    const card = el.items.querySelector(`[data-id="${id}"]`)?.closest(".item");
    const isActive = card?.querySelector(".status")?.textContent?.trim() === "Activo";
    try {
      await api(`/admin/knowledge/${id}`, {
        method: "PUT",
        body: JSON.stringify({
          tenantKey: getTenantKey(),
          active: !isActive,
        }),
      });
      setStatus(`Item ${id} ${isActive ? "desactivado" : "activado"}`, false);
      await refresh();
    } catch (err) {
      setStatus(err.message || "No se pudo actualizar estado", true);
    }
  }

  el.btnRefresh.addEventListener("click", refresh);
  el.btnSaveHandoff.addEventListener("click", saveHandoff);
  el.btnSave.addEventListener("click", save);
  el.btnClear.addEventListener("click", clearForm);

  el.items.addEventListener("click", function (e) {
    const btn = e.target.closest("button[data-action]");
    if (!btn) return;
    const action = btn.getAttribute("data-action");
    const id = Number(btn.getAttribute("data-id"));
    if (!id) return;

    if (action === "edit") {
      const title = btn.closest(".item").querySelector("h4")?.textContent || "";
      const content = btn.closest(".item").querySelector("p")?.textContent || "";
      const metaText = btn.closest(".item").querySelector(".meta")?.textContent || "";
      const intent = /intent:\s([^|]+)/.exec(metaText)?.[1]?.trim() || "";
      const sourceType = /source:\s([^A|]+)/.exec(metaText)?.[1]?.trim() || "faq";
      const active = metaText.includes("Inactivo") ? false : true;
      fillForm({
        id,
        title,
        content,
        intent_slug: intent === "-" ? "" : intent,
        source_type: sourceType === "-" ? "faq" : sourceType,
        active,
      });
      return;
    }
    if (action === "toggle") {
      toggleItem(id);
    }
  });

  refresh();
})();
