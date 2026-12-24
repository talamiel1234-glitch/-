(function () {
  "use strict";

  const categories = window.SOURCE_CATEGORIES || [];
  const sources = window.SOURCES_DATA || [];

  const categoryMap = new Map(categories.map((c) => [c.id, c]));

  // 8 מחקרים שמופיעים בשלד העבודה (שלד_העבודה.md) ולא בקובץ בקרת_מקורות_מתוקנת.md
  const OUTLINE_ONLY_IDS = new Set([
    "beyens-2020-scirep",
    "valkenburg-2022-jcmc",
    "appel-2020",
    "vuorre-2021",
    "marciano-2022-scirep",
    "parry-2021",
    "drexl-2025",
    "chhabra-2025"
  ]);

  function getSourceFileKey(item) {
    return OUTLINE_ONLY_IDS.has(item.id) ? "outline" : "audit";
  }

  function getSourceFileLabel(item) {
    return OUTLINE_ONLY_IDS.has(item.id) ? "שלד_העבודה.md" : "בקרת_מקורות_מתוקנת.md";
  }

  const state = {
    category: "all",
    search: "",
    role: "all",
    audience: "all",
    sourceFile: "all",
    sort: "category"
  };

  // DOM refs
  const els = {
    statActive: document.getElementById("stat-active"),
    statRejected: document.getElementById("stat-rejected"),
    statVisible: document.getElementById("stat-visible"),
    categoryButtons: document.getElementById("category-buttons"),
    searchInput: document.getElementById("search-input"),
    roleSelect: document.getElementById("role-select"),
    audienceSelect: document.getElementById("audience-select"),
    sourceSelect: document.getElementById("source-select"),
    sortSelect: document.getElementById("sort-select"),
    resetBtn: document.getElementById("reset-btn"),
    contextTitle: document.getElementById("context-title"),
    contextDesc: document.getElementById("context-desc"),
    resultsCount: document.getElementById("results-count"),
    cardsGrid: document.getElementById("cards-grid"),
    emptyState: document.getElementById("empty-state"),
    emptyResetBtn: document.getElementById("empty-reset-btn"),
    toast: document.getElementById("toast")
  };

  let toastTimer = null;

  function escapeHtml(value) {
    return String(value ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function countForCategory(catId) {
    if (catId === "all") {
      return sources.filter((s) => s.active).length;
    }
    if (catId === "rejected") {
      return sources.filter((s) => !s.active).length;
    }
    return sources.filter((s) => s.active && s.categories.includes(catId)).length;
  }

  function renderCategoryButtons() {
    const frag = document.createDocumentFragment();

    categories.forEach((cat) => {
      if (cat.dividerBefore) {
        const divider = document.createElement("span");
        divider.className = "cat-divider";
        divider.setAttribute("aria-hidden", "true");
        frag.appendChild(divider);
      }

      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "cat-btn";
      btn.dataset.cat = cat.id;
      btn.setAttribute("aria-pressed", String(state.category === cat.id));
      if (state.category === cat.id) {
        btn.classList.add("is-active");
      }

      const label = document.createElement("span");
      label.textContent = cat.label;

      const count = document.createElement("span");
      count.className = "cat-count";
      count.textContent = String(countForCategory(cat.id));

      btn.appendChild(label);
      btn.appendChild(count);

      btn.addEventListener("click", () => {
        state.category = cat.id;
        // If user jumps away from rejected while role filter is stuck on rejected, clear role
        if (cat.id !== "rejected" && state.role === "נפסל בבקרה") {
          state.role = "all";
          els.roleSelect.value = "all";
        }
        update();
      });

      frag.appendChild(btn);
    });

    els.categoryButtons.innerHTML = "";
    els.categoryButtons.appendChild(frag);
  }

  function matchesAudience(item, audience) {
    if (audience === "all") return true;
    if (audience === "peer_reviewed") return item.publicationType === "peer_reviewed";
    if (audience === "institutional") return item.publicationType === "institutional";
    return item.audienceTags.includes(audience);
  }

  function matchesSearch(item, query) {
    if (!query) return true;
    const q = query.toLowerCase();
    const haystack = [
      item.authors,
      item.title,
      item.venue,
      item.year,
      item.doi || "",
      item.agePopulation,
      item.roleSummary,
      item.stopNote || "",
      item.auditLabel || "",
      ...(item.skeletonRoles || []),
      ...item.categories.map((id) => categoryMap.get(id)?.label || id)
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(q);
  }

  function getFilteredSources() {
    const query = state.search.trim();

    const filtered = sources.filter((item) => {
      // Category filter
      if (state.category === "all") {
        if (!item.active) return false;
      } else if (state.category === "rejected") {
        if (item.active) return false;
      } else {
        if (!item.active || !item.categories.includes(state.category)) return false;
      }

      // Role filter
      if (state.role !== "all" && !(item.skeletonRoles || []).includes(state.role)) {
        return false;
      }

      // Audience / publication type filter
      if (!matchesAudience(item, state.audience)) {
        return false;
      }

      // Source document filter
      if (state.sourceFile !== "all" && getSourceFileKey(item) !== state.sourceFile) {
        return false;
      }

      // Free text search
      if (!matchesSearch(item, query)) {
        return false;
      }

      return true;
    });

    // Sort
    filtered.sort((a, b) => {
      if (state.sort === "year_desc") {
        return b.year - a.year || a.authors.localeCompare(b.authors);
      }
      if (state.sort === "year_asc") {
        return a.year - b.year || a.authors.localeCompare(b.authors);
      }
      if (state.sort === "author") {
        return a.authors.localeCompare(b.authors);
      }
      // Default: category order, then year desc
      const orderA = categoryMap.get(a.primaryCategory)?.order ?? 99;
      const orderB = categoryMap.get(b.primaryCategory)?.order ?? 99;
      if (orderA !== orderB) return orderA - orderB;
      return b.year - a.year || a.authors.localeCompare(b.authors);
    });

    return filtered;
  }

  function getStatusClass(status) {
    if (status === "verified") return "status-verified";
    if (status === "fixed") return "status-fixed";
    if (status === "report") return "status-report";
    return "status-rejected";
  }

  function renderCard(item) {
    const isRejected = !item.active;
    const primaryCat = categoryMap.get(item.primaryCategory);
    const titleClass = item.isHebrewTitle ? "card-title is-hebrew" : "card-title";
    const venueClass = item.publicationType === "institutional" ? "card-venue is-hebrew" : "card-venue";

    const badgesHtml = item.categories
      .map((catId) => {
        const c = categoryMap.get(catId);
        if (!c) return "";
        return `<span class="badge" data-cat="${escapeHtml(catId)}">${escapeHtml(c.label)}</span>`;
      })
      .join("");

    const rolesHtml = (item.skeletonRoles || [])
      .map((r) => `<span class="role-pill">${escapeHtml(r)}</span>`)
      .join("");

    const doiUrl = item.altUrl
      ? item.altUrl
      : item.doi
        ? `https://doi.org/${encodeURIComponent(item.doi).replace(/%2F/g, "/")}`
        : null;

    const doiHtml = item.doi
      ? `
        <div class="doi-row">
          <span class="doi-label">${item.altUrl ? "קישור" : "DOI"}</span>
          ${
            doiUrl
              ? `<a
                  class="doi-link${item.altUrl ? " is-alt" : ""}"
                  href="${escapeHtml(doiUrl)}"
                  target="_blank"
                  rel="noopener noreferrer"
                  title="${escapeHtml(item.altLabel ? item.altLabel + " · DOI: " + item.doi : item.doi)}"
                >${escapeHtml(item.altUrl ? (item.altLabel || item.doi) : item.doi)}</a>`
              : `<span class="doi-missing">אין קישור (${escapeHtml(item.doi)})</span>`
          }
          <button type="button" class="copy-btn" data-doi="${escapeHtml(item.doi)}" title="העתקת DOI: ${escapeHtml(item.doi)}">העתק DOI</button>
        </div>
        ${
          item.altUrl
            ? `<div class="doi-sub">DOI: <span dir="ltr">${escapeHtml(item.doi)}</span></div>`
            : ""
        }
      `
      : `
        <div class="doi-row">
          <span class="doi-label">DOI</span>
          <span class="doi-missing">אין קישור — דוח מוסדי / מדיניות</span>
        </div>
      `;

    const stopNoteHtml = item.stopNote
      ? `<span class="stop-note ${isRejected ? "is-danger" : ""}">${escapeHtml(item.stopNote)}</span>`
      : "";

    return `
      <article class="card ${isRejected ? "is-rejected" : ""}" data-cat="${escapeHtml(item.primaryCategory)}">
        <div class="card-top">
          <div class="badge-group">${badgesHtml}</div>
          <span class="year-pill">${escapeHtml(item.year)}</span>
        </div>

        <h2 class="card-authors">${escapeHtml(item.authors)}</h2>
        <p class="${titleClass}">${escapeHtml(item.title)}</p>
        <p class="${venueClass}">${escapeHtml(item.venue)}</p>

        ${doiHtml}

        <div class="meta-list">
          <div class="meta-item">
            <span class="meta-key">אוכלוסיית גיל</span>
            <span class="meta-val">${escapeHtml(item.agePopulation)}</span>
          </div>
          <div class="meta-item">
            <span class="meta-key">תפקיד בשלד</span>
            <span class="meta-val">
              <div>${rolesHtml}</div>
              <div>${escapeHtml(item.roleSummary)}</div>
            </span>
          </div>
        </div>

        <div class="card-foot">
          <span class="status-tag ${getStatusClass(item.auditStatus)}">${escapeHtml(item.auditLabel)}</span>
          <span class="source-doc-tag ${getSourceFileKey(item) === "audit" ? "is-audit" : "is-outline"}" title="קובץ מקור ברשימה">${escapeHtml(getSourceFileLabel(item))}</span>
          ${stopNoteHtml}
        </div>
      </article>
    `;
  }

  function showToast(message) {
    els.toast.textContent = message;
    els.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      els.toast.hidden = true;
    }, 1800);
  }

  function copyDoi(doi) {
    if (navigator.clipboard && navigator.clipboard.writeText) {
      navigator.clipboard.writeText(doi).then(
        () => showToast("ה-DOI הועתק ללוח"),
        () => fallbackCopy(doi)
      );
    } else {
      fallbackCopy(doi);
    }
  }

  function fallbackCopy(text) {
    const temp = document.createElement("textarea");
    temp.value = text;
    temp.style.position = "fixed";
    temp.style.opacity = "0";
    document.body.appendChild(temp);
    temp.select();
    try {
      document.execCommand("copy");
      showToast("ה-DOI הועתק ללוח");
    } catch (_) {
      showToast("לא ניתן להעתיק אוטומטית");
    }
    document.body.removeChild(temp);
  }

  function hasActiveFilters() {
    return (
      state.category !== "all" ||
      state.search.trim() !== "" ||
      state.role !== "all" ||
      state.audience !== "all" ||
      state.sourceFile !== "all"
    );
  }

  function resetAllFilters() {
    state.category = "all";
    state.search = "";
    state.role = "all";
    state.audience = "all";
    state.sourceFile = "all";
    state.sort = "category";

    els.searchInput.value = "";
    els.roleSelect.value = "all";
    els.audienceSelect.value = "all";
    els.sourceSelect.value = "all";
    els.sortSelect.value = "category";

    update();
  }

  function update() {
    // Update category button states
    const buttons = els.categoryButtons.querySelectorAll(".cat-btn");
    buttons.forEach((btn) => {
      const active = btn.dataset.cat === state.category;
      btn.classList.toggle("is-active", active);
      btn.setAttribute("aria-pressed", String(active));
    });

    const filtered = getFilteredSources();
    const activeTotal = sources.filter((s) => s.active).length;
    const rejectedTotal = sources.filter((s) => !s.active).length;

    els.statActive.textContent = String(activeTotal);
    els.statRejected.textContent = String(rejectedTotal);
    els.statVisible.textContent = String(filtered.length);

    const catInfo = categoryMap.get(state.category);
    els.contextTitle.textContent = catInfo ? catInfo.label : "כל המקורות";
    els.contextDesc.textContent = catInfo ? catInfo.description : "";

    const poolTotal = state.category === "rejected" ? rejectedTotal : activeTotal;
    els.resultsCount.textContent =
      filtered.length === 1
        ? `מוצג מקור 1 מתוך ${poolTotal}`
        : `מוצגים ${filtered.length} מתוך ${poolTotal}`;

    els.resetBtn.hidden = !hasActiveFilters();

    if (filtered.length === 0) {
      els.cardsGrid.innerHTML = "";
      els.emptyState.hidden = false;
    } else {
      els.emptyState.hidden = true;
      els.cardsGrid.innerHTML = filtered.map(renderCard).join("");
    }
  }

  function bindEvents() {
    els.searchInput.addEventListener("input", (e) => {
      state.search = e.target.value;
      update();
    });

    els.roleSelect.addEventListener("change", (e) => {
      const prevRole = state.role;
      state.role = e.target.value;
      if (state.role === "נפסל בבקרה") {
        state.category = "rejected";
      } else if (prevRole === "נפסל בבקרה" || (state.role !== "all" && state.category === "rejected")) {
        state.category = "all";
      }
      update();
    });

    els.audienceSelect.addEventListener("change", (e) => {
      state.audience = e.target.value;
      update();
    });

    els.sourceSelect.addEventListener("change", (e) => {
      state.sourceFile = e.target.value;
      update();
    });

    els.sortSelect.addEventListener("change", (e) => {
      state.sort = e.target.value;
      update();
    });

    els.resetBtn.addEventListener("click", resetAllFilters);
    els.emptyResetBtn.addEventListener("click", resetAllFilters);

    els.cardsGrid.addEventListener("click", (e) => {
      const btn = e.target.closest(".copy-btn");
      if (btn && btn.dataset.doi) {
        copyDoi(btn.dataset.doi);
      }
    });
  }

  renderCategoryButtons();
  bindEvents();
  update();
})();
