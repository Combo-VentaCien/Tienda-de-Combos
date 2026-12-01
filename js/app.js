/* ============================================================
   VENTACIEN – Página pública de gestores
   ============================================================ */
(function () {
  "use strict";

  const { money, qty, esc, norm, toast, debounce } = window.UI;
  const MAX_ITEMS = 25;

  const state = {
    catalog: [],
    items: [],              // { productId, name, presentation, hasCost, qty }
    combos: [],
    comboItems: [],
    selectedProduct: null,
    priceStatus: "empty",   // empty | loading | ok | warn | error
    price: null,
    missing: [],
    errorMessage: ""
  };

  const el = {};
  let priceSeq = 0;

  /* ---------------- INIT ---------------- */
  document.addEventListener("DOMContentLoaded", init);

  function init() {
    cacheEls();
    bindTabs();
    bindCustomCombo();

    if (!window.SB_CONFIGURED) {
      showAlert(
        "Falta configurar la aplicación. Abre <code>js/config.js</code> y coloca la URL y la clave pública (anon key) de tu proyecto Supabase.",
        "err"
      );
      return;
    }
    loadCombos();
    loadCatalog();
  }

  function cacheEls() {
    el.tabs = document.getElementById("main-tabs");
    el.viewCombos = document.getElementById("view-combos");
    el.viewCustom = document.getElementById("view-custom");
    el.combosGrid = document.getElementById("combos-grid");
    el.alert = document.getElementById("global-alert");

    el.search = document.getElementById("product-search");
    el.results = document.getElementById("search-results");
    el.addQty = document.getElementById("add-qty");
    el.btnAdd = document.getElementById("btn-add");
    el.catalogHint = document.getElementById("catalog-hint");

    el.itemsBody = document.getElementById("items-body");
    el.counter = document.getElementById("items-counter");
    el.btnClear = document.getElementById("btn-clear");

    el.pricePanel = document.getElementById("price-panel");
    el.presWrap = document.getElementById("presentation-wrap");
    el.presentation = document.getElementById("client-presentation");
    el.btnCopy = document.getElementById("btn-copy");
    el.btnWhats = document.getElementById("btn-whatsapp");
    el.btnPrint = document.getElementById("btn-print");
  }

  function showAlert(html, type) {
    el.alert.innerHTML = `<div class="alert ${type || "err"}">${html}</div>`;
  }

  /* ---------------- TABS ---------------- */
  function bindTabs() {
    el.tabs.addEventListener("click", (e) => {
      const btn = e.target.closest(".tab");
      if (!btn) return;
      const view = btn.dataset.view;
      el.tabs.querySelectorAll(".tab").forEach((t) => t.classList.toggle("is-active", t === btn));
      el.viewCombos.hidden = view !== "combos";
      el.viewCustom.hidden = view !== "custom";
      window.scrollTo({ top: 0, behavior: "smooth" });
    });
  }

  /* ---------------- COMBOS OFICIALES ---------------- */
  async function loadCombos() {
    try {
      const [combosRes, itemsRes] = await Promise.all([
        window.sb.from("combos_public").select("*").order("sort_order", { ascending: true }),
        window.sb.from("combo_items_public").select("*")
      ]);

      if (combosRes.error) throw combosRes.error;
      if (itemsRes.error) throw itemsRes.error;

      state.combos = combosRes.data || [];
      state.comboItems = itemsRes.data || [];
      renderCombos();
    } catch (err) {
      console.error(err);
      el.combosGrid.innerHTML =
        '<div class="alert err">No se pudieron cargar los combos. Revisa la conexión con la base de datos.</div>';
    }
  }

  function renderCombos() {
    if (!state.combos.length) {
      el.combosGrid.innerHTML =
        '<div class="card"><p class="hint">Todavía no hay combos publicados.</p></div>';
      return;
    }

    const byCombo = {};
    state.comboItems.forEach((it) => {
      (byCombo[it.combo_id] = byCombo[it.combo_id] || []).push(it);
    });

    el.combosGrid.innerHTML = state.combos
      .map((c) => {
        const items = (byCombo[c.id] || []).sort((a, b) => a.product_name.localeCompare(b.product_name));
        const listHtml = items
          .map(
            (it) =>
              `<li><span class="q">${esc(qty(it.quantity))}</span><span>${esc(it.product_name)}</span></li>`
          )
          .join("");

        const img = c.image_url
          ? `<img class="combo-img" src="${esc(c.image_url)}" alt="${esc(c.name)}" loading="lazy">`
          : "";

        return `
          <article class="combo-card${c.available ? "" : " is-off"}">
            ${img}
            <div class="combo-top">
              <h3>${esc(c.name)}</h3>
              <span class="combo-price">${money(c.price)}</span>
            </div>
            <div class="combo-body">
              <ul class="combo-items">${listHtml || '<li class="hint">Sin contenido</li>'}</ul>
            </div>
            <div class="combo-foot">
              <span>Precio final en USD</span>
              <span class="badge ${c.available ? "on" : "off"}">${c.available ? "Disponible" : "Agotado"}</span>
            </div>
          </article>`;
      })
      .join("");
  }

  /* ---------------- CATÁLOGO ---------------- */
  async function loadCatalog() {
    try {
      const { data, error } = await window.sb
        .from("catalog_public")
        .select("*")
        .order("name", { ascending: true });
      if (error) throw error;
      state.catalog = data || [];
      el.catalogHint.textContent =
        state.catalog.length + " productos disponibles para personalizar tu combo.";
    } catch (err) {
      console.error(err);
      el.catalogHint.textContent = "No se pudo cargar el catálogo de productos.";
    }
  }

  /* ---------------- ARMAR COMBO ---------------- */
  function bindCustomCombo() {
    el.search.addEventListener("input", debounce(onSearch, 120));
    el.search.addEventListener("focus", () => onSearch());
    el.search.addEventListener("keydown", (e) => {
      if (e.key === "Enter") {
        e.preventDefault();
        const first = el.results.querySelector(".search-item");
        if (first) first.click();
      }
      if (e.key === "Escape") hideResults();
    });

    document.addEventListener("click", (e) => {
      if (!e.target.closest(".search-box")) hideResults();
    });

    el.btnAdd.addEventListener("click", () => {
      if (!state.selectedProduct) return;
      const q = parseFloat(el.addQty.value);
      addProduct(state.selectedProduct, isNaN(q) || q <= 0 ? 1 : q);
      el.search.value = "";
      state.selectedProduct = null;
      el.btnAdd.disabled = true;
      el.addQty.value = 1;
      hideResults();
      el.search.focus();
    });

    el.itemsBody.addEventListener("input", onQtyInput);
    el.itemsBody.addEventListener("click", onItemsClick);
    el.btnClear.addEventListener("click", () => {
      if (!state.items.length) return;
      if (!confirm("¿Vaciar el combo completo?")) return;
      state.items = [];
      renderItems();
      schedulePrice();
    });

    el.btnCopy.addEventListener("click", copySummary);
    el.btnWhats.addEventListener("click", shareWhatsApp);
    el.btnPrint.addEventListener("click", () => window.print());
  }

  function onSearch() {
    const term = norm(el.search.value);
    let list = state.catalog;
    if (term) list = list.filter((p) => norm(p.name).includes(term));
    renderResults(list.slice(0, 9), term);
  }

  function renderResults(list, term) {
    if (!list.length) {
      el.results.innerHTML = '<div class="no-results">Sin resultados.</div>';
      el.results.hidden = false;
      return;
    }
    el.results.innerHTML = list
      .map(
        (p) => `
        <button type="button" class="search-item" data-id="${esc(p.id)}">
          <span>${esc(p.name)}</span>
          <span class="pres">
            ${esc(p.presentation || "")}
            ${p.has_cost ? "" : '· <span class="warn">SIN COSTO</span>'}
          </span>
        </button>`
      )
      .join("");
    el.results.hidden = false;

    el.results.querySelectorAll(".search-item").forEach((btn) => {
      btn.addEventListener("click", () => {
        const p = state.catalog.find((x) => x.id === btn.dataset.id);
        if (!p) return;
        state.selectedProduct = p;
        el.search.value = p.name;
        el.btnAdd.disabled = false;
        hideResults();
        el.addQty.focus();
        el.addQty.select();
      });
    });
  }

  function hideResults() {
    el.results.hidden = true;
  }

  function addProduct(p, q) {
    const existing = state.items.find((i) => i.productId === p.id);
    if (existing) {
      existing.qty = round2(existing.qty + q);
    } else {
      if (state.items.length >= MAX_ITEMS) {
        toast("Máximo " + MAX_ITEMS + " productos por combo", "err");
        return;
      }
      state.items.push({
        productId: p.id,
        name: p.name,
        presentation: p.presentation || "",
        hasCost: !!p.has_cost,
        qty: round2(q)
      });
    }
    renderItems();
    schedulePrice();
  }

  function onItemsClick(e) {
    const btn = e.target.closest(".btn-del");
    if (!btn) return;
    const id = btn.dataset.id;
    state.items = state.items.filter((i) => i.productId !== id);
    renderItems();
    schedulePrice();
  }

  function onQtyInput(e) {
    const input = e.target.closest("input.qty");
    if (!input) return;
    const id = input.dataset.id;
    const item = state.items.find((i) => i.productId === id);
    if (!item) return;

    const v = parseFloat(input.value);
    if (isNaN(v) || v <= 0) {
      // no recalculamos hasta que termine de escribir
      return;
    }
    item.qty = round2(v);
    schedulePrice();
  }

  el && null;

  function renderItems() {
    el.counter.textContent = state.items.length + " / " + MAX_ITEMS;

    if (!state.items.length) {
      el.itemsBody.innerHTML = '<tr class="empty-row"><td colspan="4">Aún no has agregado productos.</td></tr>';
      return;
    }

    el.itemsBody.innerHTML = state.items
      .map(
        (i) => `
        <tr>
          <td>${esc(i.name)}</td>
          <td><span class="pres-tag">${esc(i.presentation || "—")}</span></td>
          <td class="col-qty">
            <input class="qty" type="number" min="0.1" step="0.1" inputmode="decimal"
                   value="${esc(qty(i.qty))}" data-id="${esc(i.productId)}">
          </td>
          <td class="col-del">
            <button class="btn-del" data-id="${esc(i.productId)}" title="Eliminar">✕</button>
          </td>
        </tr>`
      )
      .join("");
  }

  function round2(n) {
    return Math.round((Number(n) || 0) * 100) / 100;
  }

  /* ---------------- CÁLCULO DE PRECIO (BACKEND) ---------------- */
  const schedulePrice = debounce(runCalculation, 320);

  async function runCalculation() {
    const validItems = state.items.filter((i) => i.qty > 0);

    if (!validItems.length) {
      state.priceStatus = "empty";
      state.price = null;
      state.missing = [];
      renderPrice();
      el.presWrap.hidden = true;
      return;
    }

    const seq = ++priceSeq;
    state.priceStatus = "loading";
    renderPrice();

    const payload = validItems.map((i) => ({
      product_id: i.productId,
      quantity: i.qty
    }));

    try {
      const { data, error } = await window.sb.rpc("calculate_custom_combo", { items: payload });
      if (seq !== priceSeq) return;

      if (error) throw error;

      if (!data || data.ok !== true) {
        state.priceStatus = "warn";
        state.price = null;
        state.missing = (data && data.missing) || [];
        state.errorMessage = (data && data.error) || "ERROR";
        renderPrice();
        el.presWrap.hidden = true;
        return;
      }

      state.priceStatus = "ok";
      state.price = Number(data.price);
      state.missing = [];
      renderPrice();
      renderPresentation();
    } catch (err) {
      if (seq !== priceSeq) return;
      console.error(err);
      state.priceStatus = "error";
      state.errorMessage = err.message || "Error de conexión";
      renderPrice();
      el.presWrap.hidden = true;
    }
  }

  function renderPrice() {
    if (state.priceStatus === "empty") {
      el.pricePanel.innerHTML = '<p class="price-placeholder">Selecciona productos</p>';
      return;
    }
    if (state.priceStatus === "loading") {
      el.pricePanel.innerHTML = '<div class="spinner"></div>';
      return;
    }
    if (state.priceStatus === "error") {
      el.pricePanel.innerHTML =
        '<div class="price-warn">No se pudo calcular el precio.<br><small>' +
        esc(state.errorMessage) +
        "</small></div>";
      return;
    }
    if (state.priceStatus === "warn") {
      let extra = "";
      if (state.missing.length) {
        extra =
          "<ul>" +
          state.missing.map((m) => "<li>" + esc(m) + "</li>").join("") +
          "</ul>";
      }
      el.pricePanel.innerHTML =
        '<div class="price-warn">CONSULTAR ADMINISTRACIÓN' + extra + "</div>";
      return;
    }

    el.pricePanel.innerHTML = `
      <div class="price-big">${money(state.price)}<span> USD</span></div>
      <p class="price-note">Precio final con entrega incluida en Cienfuegos</p>`;
  }

  /* ---------------- PRESENTACIÓN CLIENTE ---------------- */
  function renderPresentation() {
    if (state.priceStatus !== "ok" || !state.items.length) {
      el.presWrap.hidden = true;
      return;
    }

    const lis = state.items
      .map(
        (i) =>
          `<li><span>${esc(i.name)} <small style="color:#5b6b82">(${esc(i.presentation || "—")})</small></span>
           <span class="q">${esc(qty(i.qty))}</span></li>`
      )
      .join("");

    el.presentation.innerHTML = `
      <div class="pres-head">
        <div class="logo">VENTACIEN</div>
        <h4>COMBO PERSONALIZADO</h4>
      </div>
      <ul class="pres-list">${lis}</ul>
      <div class="pres-total">
        <div>
          <div class="lbl">PRECIO FINAL</div>
          <div class="lbl" style="opacity:.6">Entrega gratuita en Cienfuegos</div>
        </div>
        <div class="val">${money(state.price)}</div>
      </div>
      <p class="pres-foot">Entrega totalmente gratuita en Cienfuegos · Precio en USD</p>`;

    el.presWrap.hidden = false;
  }

  function buildSummaryText() {
    const lines = ["VENTACIEN – COMBO PERSONALIZADO", ""];
    state.items.forEach((i) => {
      lines.push("• " + qty(i.qty) + " × " + i.name + " (" + (i.presentation || "—") + ")");
    });
    lines.push("");
    lines.push("PRECIO FINAL: " + money(state.price) + " USD");
    lines.push("Entrega totalmente gratuita en Cienfuegos.");
    return lines.join("\n");
  }

  async function copySummary() {
    const text = buildSummaryText();
    try {
      if (navigator.clipboard && window.isSecureContext) {
        await navigator.clipboard.writeText(text);
      } else {
        const ta = document.createElement("textarea");
        ta.value = text;
        ta.style.position = "fixed";
        ta.style.opacity = "0";
        document.body.appendChild(ta);
        ta.select();
        document.execCommand("copy");
        document.body.removeChild(ta);
      }
      toast("Resumen copiado", "ok");
    } catch (e) {
      toast("No se pudo copiar. Copia manualmente.", "err");
    }
  }

  function shareWhatsApp() {
    const text = buildSummaryText();
    const url = "https://wa.me/?text=" + encodeURIComponent(text);
    window.open(url, "_blank", "noopener");
  }
})();