/* ============================================================
   VENTACIEN – Panel de administración
   ============================================================ */
(function () {
  "use strict";

  const { money, qty, esc, toast } = window.UI;

  const st = {
    session: null,
    products: [],
    combos: [],
    comboItems: [],
    settings: null,
    draft: { comboId: null, items: [] } // editor de combos
  };

  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));

  /* ---------------- INIT ---------------- */
  document.addEventListener("DOMContentLoaded", init);

  async function init() {
    if (!window.SB_CONFIGURED) {
      document.getElementById("login-screen").innerHTML =
        '<div class="login-card"><h2 style="color:#d92d20">Configuración pendiente</h2>' +
        "<p class='hint'>Edita <code>js/config.js</code> con la URL y la anon key de Supabase.</p></div>";
      return;
    }

    bindLogin();
    bindNav();
    bindProductEvents();
    bindComboEvents();
    bindConfig();
    bindModal();

    const { data } = await window.sb.auth.getSession();
    if (data && data.session) {
      st.session = data.session;
      await showApp();
    } else {
      showLogin();
    }

    window.sb.auth.onAuthStateChange((_event, session) => {
      st.session = session;
      if (session) showApp();
      else showLogin();
    });
  }

  /* ---------------- LOGIN ---------------- */
  function bindLogin() {
    $("#login-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const btn = $("#login-btn");
      const errEl = $("#login-error");
      const email = $("#login-email").value.trim();
      const password = $("#login-password").value;

      btn.disabled = true;
      btn.textContent = "Entrando…";
      errEl.hidden = true;

      const { error } = await window.sb.auth.signInWithPassword({ email, password });

      btn.disabled = false;
      btn.textContent = "Entrar";

      if (error) {
        errEl.textContent =
          error.message === "Invalid login credentials"
            ? "Correo o contraseña incorrectos."
            : error.message;
        errEl.hidden = false;
        return;
      }
      $("#login-password").value = "";
    });

    $("#btn-logout").addEventListener("click", async () => {
      await window.sb.auth.signOut();
    });
  }

  function showLogin() {
    $("#login-screen").hidden = false;
    $("#admin-app").hidden = true;
  }

  async function showApp() {
    $("#login-screen").hidden = true;
    $("#admin-app").hidden = false;
    await loadAll();
    renderStats();
    renderProducts();
    renderCombosAdmin();
    renderConfig();
  }

  /* ---------------- NAV ---------------- */
  function bindNav() {
    $$(".nav-item[data-section]").forEach((btn) => {
      btn.addEventListener("click", () => goTo(btn.dataset.section));
    });
    $$("[data-goto]").forEach((btn) => {
      btn.addEventListener("click", () => goTo(btn.dataset.goto));
    });
  }

  function goTo(section) {
    $$(".nav-item[data-section]").forEach((b) =>
      b.classList.toggle("is-active", b.dataset.section === section)
    );
    $$(".admin-section").forEach((s) => (s.hidden = true));
    const target = document.getElementById("sec-" + section);
    if (target) target.hidden = false;
  }

  /* ---------------- CARGA DE DATOS ---------------- */
  async function loadAll() {
    try {
      const [p, c, ci, s] = await Promise.all([
        window.sb.from("products").select("*").order("name"),
        window.sb.from("combos").select("*").order("sort_order"),
        window.sb.from("combo_items").select("*"),
        window.sb.from("pricing_settings").select("*").eq("id", 1).single()
      ]);

      if (p.error) throw p.error;
      if (c.error) throw c.error;
      if (ci.error) throw ci.error;
      if (s.error) throw s.error;

      st.products = p.data || [];
      st.combos = c.data || [];
      st.comboItems = ci.data || [];
      st.settings = s.data;
    } catch (err) {
      console.error(err);
      toast("Error cargando datos: " + err.message, "err");
    }
  }

  /* ---------------- ESTADÍSTICAS ---------------- */
  function renderStats() {
    const activeProducts = st.products.filter((p) => p.active).length;
    const withCost = st.products.filter((p) => Number(p.cost) > 0).length;
    const availableCombos = st.combos.filter((c) => c.available).length;

    $("#stats-grid").innerHTML = `
      <div class="stat"><div class="lbl">Productos registrados</div><div class="val">${st.products.length}</div></div>
      <div class="stat"><div class="lbl">Productos activos</div><div class="val">${activeProducts}</div></div>
      <div class="stat"><div class="lbl">Con costo cargado</div><div class="val">${withCost}</div></div>
      <div class="stat"><div class="lbl">Combos oficiales</div><div class="val">${st.combos.length}</div></div>
      <div class="stat accent"><div class="lbl">Combos disponibles</div><div class="val">${availableCombos}</div></div>`;
  }

  /* ---------------- PRODUCTOS ---------------- */
  function bindProductEvents() {
    $("#btn-new-product").addEventListener("click", () => openProductModal(null));
  }

  function renderProducts() {
    const tbody = $("#products-body");
    if (!st.products.length) {
      tbody.innerHTML = '<tr><td colspan="6" class="draft-empty">No hay productos.</td></tr>';
      return;
    }

    tbody.innerHTML = st.products
      .map((p) => {
        const cost = Number(p.cost) || 0;
        const costCell =
          cost > 0
            ? money(cost)
            : '<span class="cost-zero">Sin costo</span>';
        return `
          <tr>
            <td><strong>${esc(p.name)}</strong></td>
            <td>${esc(p.category || "—")}</td>
            <td>${esc(p.presentation || "—")}</td>
            <td class="num">${costCell}</td>
            <td>
              <span class="pill ${p.active ? "on" : "off"}">${p.active ? "Activo" : "Inactivo"}</span>
              ${cost > 0 ? "" : '<span class="pill warn">Pendiente costo</span>'}
            </td>
            <td class="num">
              <div class="row-actions">
                <button class="btn btn-ghost btn-sm" data-edit-product="${esc(p.id)}">Editar</button>
                <button class="btn btn-ghost btn-sm" data-toggle-product="${esc(p.id)}">${p.active ? "Desactivar" : "Activar"}</button>
                <button class="btn btn-danger btn-sm" data-del-product="${esc(p.id)}">Eliminar</button>
              </div>
            </td>
          </tr>`;
      })
      .join("");

    $$("[data-edit-product]").forEach((b) =>
      b.addEventListener("click", () => openProductModal(b.dataset.editProduct))
    );
    $$("[data-toggle-product]").forEach((b) =>
      b.addEventListener("click", () => toggleProduct(b.dataset.toggleProduct))
    );
    $$("[data-del-product]").forEach((b) =>
      b.addEventListener("click", () => deleteProduct(b.dataset.delProduct))
    );
  }

  function openProductModal(id) {
    const p = id ? st.products.find((x) => x.id === id) : null;
    $("#modal-title").textContent = p ? "Editar producto" : "Nuevo producto";

    $("#modal-body").innerHTML = `
      <form id="product-form">
        <label class="field"><span>Nombre del producto *</span>
          <input name="name" required value="${esc(p ? p.name : "")}">
        </label>
        <div class="grid-2">
          <label class="field"><span>Categoría</span>
            <input name="category" value="${esc(p ? p.category || "" : "")}" placeholder="Ej. Carnes">
          </label>
          <label class="field"><span>Presentación *</span>
            <input name="presentation" required value="${esc(p ? p.presentation : "UNIDAD")}" placeholder="LB, PAQUETE, UNIDAD…">
          </label>
        </div>
        <label class="field">
          <span>Costo de compra (USD) — privado</span>
          <input name="cost" type="number" step="0.0001" min="0" value="${p ? Number(p.cost) : 0}">
          <small>Si lo dejas en 0, los gestores verán "CONSULTAR ADMINISTRACIÓN".</small>
        </label>
        <label class="field"><span>Imagen (URL)</span>
          <input name="image_url" value="${esc(p ? p.image_url || "" : "")}" placeholder="https://…">
        </label>
        <label class="field"><span>O subir una imagen</span>
          <input type="file" accept="image/*" id="product-file">
          <small>Se guarda en Supabase Storage (bucket "imagenes").</small>
        </label>
        <label class="field" style="flex-direction:row;align-items:center;gap:8px">
          <input type="checkbox" name="active" style="width:auto" ${!p || p.active ? "checked" : ""}>
          <span style="margin:0">Producto activo (visible para los gestores)</span>
        </label>
        <div class="actions-row">
          <button type="submit" class="btn btn-primary">Guardar producto</button>
          <button type="button" class="btn btn-ghost" data-close-modal>Cancelar</button>
        </div>
      </form>`;

    openModal();

    $("#product-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const fd = new FormData(e.target);
      const payload = {
        name: String(fd.get("name")).trim(),
        category: String(fd.get("category") || "").trim() || null,
        presentation: String(fd.get("presentation") || "").trim() || "UNIDAD",
        cost: Number(fd.get("cost")) || 0,
        image_url: String(fd.get("image_url") || "").trim() || null,
        active: fd.get("active") === "on"
      };

      const fileInput = $("#product-file");
      if (fileInput && fileInput.files && fileInput.files[0]) {
        const url = await uploadImage(fileInput.files[0]);
        if (url) payload.image_url = url;
      }

      const res = p
        ? await window.sb.from("products").update(payload).eq("id", p.id)
        : await window.sb.from("products").insert(payload);

      if (res.error) {
        toast("Error: " + res.error.message, "err");
        return;
      }
      closeModal();
      toast("Producto guardado", "ok");
      await loadAll();
      renderStats();
      renderProducts();
    });
  }

  async function toggleProduct(id) {
    const p = st.products.find((x) => x.id === id);
    if (!p) return;
    const { error } = await window.sb
      .from("products")
      .update({ active: !p.active })
      .eq("id", id);
    if (error) return toast("Error: " + error.message, "err");
    await loadAll();
    renderStats();
    renderProducts();
    toast("Estado actualizado", "ok");
  }

  async function deleteProduct(id) {
    const used = st.comboItems.some((ci) => ci.product_id === id);
    if (used) {
      toast("No se puede eliminar: el producto está dentro de un combo oficial.", "err");
      return;
    }
    if (!confirm("¿Eliminar este producto definitivamente?")) return;
    const { error } = await window.sb.from("products").delete().eq("id", id);
    if (error) return toast("Error: " + error.message, "err");
    await loadAll();
    renderStats();
    renderProducts();
    toast("Producto eliminado", "ok");
  }

  /* ---------------- COMBOS ---------------- */
  function bindComboEvents() {
    $("#btn-new-combo").addEventListener("click", () => openComboModal(null));
  }

  function renderCombosAdmin() {
    const grid = $("#combos-admin-grid");
    if (!st.combos.length) {
      grid.innerHTML = '<div class="card"><p class="hint">No hay combos creados.</p></div>';
      return;
    }

    const byCombo = {};
    st.comboItems.forEach((ci) => {
      (byCombo[ci.combo_id] = byCombo[ci.combo_id] || []).push(ci);
    });

    grid.innerHTML = st.combos
      .map((c) => {
        const items = byCombo[c.id] || [];
        const summary = items
          .map((ci) => {
            const p = st.products.find((x) => x.id === ci.product_id);
            return p ? `${qty(ci.quantity)} × ${p.name}` : "";
          })
          .filter(Boolean)
          .join(" · ");

        return `
          <div class="combo-admin-card ${c.available ? "" : "off"}">
            <div class="cac-head">
              <h4>${esc(c.name)}</h4>
              <span class="pill ${c.available ? "on" : "off"}">${c.available ? "Disponible" : "Agotado"}</span>
            </div>
            <div class="cac-price">${money(c.price)}</div>
            <div class="cac-items">${esc(summary) || "Sin productos"}</div>
            <div class="row-actions">
              <button class="btn btn-ghost btn-sm" data-edit-combo="${esc(c.id)}">Editar</button>
              <button class="btn btn-ghost btn-sm" data-toggle-combo="${esc(c.id)}">${c.available ? "Marcar agotado" : "Marcar disponible"}</button>
              <button class="btn btn-danger btn-sm" data-del-combo="${esc(c.id)}">Eliminar</button>
            </div>
          </div>`;
      })
      .join("");

    $$("[data-edit-combo]").forEach((b) =>
      b.addEventListener("click", () => openComboModal(b.dataset.editCombo))
    );
    $$("[data-toggle-combo]").forEach((b) =>
      b.addEventListener("click", () => toggleCombo(b.dataset.toggleCombo))
    );
    $$("[data-del-combo]").forEach((b) =>
      b.addEventListener("click", () => deleteCombo(b.dataset.delCombo))
    );
  }

  function openComboModal(id) {
    const combo = id ? st.combos.find((c) => c.id === id) : null;
    st.draft.comboId = combo ? combo.id : null;
    st.draft.items = combo
      ? st.comboItems
          .filter((ci) => ci.combo_id === combo.id)
          .map((ci) => ({ product_id: ci.product_id, quantity: Number(ci.quantity) }))
      : [];

    $("#modal-title").textContent = combo ? "Editar combo" : "Nuevo combo";
    renderComboEditor(combo);
    openModal();
  }

  function renderComboEditor(combo) {
    const productOptions = st.products
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name))
      .map((p) => `<option value="${esc(p.id)}">${esc(p.name)} (${esc(p.presentation || "")})</option>`)
      .join("");

    $("#modal-body").innerHTML = `
      <form id="combo-form">
        <div class="grid-2">
          <label class="field"><span>Número de combo *</span>
            <input name="number" type="number" min="1" step="1" required value="${combo ? combo.number : nextComboNumber()}">
          </label>
          <label class="field"><span>Nombre visible *</span>
            <input name="name" required value="${esc(combo ? combo.name : "COMBO " + nextComboNumber())}">
          </label>
        </div>
        <label class="field"><span>Precio final de venta (USD) *</span>
          <input name="price" type="number" min="0" step="0.01" required value="${combo ? Number(combo.price) : 0}">
          <small>Precio manual. No cambia cuando cambian los costos.</small>
        </label>
        <label class="field"><span>Imagen (URL)</span>
          <input name="image_url" value="${esc(combo ? combo.image_url || "" : "")}" placeholder="https://…">
        </label>
        <label class="field" style="flex-direction:row;align-items:center;gap:8px">
          <input type="checkbox" name="available" style="width:auto" ${!combo || combo.available ? "checked" : ""}>
          <span style="margin:0">Disponible para los gestores</span>
        </label>

        <hr style="border:0;border-top:1px solid #dfe5ee;margin:18px 0">

        <h4 style="font-size:14px;color:#0b2e59;margin-bottom:10px">Contenido del combo</h4>

        <div class="picker">
          <label class="field grow">
            <span>Producto</span>
            <select id="combo-product-select">${productOptions}</select>
          </label>
          <label class="field qty">
            <span>Cantidad</span>
            <input id="combo-item-qty" type="number" min="0.1" step="0.1" value="1">
          </label>
          <button type="button" class="btn btn-ghost" id="combo-add-item">Añadir</button>
        </div>

        <ul class="draft-list" id="draft-list"></ul>

        <div class="actions-row">
          <button type="submit" class="btn btn-primary">Guardar combo</button>
          <button type="button" class="btn btn-ghost" data-close-modal>Cancelar</button>
        </div>
      </form>`;

    renderDraftList();

    $("#combo-add-item").addEventListener("click", () => {
      const pid = $("#combo-product-select").value;
      const q = parseFloat($("#combo-item-qty").value);
      if (!pid || isNaN(q) || q <= 0) return;
      const existing = st.draft.items.find((i) => i.product_id === pid);
      if (existing) existing.quantity = Math.round((existing.quantity + q) * 100) / 100;
      else st.draft.items.push({ product_id: pid, quantity: q });
      renderDraftList();
    });

    $("#combo-form").addEventListener("submit", saveCombo);
  }

  function renderDraftList() {
    const ul = $("#draft-list");
    if (!ul) return;
    if (!st.draft.items.length) {
      ul.innerHTML = '<li class="draft-empty">Sin productos añadidos.</li>';
      return;
    }
    ul.innerHTML = st.draft.items
      .map((i) => {
        const p = st.products.find((x) => x.id === i.product_id);
        return `<li>
          <span><span class="q">${qty(i.quantity)}</span> ${esc(p ? p.name : "Producto")}</span>
          <button type="button" class="btn-del" data-remove-draft="${esc(i.product_id)}">✕</button>
        </li>`;
      })
      .join("");

    $$("[data-remove-draft]").forEach((b) =>
      b.addEventListener("click", () => {
        st.draft.items = st.draft.items.filter((i) => i.product_id !== b.dataset.removeDraft);
        renderDraftList();
      })
    );
  }

  async function saveCombo(e) {
    e.preventDefault();
    const fd = new FormData(e.target);
    const payload = {
      number: parseInt(fd.get("number"), 10),
      name: String(fd.get("name")).trim(),
      price: Number(fd.get("price")) || 0,
      image_url: String(fd.get("image_url") || "").trim() || null,
      available: fd.get("available") === "on",
      sort_order: parseInt(fd.get("number"), 10) || 0
    };

    if (!payload.name) return toast("El nombre es obligatorio", "err");

    let comboId = st.draft.comboId;
    let error = null;

    if (comboId) {
      const res = await window.sb.from("combos").update(payload).eq("id", comboId);
      error = res.error;
    } else {
      const res = await window.sb.from("combos").insert(payload).select("id").single();
      error = res.error;
      if (!error && res.data) comboId = res.data.id;
    }

    if (error) return toast("Error: " + error.message, "err");

    // Reemplazar los items
    const del = await window.sb.from("combo_items").delete().eq("combo_id", comboId);
    if (del.error) return toast("Error: " + del.error.message, "err");

    if (st.draft.items.length) {
      const rows = st.draft.items.map((i) => ({
        combo_id: comboId,
        product_id: i.product_id,
        quantity: i.quantity
      }));
      const ins = await window.sb.from("combo_items").insert(rows);
      if (ins.error) return toast("Error: " + ins.error.message, "err");
    }

    closeModal();
    toast("Combo guardado", "ok");
    await loadAll();
    renderStats();
    renderCombosAdmin();
  }

  async function toggleCombo(id) {
    const c = st.combos.find((x) => x.id === id);
    if (!c) return;
    const { error } = await window.sb.from("combos").update({ available: !c.available }).eq("id", id);
    if (error) return toast("Error: " + error.message, "err");
    await loadAll();
    renderStats();
    renderCombosAdmin();
    toast("Combo actualizado", "ok");
  }

  async function deleteCombo(id) {
    if (!confirm("¿Eliminar este combo definitivamente?")) return;
    const { error } = await window.sb.from("combos").delete().eq("id", id);
    if (error) return toast("Error: " + error.message, "err");
    await loadAll();
    renderStats();
    renderCombosAdmin();
    toast("Combo eliminado", "ok");
  }

  function nextComboNumber() {
    return st.combos.reduce((max, c) => Math.max(max, c.number || 0), 0) + 1;
  }

  /* ---------------- CONFIGURACIÓN ---------------- */
  function bindConfig() {
    $("#config-form").addEventListener("submit", async (e) => {
      e.preventDefault();
      const payload = {
        delivery_fee: Number($("#cfg-delivery").value) || 0,
        margin_pct: (Number($("#cfg-margin").value) || 0) / 100,
        zelle_pct: (Number($("#cfg-zelle").value) || 0) / 100,
        min_profit: Number($("#cfg-profit").value) || 0,
        rounding_step: Number($("#cfg-round").value) || 5,
        updated_at: new Date().toISOString()
      };
      const { error } = await window.sb.from("pricing_settings").update(payload).eq("id", 1);
      if (error) return toast("Error: " + error.message, "err");
      toast("Configuración guardada", "ok");
      await loadAll();
      renderConfig();
    });
  }

  function renderConfig() {
    const s = st.settings;
    if (!s) return;
    $("#cfg-delivery").value = Number(s.delivery_fee);
    $("#cfg-margin").value = (Number(s.margin_pct) * 100).toFixed(2);
    $("#cfg-zelle").value = (Number(s.zelle_pct) * 100).toFixed(2);
    $("#cfg-profit").value = Number(s.min_profit);
    $("#cfg-round").value = Number(s.rounding_step);
  }

  /* ---------------- MODAL ---------------- */
  function bindModal() {
    $("#modal-close").addEventListener("click", closeModal);
    $("#modal").addEventListener("click", (e) => {
      if (e.target.id === "modal") closeModal();
      if (e.target.closest("[data-close-modal]")) closeModal();
    });
    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") closeModal();
    });
  }

  function openModal() {
    $("#modal").hidden = false;
    document.body.style.overflow = "hidden";
  }

  function closeModal() {
    $("#modal").hidden = true;
    document.body.style.overflow = "";
  }

  /* ---------------- STORAGE ---------------- */
  async function uploadImage(file) {
    try {
      const ext = (file.name.split(".").pop() || "jpg").toLowerCase();
      const path = "productos/" + Date.now() + "-" + Math.random().toString(36).slice(2, 8) + "." + ext;
      const { error } = await window.sb.storage.from("imagenes").upload(path, file, {
        cacheControl: "3600",
        upsert: false
      });
      if (error) {
        toast("No se pudo subir la imagen: " + error.message, "err");
        return null;
      }
      const { data } = window.sb.storage.from("imagenes").getPublicUrl(path);
      return data ? data.publicUrl : null;
    } catch (e) {
      console.error(e);
      return null;
    }
  }
})();