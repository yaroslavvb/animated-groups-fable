(() => {
  "use strict";

  const rawCfg = window.ORBIFOLD_SHOWCASE_CONFIG || {};
  const rawMode = rawCfg.mode || "site";
  const isStandalone = rawMode === "standalone" || rawMode === "spacesheep";
  const GH_PAGES_BASE = "https://yaroslavvb.github.io/animated-groups-fable/";

  const cfg = {
    mode: isStandalone ? "standalone" : "site",
    fnBase: rawCfg.fnBase || (rawCfg.visualizers && rawCfg.visualizers.fn) || "fenchel-nielsen-cut.html",
    tfBase: rawCfg.tfBase || (rawCfg.visualizers && rawCfg.visualizers.tf) || "two-features-two-handles.html",
    flipsBase: rawCfg.flipsBase || (rawCfg.visualizers && rawCfg.visualizers.fl) || "orbifold-through-local-flips.html",
    showcaseBase: rawCfg.showcaseBase || (rawCfg.visualizers && rawCfg.visualizers.cs) || "https://spacesheep.dev/@yaroslavvb/orbifold-showcase",
    worldUrl: rawCfg.worldUrl || (rawCfg.visualizers && rawCfg.visualizers.orbifoldsInWorld) || "https://spacesheep.dev/@yaroslavvb/orbifolds-in-the-world",
    twistOfOUrl: rawCfg.twistOfOUrl || "the-twist-of-o.html",
    supportedUrl: rawCfg.supportedUrl || (rawCfg.pages && rawCfg.pages.supportedSurfaces) || "fenchel-nielsen-supported-surfaces.html",
    jsonUrl: rawCfg.jsonUrl || (isStandalone ? GH_PAGES_BASE + "data/famous-orbifolds.json" : "data/famous-orbifolds.json"),
    correspondencePrefix: rawCfg.correspondencePrefix || (isStandalone ? GH_PAGES_BASE + "correspondence-" : "correspondence-")
  };

  const dataEl = document.getElementById("famous-orbifolds-data");
  if (!dataEl) return;

  let catalog;
  try {
    catalog = JSON.parse(dataEl.textContent || "{}");
  } catch (err) {
    const out = document.getElementById("showcase-catalog");
    if (out) {
      out.innerHTML = "<div class=\"empty-state\"><h3>Catalog data unavailable</h3><p>Could not parse embedded orbifold JSON.</p></div>";
    }
    return;
  }

  const KIND_LABELS = {
    S: "Spherical (S²)",
    E_frieze: "Euclidean frieze (E²)",
    E_wallpaper: "Euclidean wallpaper (E²)",
    H_compact: "Hyperbolic compact (H²)",
    H_cusped: "Hyperbolic cusped (H²)",
    H_funnel: "Hyperbolic funnel (H²)",
    bad: "Bad orbifold (non-geometric)"
  };

  function normalizeVizSlot(slot, fallbackNote) {
    if (!slot) return { status: "none", token: "", note: fallbackNote };
    return {
      status: slot.status || "none",
      token: slot.token || slot.urlKey || "",
      note: slot.note || fallbackNote
    };
  }

  function normalizeEntry(raw) {
    const rawViz = raw.visualizers || raw.support || {};
    const rawCitations = Array.isArray(raw.citations)
      ? raw.citations
      : (Array.isArray(raw.references) ? raw.references : []);
    const citations = rawCitations.map((c) => {
      if (typeof c === "string") return { work: c, detail: "" };
      return { work: c.work || c.title || "", detail: c.detail || c.note || "" };
    }).filter((c) => c.work || c.detail);

    const aliases = Array.isArray(raw.aliases)
      ? raw.aliases
      : (Array.isArray(raw.aka) ? raw.aka : []);

    const related = Array.isArray(raw.related)
      ? raw.related.map((r) => (typeof r === "string" ? { id: r, rel: "", label: "" } : r)).filter((r) => r && r.id)
      : [];

    const hook = raw.hook || raw.summary || "";
    const story = raw.story || raw.summary || raw.hook || "";
    const rawMore = raw.more && typeof raw.more === "object" && !Array.isArray(raw.more) ? raw.more : null;
    const more = rawMore
      ? {
          history: typeof rawMore.history === "string" ? rawMore.history : "",
          examples: Array.isArray(rawMore.examples) ? rawMore.examples.filter((item) => typeof item === "string" && item.trim()) : [],
          applications: Array.isArray(rawMore.applications) ? rawMore.applications.filter((item) => typeof item === "string" && item.trim()) : [],
          personalConnections: typeof rawMore.personalConnections === "string" ? rawMore.personalConnections : ""
        }
      : null;

    const cleanStringList = (val) => (
      Array.isArray(val)
        ? val
            .filter((item) => typeof item === "string" && item.trim())
            .map((item) => item.trim())
        : []
    );
    const rawEvenMore = raw.evenMore && typeof raw.evenMore === "object" && !Array.isArray(raw.evenMore)
      ? raw.evenMore
      : null;
    let evenMore = null;
    if (rawEvenMore) {
      const normalizedEvenMore = {
        peopleAndStory: cleanStringList(rawEvenMore.peopleAndStory),
        openQuestions: cleanStringList(rawEvenMore.openQuestions),
        structure: typeof rawEvenMore.structure === "string" ? rawEvenMore.structure.trim() : "",
        deepConnections: cleanStringList(rawEvenMore.deepConnections),
        subgroupWeb: cleanStringList(rawEvenMore.subgroupWeb),
        subtletiesAndSources: cleanStringList(rawEvenMore.subtletiesAndSources)
      };
      if (
        normalizedEvenMore.peopleAndStory.length > 0 ||
        normalizedEvenMore.openQuestions.length > 0 ||
        normalizedEvenMore.structure ||
        normalizedEvenMore.deepConnections.length > 0 ||
        normalizedEvenMore.subgroupWeb.length > 0 ||
        normalizedEvenMore.subtletiesAndSources.length > 0
      ) {
        evenMore = normalizedEvenMore;
      }
    }

    return Object.assign({}, raw, {
      signature: raw.signature || raw.sig || raw.ascii || "",
      aliases,
      geometryLabel: raw.geometryLabel || KIND_LABELS[raw.kind] || raw.kind || "",
      surface: raw.surface || (raw.orientable === false ? "Non-orientable orbifold" : "Orientable orbifold"),
      hook,
      story,
      more,
      evenMore,
      citations,
      related,
      visualizers: {
        fn: normalizeVizSlot(rawViz.fn, "Not supported in Fenchel–Nielsen."),
        tf: normalizeVizSlot(rawViz.tf, "Not supported in Two features, two handles."),
        flips: normalizeVizSlot(rawViz.flips || rawViz.fl, "Not supported in Orbifold through local flips."),
        showcase: normalizeVizSlot(rawViz.showcase || rawViz.cs, "Not rendered in the Showcase.")
      }
    });
  }

  const rawCategories = Array.isArray(catalog.categories)
    ? catalog.categories.slice().sort((a, b) => (a.order || 0) - (b.order || 0))
    : [];
  const entries = (Array.isArray(catalog.entries) ? catalog.entries : []).map(normalizeEntry);
  const summary = catalog.summary || {};

  const entriesById = new Map();
  const categoriesById = new Map();
  const subfamiliesById = new Map();

  for (const e of entries) {
    entriesById.set(e.id, e);
  }

  const categories = rawCategories.map((cat) => {
    const subs = (cat.subfamilies || []).map((sub) => {
      const entryIds = Array.isArray(sub.entryIds)
        ? sub.entryIds
        : entries.filter((e) => e.subfamilyId === sub.id).map((e) => e.id);
      return Object.assign({}, sub, { entryIds });
    });
    return Object.assign({}, cat, {
      intro: cat.intro || cat.summary || "",
      subfamilies: subs
    });
  });

  for (const cat of categories) {
    categoriesById.set(cat.id, cat);
    for (const sub of cat.subfamilies) {
      subfamiliesById.set(sub.id, { sub, cat });
    }
  }

  function escapeHtml(str) {
    return String(str == null ? "" : str)
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function normalizeSearch(str) {
    return String(str || "")
      .toLowerCase()
      .replace(/[∗⁎*]/g, "*")
      .replace(/[×✕]/g, "x")
      .replace(/∞/g, "i")
      .replace(/[○◦∘]/g, "o")
      .replace(/[–—]/g, "-")
      .replace(/\s+/g, " ")
      .trim();
  }

  for (const entry of entries) {
    const citationText = entry.citations.map((c) => `${c.work} ${c.detail}`).join(" ");
    const more = entry.more;
    const moreText = more && typeof more === "object"
      ? [
          more.history || "",
          Array.isArray(more.examples) ? more.examples.join(" ") : "",
          Array.isArray(more.applications) ? more.applications.join(" ") : "",
          more.personalConnections || ""
        ].join(" ")
      : "";
    const evenMore = entry.evenMore;
    const evenMoreText = evenMore && typeof evenMore === "object"
      ? [
          Array.isArray(evenMore.peopleAndStory) ? evenMore.peopleAndStory.join(" ") : "",
          Array.isArray(evenMore.openQuestions) ? evenMore.openQuestions.join(" ") : "",
          evenMore.structure || "",
          Array.isArray(evenMore.deepConnections) ? evenMore.deepConnections.join(" ") : "",
          Array.isArray(evenMore.subgroupWeb) ? evenMore.subgroupWeb.join(" ") : "",
          Array.isArray(evenMore.subtletiesAndSources) ? evenMore.subtletiesAndSources.join(" ") : ""
        ].join(" ")
      : "";
    const blob = normalizeSearch([
      entry.id,
      entry.signature,
      entry.ascii,
      entry.name,
      entry.aliases.join(" "),
      entry.surface,
      entry.geometryLabel,
      entry.moduliText,
      entry.chi ? entry.chi.text : "",
      entry.hook,
      entry.story,
      entry.realWorld || "",
      moreText,
      evenMoreText,
      (entry.tags || []).join(" "),
      (entry.lenses || []).join(" "),
      citationText
    ].join(" "));
    entry._searchBlob = blob;
    entry._searchCompact = blob.replace(/[\s,]+/g, "");
  }

  const GEOM_CHIPS = [
    { id: "all", label: "All" },
    { id: "S", label: "Spherical" },
    { id: "E_frieze", label: "Friezes" },
    { id: "E_wallpaper", label: "Wallpapers" },
    { id: "H_compact", label: "Hyperbolic" },
    { id: "H_cusped", label: "Cusped (∞)" },
    { id: "H_funnel", label: "Funnels (f)" },
    { id: "bad", label: "Bad" }
  ];

  const SUPPORT_CHIPS = [
    { id: "all", label: "All" },
    { id: "fn", label: "Fenchel–Nielsen" },
    { id: "tf_live", label: "Two features (live)" },
    { id: "any", label: "Any visualizer" },
    { id: "none", label: "Not yet rendered" }
  ];

  const MODULI_CHIPS = [
    { id: "all", label: "All" },
    { id: "rigid", label: "0D rigid" },
    { id: "deformable", label: "Deformable (≥1D)" }
  ];

  const LENS_CHIPS = [
    { id: "all", label: "All", keys: [] },
    { id: "conway-thurston", label: "Conway & Thurston", keys: ["conway-thurston", "conway", "thurston", "conway & thurston"] },
    { id: "escher-art", label: "Escher & Art", keys: ["escher-art", "escher", "art", "escher & art"] },
    { id: "in-the-wild", label: "In the wild", keys: ["in-the-wild", "wild", "in the wild", "world", "nature"] },
    { id: "modular-arithmetic", label: "Modular & Arithmetic", keys: ["modular-arithmetic", "modular", "arithmetic", "modular & arithmetic"] },
    { id: "funnels-schottky", label: "Funnels & Schottky", keys: ["funnels-schottky", "funnels", "schottky", "funnels & schottky"] }
  ];

  const state = {
    scopeCategory: null,
    scopeSubfamily: null,
    geometry: "all",
    support: "all",
    moduli: "all",
    lens: "all",
    search: "",
    view: "cards",
    expandedCats: new Set(categories.map((c) => c.id))
  };

  let visibleEntries = [];
  let activeModalId = null;
  let lastTriggerEl = null;
  let toastTimer = null;

  const dom = {
    heroLinks: document.getElementById("hero-links"),
    kpiStrip: document.getElementById("kpi-strip"),
    sidebarTree: document.getElementById("sidebar-tree"),
    mobileNav: document.getElementById("mobile-nav"),
    filterPanel: document.getElementById("filter-panel"),
    scopeBar: document.getElementById("scope-bar"),
    catalog: document.getElementById("showcase-catalog"),
    modal: document.getElementById("orbifold-modal"),
    modalShell: document.getElementById("modal-shell"),
    toast: document.getElementById("showcase-toast")
  };

  function showToast(msg) {
    if (!dom.toast) return;
    dom.toast.textContent = msg;
    dom.toast.hidden = false;
    if (toastTimer) clearTimeout(toastTimer);
    toastTimer = setTimeout(() => {
      dom.toast.hidden = true;
    }, 2400);
  }

  function copyText(text, label) {
    if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
      navigator.clipboard.writeText(text).then(
        () => showToast(`Copied ${label}`),
        () => fallbackCopy(text, label)
      );
    } else {
      fallbackCopy(text, label);
    }
  }

  function fallbackCopy(text, label) {
    const ta = document.createElement("textarea");
    ta.value = text;
    ta.setAttribute("readonly", "");
    ta.style.position = "fixed";
    ta.style.left = "-9999px";
    document.body.appendChild(ta);
    ta.select();
    try {
      document.execCommand("copy");
      showToast(`Copied ${label}`);
    } catch (_) {
      showToast("Copy failed — select from the JSON box");
    }
    document.body.removeChild(ta);
  }

  function cleanEntryForExport(entry) {
    const copy = Object.assign({}, entry);
    delete copy._searchBlob;
    delete copy._searchCompact;
    return copy;
  }

  function downloadJson(dataObj, filename) {
    const blob = new Blob([JSON.stringify(dataObj, null, 2)], { type: "application/json" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  function resolveCompanionUrl(page) {
    if (!page) return "";
    if (/^https?:\/\//i.test(page)) return page;
    if (cfg.mode === "standalone") {
      return GH_PAGES_BASE + page.replace(/^\/+/, "");
    }
    return page;
  }

  function stripHash(base) {
    return String(base || "").split("#")[0];
  }

  function getVisualizerUrl(key, entry) {
    const viz = (entry.visualizers || {})[key];
    if (!viz || viz.status === "none" || !viz.token) return null;
    const suffix = String(viz.token).startsWith("#")
      ? String(viz.token)
      : `#k=${encodeURIComponent(viz.token)}`;
    if (key === "fn") return `${stripHash(cfg.fnBase)}${suffix}`;
    if (key === "tf") return `${stripHash(cfg.tfBase)}${suffix}`;
    if (key === "flips") return `${stripHash(cfg.flipsBase)}${suffix}`;
    if (key === "showcase") return `${stripHash(cfg.showcaseBase)}${suffix}`;
    return null;
  }

  function hasAnyVisualizer(entry) {
    const v = entry.visualizers || {};
    return (
      (v.fn && v.fn.status !== "none") ||
      (v.tf && v.tf.status !== "none") ||
      (v.flips && v.flips.status !== "none") ||
      (v.showcase && v.showcase.status !== "none")
    );
  }

  function matchesSupport(entry, filterId) {
    const v = entry.visualizers || {};
    if (filterId === "all") return true;
    if (filterId === "fn") return Boolean(v.fn && v.fn.status !== "none");
    if (filterId === "tf_live") return Boolean(v.tf && (v.tf.status === "interactive" || v.tf.status === "full"));
    if (filterId === "any") return hasAnyVisualizer(entry);
    if (filterId === "none") return !hasAnyVisualizer(entry);
    return true;
  }

  function matchesModuli(entry, filterId) {
    if (filterId === "all") return true;
    const dim = Number(entry.dimT || 0);
    if (filterId === "rigid") return dim === 0;
    if (filterId === "deformable") return dim >= 1;
    return true;
  }

  function matchesLens(entry, filterId) {
    if (filterId === "all") return true;
    const chip = LENS_CHIPS.find((c) => c.id === filterId);
    if (!chip) return true;
    const entryLenses = (entry.lenses || []).map((l) => String(l).toLowerCase().trim());
    return entryLenses.some((l) => chip.keys.includes(l));
  }

  function passesFacetsAndSearch(entry) {
    if (state.geometry !== "all" && entry.kind !== state.geometry) return false;
    if (!matchesSupport(entry, state.support)) return false;
    if (!matchesModuli(entry, state.moduli)) return false;
    if (!matchesLens(entry, state.lens)) return false;
    if (state.search) {
      const q = normalizeSearch(state.search);
      if (q) {
        const qCompact = q.replace(/[\s,]+/g, "");
        if (!entry._searchBlob.includes(q) && !entry._searchCompact.includes(qCompact)) {
          return false;
        }
      }
    }
    return true;
  }

  function passesScope(entry) {
    if (state.scopeCategory && entry.categoryId !== state.scopeCategory) return false;
    if (state.scopeSubfamily && entry.subfamilyId !== state.scopeSubfamily) return false;
    return true;
  }

  function isInfinityVal(val) {
    return val === "∞" || val === Infinity || val === "inf" || val === "i";
  }

  function renderSignatureHTML(entry) {
    const tokens = Array.isArray(entry.tokens) ? entry.tokens : [];
    if (!tokens.length) {
      return `<span class="conway-sig">${escapeHtml(entry.signature || entry.ascii || "")}</span>`;
    }

    const hasLargeDigit = tokens.some(
      (tok) => tok.t === "d" && !isInfinityVal(tok.v) && Number.isFinite(Number(tok.v)) && Number(tok.v) >= 10
    );

    const parts = [];
    for (let i = 0; i < tokens.length; i++) {
      const tok = tokens[i];
      const prev = i > 0 ? tokens[i - 1] : null;

      if (hasLargeDigit && prev && prev.t === "d" && tok.t === "d") {
        parts.push("<span class=\"tok-sep\">,&#8202;</span>");
      } else if (prev && prev.t === "hf" && tok.t === "hf") {
        parts.push("<span class=\"tok-sep\">&#8202;</span>");
      }

      if (tok.t === "o") {
        parts.push("<span class=\"tok-blue\">○</span>");
      } else if (tok.t === "1") {
        parts.push("<span class=\"tok-muted\">1</span>");
      } else if (tok.t === "*") {
        parts.push("<span class=\"tok-crimson\">∗</span>");
      } else if (tok.t === "x") {
        parts.push("<span class=\"tok-crimson\">×</span>");
      } else if (tok.t === "f") {
        parts.push("<span class=\"tok-teal\">f</span>");
      } else if (tok.t === "hf") {
        parts.push(`<span class="tok-teal">${escapeHtml(tok.v || "∗|f")}</span>`);
      } else if (tok.t === "d") {
        if (isInfinityVal(tok.v)) {
          parts.push("<span class=\"tok-indigo\">∞</span>");
        } else if (tok.role === "corner") {
          parts.push(`<span class="tok-crimson">${escapeHtml(String(tok.v))}</span>`);
        } else {
          parts.push(`<span class="tok-blue">${escapeHtml(String(tok.v))}</span>`);
        }
      }
    }
    return `<span class="conway-sig">${parts.join("")}</span>`;
  }

  /* ---------- Procedural SVG Topological Emblems ---------- */
  function countInfinityTokens(entry) {
    return (entry.tokens || []).filter((t) => t.t === "d" && isInfinityVal(t.v)).length;
  }

  function maxDigitOrder(entry) {
    let m = 0;
    for (const tok of entry.tokens || []) {
      if (tok.t === "d" && !isInfinityVal(tok.v)) {
        const n = Number(tok.v);
        if (Number.isFinite(n) && n > m) m = n;
      }
    }
    return m;
  }

  function renderEmblemSVG(entry, size) {
    const rawSpec = entry.spec || {};
    const spec = {
      handles: rawSpec.handles != null ? rawSpec.handles : (rawSpec.o || 0),
      cones: Array.isArray(rawSpec.cones) ? rawSpec.cones : [],
      mirrors: typeof rawSpec.mirrors === "number"
        ? rawSpec.mirrors
        : (Array.isArray(rawSpec.stars) ? rawSpec.stars.length : (Array.isArray(rawSpec.mirrors) ? rawSpec.mirrors.length : 0)),
      crosscaps: rawSpec.crosscaps != null ? rawSpec.crosscaps : (rawSpec.x || 0),
      funnels: rawSpec.funnels || 0,
      halfFunnels: rawSpec.halfFunnels || 0
    };
    const cones = spec.cones;
    const kind = entry.kind || "H_compact";
    const blue = "var(--conway-blue)";
    const crimson = "var(--conway-crimson)";
    const indigo = "var(--conway-indigo)";
    const teal = "var(--conway-teal)";
    const slate = "var(--emblem-slate)";
    const slateSoft = "var(--emblem-slate-soft)";
    let body = "";

    if (kind === "S") {
      body += `<circle cx="32" cy="32" r="23" fill="var(--emblem-sphere)" stroke="${slate}" stroke-width="1.5"/>`;
      body += `<ellipse cx="26" cy="24" rx="11" ry="8" fill="var(--emblem-cutout)" opacity="0.55"/>`;
      body += `<ellipse cx="32" cy="32" rx="23" ry="7.2" fill="none" stroke="${slateSoft}" stroke-width="1.1" stroke-dasharray="3 2.5"/>`;

      if (spec.mirrors > 0) {
        const cornerCount = (entry.tokens || []).filter((t) => t.t === "d" && t.role === "corner").length;
        if (cornerCount >= 3) {
          body += `<path d="M 32 9 A 23 23 0 0 0 32 55" fill="none" stroke="${crimson}" stroke-width="1.7"/>`;
          body += `<path d="M 32 9 Q 46 32 32 55" fill="none" stroke="${crimson}" stroke-width="1.7"/>`;
          body += `<path d="M 9 32 Q 32 42 55 32" fill="none" stroke="${crimson}" stroke-width="1.7"/>`;
        } else if (cones.length > 0 || cornerCount >= 2) {
          body += `<line x1="32" y1="9" x2="32" y2="55" stroke="${crimson}" stroke-width="1.7"/>`;
          body += `<path d="M 9 32 Q 32 40 55 32" fill="none" stroke="${crimson}" stroke-width="1.7"/>`;
        } else {
          body += `<path d="M 9 32 Q 32 41 55 32" fill="none" stroke="${crimson}" stroke-width="1.9"/>`;
        }
      }

      if (spec.crosscaps > 0) {
        body += `<line x1="20" y1="20" x2="44" y2="44" stroke="${crimson}" stroke-width="1.2" stroke-dasharray="2.5 2.5" opacity="0.7"/>`;
        body += `<path d="M 17 17 l 6 6 M 23 17 l -6 6" stroke="${crimson}" stroke-width="1.9" stroke-linecap="round"/>`;
        body += `<path d="M 41 41 l 6 6 M 47 41 l -6 6" stroke="${crimson}" stroke-width="1.9" stroke-linecap="round"/>`;
      }

      if (cones.length === 1) {
        body += `<circle cx="32" cy="18" r="3.4" fill="${blue}"/>`;
      } else if (cones.length === 2) {
        body += `<circle cx="32" cy="14" r="3.2" fill="${blue}"/>`;
        body += `<circle cx="32" cy="50" r="3.2" fill="${blue}"/>`;
      } else if (cones.length >= 3) {
        const pts = [[32, 16], [19, 39], [45, 39]];
        for (const [cx, cy] of pts) {
          body += `<circle cx="${cx}" cy="${cy}" r="3.1" fill="${blue}"/>`;
        }
      }
    } else if (kind === "E_frieze") {
      const hasLongMirrors = spec.mirrors >= 2 || entry.ascii === "*ii" || entry.ascii === "*22i";
      const borderStroke = hasLongMirrors ? crimson : slate;
      body += `<rect x="7" y="18" width="50" height="28" fill="var(--emblem-euc)"/>`;
      body += `<line x1="7" y1="18" x2="57" y2="18" stroke="${borderStroke}" stroke-width="${hasLongMirrors ? 2.1 : 1.4}"/>`;
      body += `<line x1="7" y1="46" x2="57" y2="46" stroke="${borderStroke}" stroke-width="${hasLongMirrors ? 2.1 : 1.4}"/>`;
      body += `<line x1="7" y1="18" x2="7" y2="46" stroke="${slate}" stroke-width="1.2" stroke-dasharray="3 2.5"/>`;
      body += `<line x1="57" y1="18" x2="57" y2="46" stroke="${slate}" stroke-width="1.2" stroke-dasharray="3 2.5"/>`;

      if (spec.crosscaps > 0) {
        body += `<line x1="10" y1="32" x2="54" y2="32" stroke="${crimson}" stroke-width="1.6" stroke-dasharray="4 3"/>`;
      } else {
        body += `<path d="M 15 32 H 49 M 44 28 L 49 32 L 44 36" fill="none" stroke="${slate}" stroke-width="1.4" stroke-linecap="round" stroke-linejoin="round" opacity="0.7"/>`;
      }

      if (spec.mirrors === 1) {
        body += `<line x1="32" y1="16" x2="32" y2="48" stroke="${crimson}" stroke-width="2"/>`;
      } else if (spec.mirrors >= 2 && cones.length === 0 && entry.ascii !== "*ii") {
        body += `<line x1="23" y1="17" x2="23" y2="47" stroke="${crimson}" stroke-width="1.8"/>`;
        body += `<line x1="41" y1="17" x2="41" y2="47" stroke="${crimson}" stroke-width="1.8"/>`;
      }

      if (cones.length === 1) {
        body += `<circle cx="20" cy="32" r="3" fill="${blue}"/>`;
      } else if (cones.length >= 2) {
        body += `<circle cx="21" cy="32" r="2.9" fill="${blue}"/>`;
        body += `<circle cx="43" cy="32" r="2.9" fill="${blue}"/>`;
      }
    } else if (kind === "E_wallpaper") {
      const maxOrd = maxDigitOrder(entry);
      if (maxOrd === 6 || maxOrd === 3) {
        const pts = "32,10 51,21 51,43 32,54 13,43 13,21";
        body += `<polygon points="${pts}" fill="var(--emblem-euc)" stroke="${spec.mirrors > 0 ? crimson : slate}" stroke-width="${spec.mirrors > 0 ? 1.9 : 1.4}"/>`;
        if (spec.mirrors > 0) {
          body += `<line x1="32" y1="10" x2="32" y2="54" stroke="${crimson}" stroke-width="1.2" opacity="0.75"/>`;
          body += `<line x1="13" y1="21" x2="51" y2="43" stroke="${crimson}" stroke-width="1.2" opacity="0.75"/>`;
        }
        if (cones.length > 0) {
          body += `<circle cx="32" cy="32" r="3.4" fill="${blue}"/>`;
          body += `<circle cx="32" cy="10" r="2.4" fill="${blue}"/>`;
          body += `<circle cx="51" cy="43" r="2.4" fill="${blue}"/>`;
          body += `<circle cx="13" cy="43" r="2.4" fill="${blue}"/>`;
        }
      } else if (maxOrd === 4) {
        body += `<rect x="14" y="14" width="36" height="36" fill="var(--emblem-euc)" stroke="${spec.mirrors > 0 ? crimson : slate}" stroke-width="${spec.mirrors > 0 ? 2 : 1.4}"/>`;
        if (spec.mirrors > 0 && cones.length === 0) {
          body += `<line x1="14" y1="14" x2="50" y2="50" stroke="${crimson}" stroke-width="1.3"/>`;
          body += `<line x1="50" y1="14" x2="14" y2="50" stroke="${crimson}" stroke-width="1.3"/>`;
        }
        if (cones.length > 0) {
          body += `<circle cx="32" cy="32" r="3.4" fill="${blue}"/>`;
          body += `<circle cx="14" cy="14" r="2.5" fill="${blue}"/>`;
          body += `<circle cx="50" cy="14" r="2.5" fill="${blue}"/>`;
          body += `<circle cx="14" cy="50" r="2.5" fill="${blue}"/>`;
          body += `<circle cx="50" cy="50" r="2.5" fill="${blue}"/>`;
        }
      } else if (entry.ascii === "o" || entry.ascii === "2222") {
        body += `<polygon points="16,15 52,15 48,49 12,49" fill="var(--emblem-euc)" stroke="${slate}" stroke-width="1.5"/>`;
        body += `<path d="M 27 15 L 33 15 M 23 49 L 29 49" stroke="${blue}" stroke-width="2.2" stroke-linecap="round"/>`;
        if (cones.length >= 3) {
          for (const [cx, cy] of [[16, 15], [52, 15], [48, 49], [12, 49]]) {
            body += `<circle cx="${cx}" cy="${cy}" r="2.6" fill="${blue}"/>`;
          }
        } else {
          body += `<circle cx="32" cy="32" r="5.5" fill="none" stroke="${blue}" stroke-width="1.8"/>`;
        }
      } else {
        const edgeStroke = spec.mirrors > 0 ? crimson : slate;
        body += `<rect x="12" y="16" width="40" height="32" fill="var(--emblem-euc)" stroke="${edgeStroke}" stroke-width="${spec.mirrors > 0 ? 1.9 : 1.4}"/>`;
        if (spec.crosscaps > 0) {
          body += `<line x1="12" y1="32" x2="52" y2="32" stroke="${crimson}" stroke-width="1.7" stroke-dasharray="4 3"/>`;
          if (spec.crosscaps >= 2) {
            body += `<line x1="32" y1="16" x2="32" y2="48" stroke="${crimson}" stroke-width="1.5" stroke-dasharray="4 3"/>`;
          }
        }
        if (cones.length > 0) {
          body += `<circle cx="22" cy="25" r="2.7" fill="${blue}"/>`;
          body += `<circle cx="42" cy="39" r="2.7" fill="${blue}"/>`;
        }
      }
      body += `<path d="M 8 12 H 12 V 8 M 56 52 H 52 V 56" fill="none" stroke="${slateSoft}" stroke-width="1.1"/>`;
    } else if (kind === "H_compact") {
      body += `<circle cx="32" cy="32" r="23" fill="var(--emblem-hyp)" stroke="${slate}" stroke-width="1.6"/>`;
      if (spec.mirrors > 0) {
        body += `<path d="M 13 20 Q 32 29 51 20" fill="none" stroke="${crimson}" stroke-width="1.6"/>`;
        body += `<path d="M 15 47 Q 28 32 21 12" fill="none" stroke="${crimson}" stroke-width="1.6"/>`;
        body += `<path d="M 49 47 Q 36 32 43 12" fill="none" stroke="${crimson}" stroke-width="1.6"/>`;
      } else {
        body += `<path d="M 12 22 Q 32 30 52 22" fill="none" stroke="${slateSoft}" stroke-width="1.1" opacity="0.7"/>`;
        body += `<path d="M 16 48 Q 32 35 48 48" fill="none" stroke="${slateSoft}" stroke-width="1.1" opacity="0.7"/>`;
      }

      if (spec.handles > 0) {
        const hCount = Math.min(spec.handles, 3);
        const hCoords = hCount === 1 ? [[32, 33]] : hCount === 2 ? [[24, 32], [40, 32]] : [[32, 23], [23, 39], [41, 39]];
        for (const [cx, cy] of hCoords) {
          body += `<circle cx="${cx}" cy="${cy}" r="5.2" fill="var(--emblem-cutout)" stroke="${blue}" stroke-width="2"/>`;
        }
      }

      if (spec.crosscaps > 0) {
        const cCount = Math.min(spec.crosscaps, 3);
        const cCoords = cCount === 1 ? [[32, 34]] : [[24, 34], [40, 34]];
        for (const [cx, cy] of cCoords) {
          body += `<path d="M ${cx - 4} ${cy - 4} l 8 8 M ${cx + 4} ${cy - 4} l -8 8" stroke="${crimson}" stroke-width="2" stroke-linecap="round"/>`;
        }
      }

      if (cones.length > 0) {
        const cPts = cones.length === 1 ? [[32, 18]] : cones.length === 2 ? [[23, 21], [41, 21]] : [[32, 17], [20, 38], [44, 38]];
        for (const [cx, cy] of cPts) {
          body += `<circle cx="${cx}" cy="${cy}" r="3" fill="${blue}"/>`;
        }
      }
    } else if (kind === "H_cusped") {
      body += `<circle cx="32" cy="32" r="23" fill="var(--emblem-cusp)" stroke="${indigo}" stroke-width="1.6"/>`;
      const cuspN = Math.min(Math.max(1, countInfinityTokens(entry)), 4);
      const angles = cuspN === 1
        ? [-Math.PI / 2]
        : cuspN === 2
          ? [-Math.PI * 0.78, -Math.PI * 0.22]
          : cuspN === 3
            ? [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]
            : [-Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75];

      for (const a of angles) {
        const bx = 32 + 23 * Math.cos(a);
        const by = 32 + 23 * Math.sin(a);
        const hx = 32 + 17.5 * Math.cos(a);
        const hy = 32 + 17.5 * Math.sin(a);
        body += `<circle cx="${hx.toFixed(1)}" cy="${hy.toFixed(1)}" r="5.5" fill="var(--emblem-cusp-ring)" stroke="${indigo}" stroke-width="1.5"/>`;
        body += `<circle cx="${bx.toFixed(1)}" cy="${by.toFixed(1)}" r="2.4" fill="${indigo}"/>`;
      }

      if (spec.mirrors > 0) {
        body += `<path d="M 32 9 L 32 55" stroke="${crimson}" stroke-width="1.6"/>`;
        body += `<path d="M 13 44 Q 32 32 51 44" fill="none" stroke="${crimson}" stroke-width="1.5"/>`;
      } else {
        body += `<path d="M 15 44 Q 32 30 49 44" fill="none" stroke="${indigo}" stroke-width="1.2" opacity="0.55"/>`;
      }

      if (spec.handles > 0) {
        body += `<circle cx="32" cy="37" r="4.8" fill="var(--emblem-cutout)" stroke="${blue}" stroke-width="2"/>`;
      }
      if (cones.length > 0) {
        const pts = cones.length === 1 ? [[32, 36]] : [[25, 38], [39, 38]];
        for (const [cx, cy] of pts) {
          body += `<circle cx="${cx}" cy="${cy}" r="2.9" fill="${blue}"/>`;
        }
      }
    } else if (kind === "H_funnel") {
      const fTotal = Math.min(Math.max(1, (spec.funnels || 0) + (spec.halfFunnels || 0)), 4);
      const angles = fTotal === 1
        ? [0]
        : fTotal === 2
          ? [0, Math.PI]
          : fTotal === 3
            ? [-Math.PI / 2, Math.PI / 6, (5 * Math.PI) / 6]
            : [-Math.PI * 0.75, -Math.PI * 0.25, Math.PI * 0.25, Math.PI * 0.75];

      for (const a of angles) {
        const perp = a + Math.PI / 2;
        const c1x = 32 + 15 * Math.cos(a) + 5.5 * Math.cos(perp);
        const c1y = 32 + 15 * Math.sin(a) + 5.5 * Math.sin(perp);
        const c2x = 32 + 15 * Math.cos(a) - 5.5 * Math.cos(perp);
        const c2y = 32 + 15 * Math.sin(a) - 5.5 * Math.sin(perp);
        const e1x = 32 + 27 * Math.cos(a) + 10.5 * Math.cos(perp);
        const e1y = 32 + 27 * Math.sin(a) + 10.5 * Math.sin(perp);
        const e2x = 32 + 27 * Math.cos(a) - 10.5 * Math.cos(perp);
        const e2y = 32 + 27 * Math.sin(a) - 10.5 * Math.sin(perp);
        body += `<polygon points="${c1x.toFixed(1)},${c1y.toFixed(1)} ${e1x.toFixed(1)},${e1y.toFixed(1)} ${e2x.toFixed(1)},${e2y.toFixed(1)} ${c2x.toFixed(1)},${c2y.toFixed(1)}" fill="var(--emblem-funnel)" stroke="${teal}" stroke-width="1" stroke-opacity="0.65"/>`;
      }

      body += `<circle cx="32" cy="32" r="15.5" fill="var(--emblem-funnel-core)" stroke="${slate}" stroke-width="1.3"/>`;

      for (const a of angles) {
        const perp = a + Math.PI / 2;
        const c1x = 32 + 15.2 * Math.cos(a) + 5.6 * Math.cos(perp);
        const c1y = 32 + 15.2 * Math.sin(a) + 5.6 * Math.sin(perp);
        const c2x = 32 + 15.2 * Math.cos(a) - 5.6 * Math.cos(perp);
        const c2y = 32 + 15.2 * Math.sin(a) - 5.6 * Math.sin(perp);
        body += `<line x1="${c1x.toFixed(1)}" y1="${c1y.toFixed(1)}" x2="${c2x.toFixed(1)}" y2="${c2y.toFixed(1)}" stroke="${teal}" stroke-width="2.6" stroke-linecap="round"/>`;
      }

      if (spec.halfFunnels > 0 || spec.mirrors > 0) {
        body += `<line x1="32" y1="16" x2="32" y2="48" stroke="${crimson}" stroke-width="1.6"/>`;
      }
      if (spec.handles > 0) {
        body += `<circle cx="29" cy="32" r="4.5" fill="var(--emblem-cutout)" stroke="${blue}" stroke-width="1.9"/>`;
      }
      if (cones.length > 0) {
        const pts = cones.length === 1 ? [[27, 32]] : cones.length === 2 ? [[25, 27], [25, 37]] : [[24, 26], [24, 38], [33, 32]];
        for (const [cx, cy] of pts) {
          body += `<circle cx="${cx}" cy="${cy}" r="2.6" fill="${blue}"/>`;
        }
      }
      if (countInfinityTokens(entry) > 0) {
        body += `<circle cx="21" cy="32" r="3.4" fill="var(--emblem-cusp-ring)" stroke="${indigo}" stroke-width="1.4"/>`;
      }
    } else {
      if (cones.length >= 2) {
        body += `<path d="M 32 9 C 47 21 47 43 32 55 C 17 43 17 21 32 9 Z" fill="var(--emblem-bad)" stroke="${crimson}" stroke-width="1.7" stroke-dasharray="4 3"/>`;
        body += `<circle cx="32" cy="14" r="3" fill="${blue}"/>`;
        body += `<circle cx="32" cy="50" r="3" fill="${blue}"/>`;
      } else {
        body += `<path d="M 32 10 C 44 26 50 38 44 47 C 39 54 25 54 20 47 C 14 38 20 26 32 10 Z" fill="var(--emblem-bad)" stroke="${crimson}" stroke-width="1.7" stroke-dasharray="4 3"/>`;
        body += `<circle cx="32" cy="16" r="3.1" fill="${blue}"/>`;
      }
      if (spec.mirrors > 0) {
        body += `<line x1="32" y1="11" x2="32" y2="52" stroke="${crimson}" stroke-width="1.7"/>`;
      }
      body += `<line x1="15" y1="49" x2="49" y2="15" stroke="${crimson}" stroke-width="1.6" opacity="0.35" stroke-linecap="round"/>`;
    }

    return `<svg viewBox="0 0 64 64" width="${size}" height="${size}" aria-hidden="true">${body}</svg>`;
  }

  /* ---------- Compute Summary Counts Safely ---------- */
  function computeMetrics() {
    const byGeom = Object.assign({
      S: 0, E_frieze: 0, E_wallpaper: 0, H_compact: 0, H_cusped: 0, H_funnel: 0, bad: 0
    }, summary.byGeometry || {});

    if (!summary.byGeometry) {
      for (const e of entries) {
        if (e.kind in byGeom) byGeom[e.kind] += 1;
      }
    }

    const computedSupport = {
      fn: 0, tf_interactive: 0, tf_still: 0, flips: 0, showcase: 0, anyVisualizer: 0, unsupported: 0
    };
    for (const e of entries) {
      const v = e.visualizers || {};
      if (v.fn && v.fn.status !== "none") computedSupport.fn += 1;
      if (v.tf && (v.tf.status === "interactive" || v.tf.status === "full")) computedSupport.tf_interactive += 1;
      if (v.tf && v.tf.status === "still") computedSupport.tf_still += 1;
      if (v.flips && v.flips.status !== "none") computedSupport.flips += 1;
      if (v.showcase && v.showcase.status !== "none") computedSupport.showcase += 1;
      if (hasAnyVisualizer(e)) computedSupport.anyVisualizer += 1;
      else computedSupport.unsupported += 1;
    }

    const scalarSummarySupport = summary.bySupport && typeof summary.bySupport.fn === "number"
      ? summary.bySupport
      : {};
    const s = Object.assign({}, computedSupport, scalarSummarySupport);
    return { byGeom, bySupport: s };
  }

  const THEME_STORAGE_KEY = "famous-orbifolds-theme";
  const darkMql = typeof window.matchMedia === "function"
    ? window.matchMedia("(prefers-color-scheme: dark)")
    : null;

  function getThemeMode() {
    try {
      const saved = localStorage.getItem(THEME_STORAGE_KEY);
      if (saved === "dark" || saved === "light") return saved;
    } catch (_) {}
    return "auto";
  }

  function applyThemeMode(mode) {
    const root = document.documentElement;
    if (mode === "dark" || mode === "light") {
      root.dataset.theme = mode;
    } else {
      delete root.dataset.theme;
    }
    try {
      if (mode === "auto") localStorage.removeItem(THEME_STORAGE_KEY);
      else localStorage.setItem(THEME_STORAGE_KEY, mode);
    } catch (_) {}
  }

  function updateThemeToggleButton() {
    const btn = document.getElementById("theme-toggle-btn");
    if (!btn) return;
    const mode = getThemeMode();
    const sysDark = darkMql ? darkMql.matches : false;
    const effective = mode === "auto" ? (sysDark ? "dark" : "light") : mode;
    const icon = effective === "dark" ? "🌙" : "☀️";
    const text = mode === "auto"
      ? `${icon} Theme: System (${effective === "dark" ? "Night" : "Day"})`
      : (mode === "dark" ? "🌙 Theme: Night" : "☀️ Theme: Day");
    btn.textContent = text;
    btn.setAttribute("aria-label", `${text}. Click to switch theme mode.`);
    btn.setAttribute("title", "Switch between System (auto), Night, and Day mode");
  }

  /* ---------- Render Hero & KPI Strip ---------- */
  function renderHero() {
    if (dom.heroLinks) {
      dom.heroLinks.innerHTML = [
        `<a class="hero-link-btn" href="${escapeHtml(cfg.supportedUrl)}">Supported surfaces matrix</a>`,
        `<a class="hero-link-btn" href="${escapeHtml(cfg.worldUrl)}" target="_blank" rel="noopener">Orbifolds in the world ↗</a>`,
        `<a class="hero-link-btn" href="${escapeHtml(cfg.jsonUrl)}" download="famous-orbifolds.json">Download JSON catalog</a>`,
        `<button type="button" class="hero-link-btn theme-toggle-btn" id="theme-toggle-btn"></button>`
      ].join("");
      updateThemeToggleButton();
    }

    if (dom.kpiStrip) {
      const { byGeom: g, bySupport: s } = computeMetrics();
      const total = summary.totalEntries || summary.total || entries.length;
      const subCount = summary.subfamilies || categories.reduce((acc, c) => acc + c.subfamilies.length, 0);
      const eucCount = (g.E_frieze || 0) + (g.E_wallpaper || 0);
      const hypCount = (g.H_compact || 0) + (g.H_cusped || 0) + (g.H_funnel || 0);

      dom.kpiStrip.innerHTML = [
        `<div class="kpi-card">
          <div class="kpi-label">Curated catalog</div>
          <div class="kpi-val">${total} orbifolds</div>
          <div class="kpi-sub">${summary.categories || categories.length} categories · ${subCount} sub-families</div>
        </div>`,
        `<div class="kpi-card">
          <div class="kpi-label">By geometry</div>
          <div class="kpi-val">S ${g.S || 0} · E ${eucCount} · H ${hypCount}</div>
          <div class="kpi-sub">Friezes ${g.E_frieze || 0}, wallpapers ${g.E_wallpaper || 0}, cusped ${g.H_cusped || 0}, funnels ${g.H_funnel || 0}, bad ${g.bad || 0}</div>
        </div>`,
        `<div class="kpi-card">
          <div class="kpi-label">Visualizer coverage</div>
          <div class="kpi-val">${s.anyVisualizer || 0} rendered</div>
          <div class="kpi-sub">FN ${s.fn || 0} · 2F live ${s.tf_interactive || 0} · Flips ${s.flips || 0} · Showcase ${s.showcase || 0}</div>
        </div>`,
        `<div class="kpi-card">
          <div class="kpi-label">Not yet rendered</div>
          <div class="kpi-val">${s.unsupported || 0} frontier</div>
          <div class="kpi-sub">Funnels, cusped crowns, high-genus, non-arithmetic &amp; bad orbifolds</div>
        </div>`
      ].join("");
    }
  }

  /* ---------- Render Hierarchy Tree (Desktop & Mobile) ---------- */
  function buildTreeMarkup(facetFilteredEntries, idPrefix) {
    const countByCat = new Map();
    const countBySub = new Map();
    for (const e of facetFilteredEntries) {
      countByCat.set(e.categoryId, (countByCat.get(e.categoryId) || 0) + 1);
      countBySub.set(e.subfamilyId, (countBySub.get(e.subfamilyId) || 0) + 1);
    }

    const allActive = !state.scopeCategory && !state.scopeSubfamily;
    let html = `<div class="sidebar-title">Taxonomy Hierarchy</div>`;
    html += `<button type="button" class="tree-all-btn${allActive ? " active" : ""}" data-tree-action="all">
      <span>All famous orbifolds</span>
      <span class="tree-count">${facetFilteredEntries.length}</span>
    </button>`;

    html += `<ul class="tree-list">`;
    for (const cat of categories) {
      const catCount = countByCat.get(cat.id) || 0;
      const isExpanded = state.expandedCats.has(cat.id);
      const catActive = state.scopeCategory === cat.id && !state.scopeSubfamily;
      const subListId = `${idPrefix}-sub-${cat.id}`;

      html += `<li class="tree-cat-item">`;
      html += `<div class="tree-cat-row">`;
      html += `<button type="button" class="tree-toggle" data-tree-toggle="${escapeHtml(cat.id)}" aria-expanded="${isExpanded ? "true" : "false"}" aria-controls="${escapeHtml(subListId)}" title="Expand or collapse ${escapeHtml(cat.shortTitle || cat.title)}">${isExpanded ? "▾" : "▸"}</button>`;
      html += `<button type="button" class="tree-cat-btn${catActive ? " active" : ""}" data-tree-cat="${escapeHtml(cat.id)}">
        <span class="tree-cat-left">
          <span class="geom-dot geom-${escapeHtml(cat.geometryGroup)}"></span>
          <span class="tree-cat-label">${escapeHtml(cat.shortTitle || cat.title)}</span>
        </span>
        <span class="tree-count${catCount === 0 ? " is-zero" : ""}">${catCount}</span>
      </button>`;
      html += `</div>`;

      html += `<ul class="tree-sub-list" id="${escapeHtml(subListId)}"${isExpanded ? "" : " hidden"}>`;
      for (const sub of cat.subfamilies || []) {
        const subCount = countBySub.get(sub.id) || 0;
        const subActive = state.scopeSubfamily === sub.id;
        html += `<li>
          <button type="button" class="tree-sub-btn${subActive ? " active" : ""}" data-tree-cat="${escapeHtml(cat.id)}" data-tree-sub="${escapeHtml(sub.id)}">
            <span class="tree-sub-label">${escapeHtml(sub.title)}</span>
            <span class="tree-count${subCount === 0 ? " is-zero" : ""}">${subCount}</span>
          </button>
        </li>`;
      }
      html += `</ul>`;
      html += `</li>`;
    }
    html += `</ul>`;
    return html;
  }

  function renderNavigation(facetFilteredEntries) {
    if (dom.sidebarTree) {
      dom.sidebarTree.innerHTML = buildTreeMarkup(facetFilteredEntries, "desk");
    }

    if (dom.mobileNav) {
      const countByCat = new Map();
      for (const e of facetFilteredEntries) {
        countByCat.set(e.categoryId, (countByCat.get(e.categoryId) || 0) + 1);
      }
      const wasOpen = Boolean(dom.mobileNav.querySelector("details.mobile-tree[open]"));

      let pills = `<div class="mobile-cat-strip" role="navigation" aria-label="Category quick filter">`;
      pills += `<button type="button" class="mobile-pill${!state.scopeCategory ? " active" : ""}" data-tree-action="all">All <span class="pill-n">${facetFilteredEntries.length}</span></button>`;
      for (const cat of categories) {
        const cCount = countByCat.get(cat.id) || 0;
        const isActive = state.scopeCategory === cat.id && !state.scopeSubfamily;
        pills += `<button type="button" class="mobile-pill${isActive ? " active" : ""}" data-tree-cat="${escapeHtml(cat.id)}">
          <span class="geom-dot geom-${escapeHtml(cat.geometryGroup)}"></span>
          <span>${escapeHtml(cat.shortTitle || cat.title)}</span>
          <span class="pill-n">${cCount}</span>
        </button>`;
      }
      pills += `</div>`;

      const treeHtml = buildTreeMarkup(facetFilteredEntries, "mob");
      dom.mobileNav.innerHTML = `${pills}
        <details class="mobile-tree"${wasOpen ? " open" : ""}>
          <summary>Browse hierarchy (${categories.length} categories)</summary>
          <div class="mobile-tree-inner">${treeHtml}</div>
        </details>`;
    }
  }

  /* ---------- Render Filter Panel ---------- */
  function hasActiveFilters() {
    return (
      state.scopeCategory !== null ||
      state.scopeSubfamily !== null ||
      state.geometry !== "all" ||
      state.support !== "all" ||
      state.moduli !== "all" ||
      state.lens !== "all" ||
      Boolean(state.search.trim())
    );
  }

  function renderFilterPanelStatic() {
    if (!dom.filterPanel) return;

    const makeChips = (group, items, current) => items.map((item) => (
      `<button type="button" class="fchip" data-filter-group="${group}" data-filter-val="${escapeHtml(item.id)}" aria-pressed="${current === item.id ? "true" : "false"}">${escapeHtml(item.label)}</button>`
    )).join("");

    dom.filterPanel.innerHTML = `
      <div class="filter-top-row">
        <div class="search-wrap">
          <input id="orb-search" class="search-input" type="search" value="${escapeHtml(state.search)}" placeholder="Search signature (*237, o∞, fff), name, Escher, χ, Conway…" aria-label="Search orbifolds">
        </div>
        <div class="filter-actions">
          <span class="live-count" id="live-count">Showing 0 of 0 orbifolds</span>
          <button type="button" class="btn-subtle" id="reset-filters-btn">Reset filters</button>
          <div class="view-toggle" role="group" aria-label="Display mode">
            <button type="button" class="view-btn" data-view-mode="cards" aria-pressed="${state.view === "cards" ? "true" : "false"}">Cards</button>
            <button type="button" class="view-btn" data-view-mode="table" aria-pressed="${state.view === "table" ? "true" : "false"}">Table</button>
          </div>
          <button type="button" class="btn-subtle" id="copy-subset-btn" title="Copy currently visible orbifolds as JSON">Copy JSON</button>
          <button type="button" class="btn-subtle" id="dl-subset-btn" title="Download currently visible orbifolds as JSON">Download JSON</button>
        </div>
      </div>
      <div class="facet-rows">
        <div class="facet-row">
          <span class="facet-label">Geometry</span>
          ${makeChips("geometry", GEOM_CHIPS, state.geometry)}
        </div>
        <div class="facet-row">
          <span class="facet-label">Support</span>
          ${makeChips("support", SUPPORT_CHIPS, state.support)}
        </div>
        <div class="facet-row">
          <span class="facet-label">Moduli</span>
          ${makeChips("moduli", MODULI_CHIPS, state.moduli)}
        </div>
        <div class="facet-row">
          <span class="facet-label">Lens</span>
          ${makeChips("lens", LENS_CHIPS, state.lens)}
        </div>
      </div>
    `;
  }

  function syncFilterPanelControls() {
    if (!dom.filterPanel) return;
    dom.filterPanel.querySelectorAll(".fchip").forEach((btn) => {
      const grp = btn.getAttribute("data-filter-group");
      const val = btn.getAttribute("data-filter-val");
      btn.setAttribute("aria-pressed", state[grp] === val ? "true" : "false");
    });
    dom.filterPanel.querySelectorAll(".view-btn").forEach((btn) => {
      const mode = btn.getAttribute("data-view-mode");
      btn.setAttribute("aria-pressed", state.view === mode ? "true" : "false");
    });
    const resetBtn = document.getElementById("reset-filters-btn");
    if (resetBtn) {
      resetBtn.disabled = !hasActiveFilters();
    }
    const countEl = document.getElementById("live-count");
    if (countEl) {
      countEl.textContent = `Showing ${visibleEntries.length} of ${entries.length} orbifolds`;
    }
  }

  function renderScopeBar() {
    if (!dom.scopeBar) return;
    if (!state.scopeCategory) {
      dom.scopeBar.hidden = true;
      dom.scopeBar.innerHTML = "";
      return;
    }
    const cat = categoriesById.get(state.scopeCategory);
    const subInfo = state.scopeSubfamily ? subfamiliesById.get(state.scopeSubfamily) : null;
    const catLabel = cat ? cat.title : state.scopeCategory;
    const subLabel = subInfo ? subInfo.sub.title : "";

    dom.scopeBar.hidden = false;
    dom.scopeBar.innerHTML = `
      <div class="scope-crumb">
        <span>Showing:</span>
        <strong>${escapeHtml(catLabel)}</strong>
        ${subLabel ? `<span>›</span><strong>${escapeHtml(subLabel)}</strong>` : ""}
      </div>
      <button type="button" class="scope-clear" data-tree-action="all">Clear scope</button>
    `;
  }

  /* ---------- Support Badges ---------- */
  function renderSupportChipsHTML(entry) {
    const v = entry.visualizers || {};
    const chips = [];
    if (v.fn && v.fn.status !== "none") {
      const cls = v.fn.status === "partial" ? "sup-fn-partial" : "sup-fn";
      const lbl = v.fn.status === "partial" ? "FN (partial)" : "FN";
      chips.push(`<span class="sup-chip ${cls}">${lbl}</span>`);
    }
    if (v.tf && v.tf.status !== "none") {
      const cls = v.tf.status === "still" ? "sup-tf-still" : "sup-tf";
      const lbl = v.tf.status === "still" ? "2F (still)" : "2F";
      chips.push(`<span class="sup-chip ${cls}">${lbl}</span>`);
    }
    if (v.flips && v.flips.status !== "none") {
      const lbl = v.flips.status === "still" ? "Flips (still)" : "Flips";
      chips.push(`<span class="sup-chip sup-flips">${lbl}</span>`);
    }
    if (v.showcase && v.showcase.status !== "none") {
      chips.push(`<span class="sup-chip sup-showcase">Showcase</span>`);
    }
    if (!chips.length) {
      chips.push(`<span class="sup-chip sup-none">Not yet rendered</span>`);
    }
    return chips.join("");
  }

  function hasMoreContent(more) {
    if (!more || typeof more !== "object") return false;
    return Boolean(
      (more.history && more.history.trim()) ||
      (Array.isArray(more.examples) && more.examples.length > 0) ||
      (Array.isArray(more.applications) && more.applications.length > 0) ||
      (more.personalConnections && more.personalConnections.trim())
    );
  }

  function renderMoreSectionsHTML(more) {
    if (!hasMoreContent(more)) return "";
    const blocks = [];
    if (more.history && more.history.trim()) {
      blocks.push(`
        <div class="more-sub">
          <h5>History</h5>
          <p>${escapeHtml(more.history)}</p>
        </div>
      `);
    }
    if (Array.isArray(more.examples) && more.examples.length > 0) {
      blocks.push(`
        <div class="more-sub">
          <h5>Examples</h5>
          <ul>${more.examples.map((ex) => `<li>${escapeHtml(ex)}</li>`).join("")}</ul>
        </div>
      `);
    }
    if (Array.isArray(more.applications) && more.applications.length > 0) {
      blocks.push(`
        <div class="more-sub">
          <h5>Applications</h5>
          <ul>${more.applications.map((app) => `<li>${escapeHtml(app)}</li>`).join("")}</ul>
        </div>
      `);
    }
    if (more.personalConnections && more.personalConnections.trim()) {
      blocks.push(`
        <div class="more-sub">
          <h5>Personal Connections</h5>
          <p>${escapeHtml(more.personalConnections)}</p>
        </div>
      `);
    }
    return `<div class="more-sections">${blocks.join("")}</div>`;
  }

  function hasEvenMoreContent(evenMore) {
    if (!evenMore || typeof evenMore !== "object") return false;
    return Boolean(
      (Array.isArray(evenMore.peopleAndStory) && evenMore.peopleAndStory.length > 0) ||
      (Array.isArray(evenMore.openQuestions) && evenMore.openQuestions.length > 0) ||
      (evenMore.structure && evenMore.structure.trim()) ||
      (Array.isArray(evenMore.deepConnections) && evenMore.deepConnections.length > 0) ||
      (Array.isArray(evenMore.subgroupWeb) && evenMore.subgroupWeb.length > 0) ||
      (Array.isArray(evenMore.subtletiesAndSources) && evenMore.subtletiesAndSources.length > 0)
    );
  }

  function renderEvenMoreSectionsHTML(evenMore) {
    if (!hasEvenMoreContent(evenMore)) return "";
    const blocks = [];
    if (Array.isArray(evenMore.peopleAndStory) && evenMore.peopleAndStory.length > 0) {
      blocks.push(`
        <div class="more-sub even-more-human">
          <h5>People, Discovery &amp; Surprises</h5>
          <ul>${evenMore.peopleAndStory.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        </div>
      `);
    }
    if (Array.isArray(evenMore.openQuestions) && evenMore.openQuestions.length > 0) {
      blocks.push(`
        <div class="more-sub even-more-questions">
          <h5>Open Questions Posed &amp; Answered</h5>
          <ul>${evenMore.openQuestions.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        </div>
      `);
    }
    if (Array.isArray(evenMore.deepConnections) && evenMore.deepConnections.length > 0) {
      blocks.push(`
        <div class="more-sub">
          <h5>Deep Connections</h5>
          <ul>${evenMore.deepConnections.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        </div>
      `);
    }
    if (evenMore.structure && evenMore.structure.trim()) {
      blocks.push(`
        <div class="more-sub">
          <h5>Algebraic &amp; Geometric Structure</h5>
          <p>${escapeHtml(evenMore.structure)}</p>
        </div>
      `);
    }
    if (Array.isArray(evenMore.subgroupWeb) && evenMore.subgroupWeb.length > 0) {
      blocks.push(`
        <div class="more-sub">
          <h5>Covers, Subgroups &amp; Deformations</h5>
          <ul>${evenMore.subgroupWeb.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        </div>
      `);
    }
    if (Array.isArray(evenMore.subtletiesAndSources) && evenMore.subtletiesAndSources.length > 0) {
      blocks.push(`
        <div class="more-sub">
          <h5>Subtleties &amp; Classic Papers</h5>
          <ul>${evenMore.subtletiesAndSources.map((item) => `<li>${escapeHtml(item)}</li>`).join("")}</ul>
        </div>
      `);
    }
    return `<div class="more-sections even-more-sections">${blocks.join("")}</div>`;
  }

  function renderCardHTML(entry) {
    const primaryAlias = entry.aliases.length > 0 ? entry.aliases[0] : "";
    const secondMetric = entry.groupOrder
      ? `order ${entry.groupOrder}`
      : (entry.areaPi ? `area ${entry.areaPi}` : "");
    const moduliPill = entry.dimT === 0 ? "0D rigid" : `${entry.dimT}D moduli`;
    const moreBody = renderMoreSectionsHTML(entry.more);
    const evenMoreBody = renderEvenMoreSectionsHTML(entry.evenMore);
    const cardMoreHtml = moreBody
      ? `<details class="card-more">
          <summary>More</summary>
          <div class="card-more-body">${moreBody}</div>
        </details>`
      : "";
    const cardEvenMoreHtml = evenMoreBody
      ? `<details class="card-even-more">
          <summary>Even more</summary>
          <div class="card-more-body card-even-more-body">${evenMoreBody}</div>
        </details>`
      : "";
    const cardDisclosuresHtml = (cardMoreHtml || cardEvenMoreHtml)
      ? `<div class="card-disclosures">${cardMoreHtml}${cardEvenMoreHtml}</div>`
      : "";

    return `
      <article class="orb-card" data-open-entry="${escapeHtml(entry.id)}" tabindex="0" role="button">
        <div class="card-top">
          <div class="emblem-box">${renderEmblemSVG(entry, 44)}</div>
          <div class="card-sig-wrap">
            <div class="card-sig">${renderSignatureHTML(entry)}</div>
            <div class="card-kind-line">${escapeHtml(entry.geometryLabel || "")}</div>
          </div>
        </div>
        <div class="card-title-row">
          <div class="card-name">${escapeHtml(entry.name)}</div>
          ${primaryAlias ? `<div class="card-alias">${escapeHtml(primaryAlias)}</div>` : ""}
        </div>
        <div class="card-metrics">
          <span class="m-pill">χ = ${escapeHtml(entry.chi ? entry.chi.text : "?")}</span>
          ${secondMetric ? `<span class="m-pill">${escapeHtml(secondMetric)}</span>` : ""}
          <span class="m-pill">${escapeHtml(moduliPill)}</span>
        </div>
        <p class="card-hook">${escapeHtml(entry.hook || "")}</p>
        <div class="card-support">${renderSupportChipsHTML(entry)}</div>
        ${cardDisclosuresHtml}
      </article>
    `;
  }

  function renderTableHTML(subEntries) {
    const rows = subEntries.map((entry) => {
      const primaryAlias = entry.aliases.length > 0 ? entry.aliases[0] : "";
      const areaOrOrder = entry.groupOrder ? `order ${entry.groupOrder}` : (entry.areaPi || "—");
      return `
        <tr class="orb-row" tabindex="0" role="button" data-open-entry="${escapeHtml(entry.id)}" aria-label="Inspect ${escapeHtml(entry.name)}">
          <td>
            <div class="tbl-sig-cell">
              <div class="emblem-box">${renderEmblemSVG(entry, 34)}</div>
              ${renderSignatureHTML(entry)}
            </div>
          </td>
          <td>
            <strong>${escapeHtml(entry.name)}</strong>
            ${primaryAlias ? `<div class="card-alias">${escapeHtml(primaryAlias)}</div>` : ""}
          </td>
          <td>${escapeHtml(entry.geometryLabel || "")}</td>
          <td class="tbl-num">${escapeHtml(entry.chi ? entry.chi.text : "")}</td>
          <td class="tbl-num">${escapeHtml(areaOrOrder)}</td>
          <td class="tbl-num">${escapeHtml(entry.moduliText || `${entry.dimT}D`)}</td>
          <td><div class="tbl-support">${renderSupportChipsHTML(entry)}</div></td>
        </tr>
      `;
    }).join("");

    return `
      <div class="catalog-table-wrap">
        <table class="orb-table">
          <thead>
            <tr>
              <th>Orbifold</th>
              <th>Name &amp; Alias</th>
              <th>Geometry</th>
              <th>χ</th>
              <th>Area / Order</th>
              <th>Moduli</th>
              <th>Visualizers</th>
            </tr>
          </thead>
          <tbody>${rows}</tbody>
        </table>
      </div>
    `;
  }

  /* ---------- Main Render ---------- */
  function renderCatalog() {
    const facetFiltered = entries.filter(passesFacetsAndSearch);
    renderNavigation(facetFiltered);

    const visibleSet = new Set();
    const groupedEntries = [];

    let html = "";
    for (const cat of categories) {
      if (state.scopeCategory && cat.id !== state.scopeCategory) continue;

      let catHtml = "";
      let catVisibleCount = 0;

      for (const sub of cat.subfamilies || []) {
        if (state.scopeSubfamily && sub.id !== state.scopeSubfamily) continue;

        const subEntries = [];
        for (const id of sub.entryIds || []) {
          const e = entriesById.get(id);
          if (e && passesFacetsAndSearch(e) && passesScope(e)) {
            subEntries.push(e);
          }
        }
        if (!subEntries.length) continue;

        for (const e of subEntries) {
          visibleSet.add(e.id);
          groupedEntries.push(e);
        }
        catVisibleCount += subEntries.length;

        catHtml += `
          <div class="sub-section" data-subfamily="${escapeHtml(sub.id)}">
            <div class="sub-header">
              <h3>${escapeHtml(sub.title)}</h3>
              <span class="sub-count">${subEntries.length} ${subEntries.length === 1 ? "orbifold" : "orbifolds"}</span>
              <p class="sub-summary">${escapeHtml(sub.summary || "")}</p>
            </div>
            ${state.view === "table"
              ? renderTableHTML(subEntries)
              : `<div class="cards-grid">${subEntries.map(renderCardHTML).join("")}</div>`
            }
          </div>
        `;
      }

      if (catVisibleCount === 0) continue;

      html += `
        <section class="cat-section" id="cat-${escapeHtml(cat.id)}">
          <div class="cat-header" data-geom="${escapeHtml(cat.geometryGroup)}">
            <div class="cat-head-top">
              <h2>${escapeHtml(cat.title)}</h2>
              <span class="cat-badge">${escapeHtml(cat.badge || "")}</span>
              <span class="cat-count">${catVisibleCount} shown</span>
            </div>
            ${cat.tagline ? `<p class="cat-tagline">${escapeHtml(cat.tagline)}</p>` : ""}
            <p class="cat-intro">${escapeHtml(cat.intro || "")}</p>
            ${cat.note ? `<p class="cat-note">${escapeHtml(cat.note)}</p>` : ""}
          </div>
          ${catHtml}
        </section>
      `;
    }

    for (const e of facetFiltered) {
      if (passesScope(e) && !visibleSet.has(e.id)) {
        groupedEntries.push(e);
      }
    }

    visibleEntries = groupedEntries;

    if (!html) {
      dom.catalog.innerHTML = `
        <div class="empty-state">
          <h3>No orbifolds match these filters</h3>
          <p>Try clearing your search query, switching geometry or visualizer filters, or resetting the taxonomy scope.</p>
          <button type="button" class="btn-subtle" data-action="reset-all">Reset all filters</button>
        </div>
      `;
    } else {
      dom.catalog.innerHTML = html;
    }

    syncFilterPanelControls();
    renderScopeBar();
  }

  /* ---------- Detail Inspector Modal ---------- */
  function renderVisualizerGrid(entry) {
    const defs = [
      { key: "fn", title: "Fenchel–Nielsen", fallbackNote: "Not supported in Fenchel–Nielsen." },
      { key: "tf", title: "Two features, two handles", fallbackNote: "Not supported in Two features, two handles." },
      { key: "flips", title: "Orbifold through local flips", fallbackNote: "Not supported in Local flips." },
      { key: "showcase", title: "Orbifold Showcase (Spacesheep)", fallbackNote: "No Spacesheep showcase preset." }
    ];

    return defs.map((def) => {
      const viz = (entry.visualizers || {})[def.key] || { status: "none", note: def.fallbackNote };
      const url = getVisualizerUrl(def.key, entry);
      const isSupported = Boolean(url);
      let badgeCls = "sup-none";
      let badgeTxt = "Unsupported";
      if (isSupported) {
        if (def.key === "fn") {
          badgeCls = viz.status === "partial" ? "sup-fn-partial" : "sup-fn";
          badgeTxt = viz.status === "partial" ? "Partial" : "Full";
        } else if (def.key === "tf") {
          badgeCls = viz.status === "still" ? "sup-tf-still" : "sup-tf";
          badgeTxt = viz.status === "still" ? "Still" : "Interactive";
        } else if (def.key === "flips") {
          badgeCls = "sup-flips";
          badgeTxt = viz.status === "still" ? "Still" : "Interactive";
        } else {
          badgeCls = "sup-showcase";
          badgeTxt = "Live";
        }
      }

      return `
        <div class="viz-card${isSupported ? " is-supported" : ""}">
          <div class="viz-top">
            <span class="viz-name">${escapeHtml(def.title)}</span>
            <span class="sup-chip ${badgeCls}">${escapeHtml(badgeTxt)}</span>
          </div>
          <p class="viz-note">${escapeHtml(viz.note || def.fallbackNote)}</p>
          ${isSupported
            ? `<a class="viz-link" href="${escapeHtml(url)}" target="_blank" rel="noopener">Open in ${escapeHtml(def.title)} ↗</a>`
            : ""
          }
        </div>
      `;
    }).join("");
  }

  function renderCompanionLinks(entry) {
    const links = entry.links || {};
    const btns = [];
    if (links.orbifoldsInWorld) {
      const worldHref = links.fableCorrespondence
        ? `${stripHash(cfg.worldUrl)}#${encodeURIComponent(links.fableCorrespondence)}`
        : cfg.worldUrl;
      btns.push(`<a class="hero-link-btn" href="${escapeHtml(worldHref)}" target="_blank" rel="noopener">Orbifolds in the world ↗</a>`);
    }
    if (links.fableCorrespondence) {
      const corrHref = `${cfg.correspondencePrefix}${encodeURIComponent(links.fableCorrespondence)}.html`;
      btns.push(`<a class="hero-link-btn" href="${escapeHtml(corrHref)}">Film correspondence (${escapeHtml(links.fableCorrespondence)})</a>`);
    }
    if (links.companionPage) {
      const compHref = resolveCompanionUrl(links.companionPage);
      btns.push(`<a class="hero-link-btn" href="${escapeHtml(compHref)}">Companion essay: ${escapeHtml(links.companionPage)}</a>`);
    }
    if (links.escherPage && rawCfg.pages && rawCfg.pages.escher) {
      btns.push(`<a class="hero-link-btn" href="${escapeHtml(rawCfg.pages.escher)}">Escher hyperbolic prints</a>`);
    }
    if (links.supportedSurfaces) {
      btns.push(`<a class="hero-link-btn" href="${escapeHtml(cfg.supportedUrl)}">Supported surfaces audit</a>`);
    }
    if (!btns.length) return "";
    return `<div class="companion-links">${btns.join("")}</div>`;
  }

  function renderModalContent(entry) {
    const cat = categoriesById.get(entry.categoryId);
    const subInfo = subfamiliesById.get(entry.subfamilyId);
    const crumb = [cat ? (cat.shortTitle || cat.title) : "", subInfo ? subInfo.sub.title : ""].filter(Boolean).join(" › ");

    const idx = visibleEntries.findIndex((e) => e.id === entry.id);
    const hasPrev = idx > 0;
    const hasNext = idx >= 0 && idx < visibleEntries.length - 1;
    const posLabel = idx >= 0 ? `${idx + 1} / ${visibleEntries.length}` : "Outside filter";

    const costSub = entry.cost
      ? (entry.cost.decimal != null ? `$${entry.cost.decimal}` : "")
      : "";
    const areaOrOrderLabel = entry.groupOrder ? "Group Order" : "Hyperbolic Area";
    const areaOrOrderVal = entry.groupOrder ? `|G| = ${entry.groupOrder}` : (entry.areaPi || "—");
    const orientText = `${entry.orientable ? "Orientable" : "Non-orientable"} · ${entry.compact ? "Compact" : "Non-compact"}`;

    const relatedChips = entry.related
      .map((r) => {
        const rel = entriesById.get(r.id);
        if (!rel) return null;
        return `<button type="button" class="rel-chip" data-jump-entry="${escapeHtml(rel.id)}" title="${escapeHtml(r.label || r.rel || "")}">${renderSignatureHTML(rel)} <span>${escapeHtml(rel.name)}</span></button>`;
      })
      .filter(Boolean)
      .join("");

    const citationsHtml = entry.citations.length
      ? `<div class="modal-section">
          <h4>Citations &amp; Sources</h4>
          <ul class="citations-list">
            ${entry.citations.map((c) => `<li><strong>${escapeHtml(c.work)}</strong>${c.detail ? ` — ${escapeHtml(c.detail)}` : ""}</li>`).join("")}
          </ul>
        </div>`
      : "";

    const exportJsonText = JSON.stringify(cleanEntryForExport(entry), null, 2);
    const modalMoreBody = renderMoreSectionsHTML(entry.more);
    const modalEvenMoreBody = renderEvenMoreSectionsHTML(entry.evenMore);

    dom.modalShell.innerHTML = `
      <div class="modal-header">
        <div class="modal-title-group">
          <div class="modal-emblem">${renderEmblemSVG(entry, 72)}</div>
          <div class="modal-headings">
            <div class="modal-crumb">${escapeHtml(crumb)}</div>
            <div class="modal-sig-row">
              <span class="modal-sig">${renderSignatureHTML(entry)}</span>
              <span class="modal-ascii" title="ASCII signature">${escapeHtml(entry.ascii)}</span>
            </div>
            <h2 class="modal-name" id="modal-title">${escapeHtml(entry.name)}</h2>
            ${entry.aliases.length
              ? `<div class="modal-aliases">Also known as: ${escapeHtml(entry.aliases.join(" · "))}</div>`
              : ""
            }
          </div>
        </div>
        <div class="modal-nav-actions">
          <span class="modal-pos">${escapeHtml(posLabel)}</span>
          <button type="button" class="modal-btn" id="modal-prev-btn" ${hasPrev ? "" : "disabled"} title="Previous visible orbifold (←)">← Prev</button>
          <button type="button" class="modal-btn" id="modal-next-btn" ${hasNext ? "" : "disabled"} title="Next visible orbifold (→)">Next →</button>
          <button type="button" class="modal-btn" id="modal-close-btn" aria-label="Close inspector">Close</button>
        </div>
      </div>

      <div class="modal-body">
        <div class="inv-grid">
          <div class="inv-cell">
            <div class="inv-label">Geometry &amp; Topology</div>
            <div class="inv-val">${escapeHtml(entry.geometryLabel || entry.kind)}</div>
            <div class="inv-sub">${escapeHtml(orientText)}</div>
          </div>
          <div class="inv-cell">
            <div class="inv-label">Orbifold Cost</div>
            <div class="inv-val">${escapeHtml(entry.cost ? entry.cost.text : "—")}</div>
            ${costSub ? `<div class="inv-sub">${escapeHtml(costSub)}</div>` : ""}
          </div>
          <div class="inv-cell">
            <div class="inv-label">Euler Characteristic χ</div>
            <div class="inv-val">${escapeHtml(entry.chi ? entry.chi.text : "—")}</div>
            <div class="inv-sub">χ = 2 − cost</div>
          </div>
          <div class="inv-cell">
            <div class="inv-label">${escapeHtml(areaOrOrderLabel)}</div>
            <div class="inv-val">${escapeHtml(areaOrOrderVal)}</div>
            <div class="inv-sub">${entry.hasCusps ? "Has ∞ cusps" : (entry.hasFunnels ? "Infinite-area funnel(s)" : "Gauss–Bonnet")}</div>
          </div>
          <div class="inv-cell">
            <div class="inv-label">Teichmüller Moduli</div>
            <div class="inv-val">${escapeHtml(entry.moduliText || `${entry.dimT}D`)}</div>
            <div class="inv-sub">dim T = ${escapeHtml(String(entry.dimT != null ? entry.dimT : 0))}</div>
          </div>
          <div class="inv-cell">
            <div class="inv-label">Underlying Surface</div>
            <div class="inv-val">${escapeHtml(entry.surface || "—")}</div>
          </div>
        </div>

        <div class="modal-section">
          <h4>Mathematical Story</h4>
          <p class="modal-story">${escapeHtml(entry.story)}</p>
        </div>

        ${entry.realWorld
          ? `<div class="realworld-callout">
              <h4>In the wild</h4>
              <p>${escapeHtml(entry.realWorld)}</p>
            </div>`
          : ""
        }

        ${modalMoreBody
          ? `<details class="more-details">
              <summary>More — History, examples, applications &amp; stories</summary>
              <div class="more-details-body">${modalMoreBody}</div>
            </details>`
          : ""
        }

        ${modalEvenMoreBody
          ? `<details class="more-details even-more-details">
              <summary>Even more — People, surprises, open questions, structure &amp; covers</summary>
              <div class="more-details-body even-more-details-body">${modalEvenMoreBody}</div>
            </details>`
          : ""
        }

        <div class="modal-section">
          <h4>Open in Visualizers</h4>
          <div class="viz-grid">${renderVisualizerGrid(entry)}</div>
          ${renderCompanionLinks(entry)}
        </div>

        ${citationsHtml}

        ${relatedChips
          ? `<div class="modal-section">
              <h4>Related Orbifolds</h4>
              <div class="related-row">${relatedChips}</div>
            </div>`
          : ""
        }

        <details class="json-details">
          <summary>JSON &amp; Toy Integration</summary>
          <div class="json-toolbar">
            <button type="button" class="btn-subtle" id="modal-copy-json">Copy JSON</button>
            <button type="button" class="btn-subtle" id="modal-copy-ascii">Copy ASCII signature</button>
          </div>
          <pre class="json-pre">${escapeHtml(exportJsonText)}</pre>
        </details>
      </div>
    `;

    const closeBtn = document.getElementById("modal-close-btn");
    const prevBtn = document.getElementById("modal-prev-btn");
    const nextBtn = document.getElementById("modal-next-btn");
    const copyJsonBtn = document.getElementById("modal-copy-json");
    const copyAsciiBtn = document.getElementById("modal-copy-ascii");

    if (closeBtn) closeBtn.addEventListener("click", closeModal);
    if (prevBtn) prevBtn.addEventListener("click", () => stepModal(-1));
    if (nextBtn) nextBtn.addEventListener("click", () => stepModal(1));
    if (copyJsonBtn) copyJsonBtn.addEventListener("click", () => copyText(exportJsonText, `${entry.ascii} JSON`));
    if (copyAsciiBtn) copyAsciiBtn.addEventListener("click", () => copyText(entry.ascii || entry.signature, `ASCII "${entry.ascii}"`));
  }

  function updateHashForEntry(entryId) {
    const nextHash = entryId ? `#id=${encodeURIComponent(entryId)}` : "";
    if (entryId) {
      if (location.hash !== nextHash) {
        history.replaceState(null, "", nextHash);
      }
    } else if (location.hash) {
      history.replaceState(null, "", location.pathname + location.search);
    }
  }

  function openModal(entryId, triggerEl, updateHash = true) {
    const entry = entriesById.get(entryId);
    if (!entry || !dom.modal) return;

    if (triggerEl instanceof HTMLElement) {
      lastTriggerEl = triggerEl;
    } else if (!dom.modal.open && document.activeElement instanceof HTMLElement) {
      lastTriggerEl = document.activeElement;
    }

    activeModalId = entry.id;
    renderModalContent(entry);

    if (!dom.modal.open) {
      if (typeof dom.modal.showModal === "function") {
        dom.modal.showModal();
      } else {
        dom.modal.setAttribute("open", "");
      }
    }

    if (updateHash) {
      updateHashForEntry(entry.id);
    }

    const closeBtn = document.getElementById("modal-close-btn");
    if (closeBtn) closeBtn.focus();
  }

  function closeModal() {
    if (!dom.modal) return;
    if (dom.modal.open) {
      if (typeof dom.modal.close === "function") {
        dom.modal.close();
      } else {
        dom.modal.removeAttribute("open");
      }
    }
    activeModalId = null;
    updateHashForEntry(null);
    if (lastTriggerEl && document.contains(lastTriggerEl)) {
      lastTriggerEl.focus();
    }
    lastTriggerEl = null;
  }

  function stepModal(delta) {
    if (!activeModalId || !visibleEntries.length) return;
    const idx = visibleEntries.findIndex((e) => e.id === activeModalId);
    if (idx < 0) return;
    const nextIdx = idx + delta;
    if (nextIdx >= 0 && nextIdx < visibleEntries.length) {
      openModal(visibleEntries[nextIdx].id, null, true);
    }
  }

  function syncModalFromHash() {
    const raw = location.hash ? location.hash.slice(1) : "";
    if (!raw) {
      if (dom.modal && dom.modal.open) closeModal();
      return;
    }
    let targetId = "";
    if (raw.startsWith("id=")) {
      targetId = decodeURIComponent(raw.slice(3));
    } else {
      targetId = decodeURIComponent(raw);
    }
    if (targetId && entriesById.has(targetId)) {
      openModal(targetId, null, false);
    }
  }

  /* ---------- Event Wiring ---------- */
  function handleTreeClick(e) {
    const target = e.target instanceof Element ? e.target : null;
    if (!target) return;

    const toggleBtn = target.closest("[data-tree-toggle]");
    if (toggleBtn) {
      const catId = toggleBtn.getAttribute("data-tree-toggle");
      if (state.expandedCats.has(catId)) {
        state.expandedCats.delete(catId);
      } else {
        state.expandedCats.add(catId);
      }
      renderNavigation(entries.filter(passesFacetsAndSearch));
      return;
    }

    const allBtn = target.closest("[data-tree-action='all']");
    if (allBtn) {
      state.scopeCategory = null;
      state.scopeSubfamily = null;
      renderCatalog();
      return;
    }

    const subBtn = target.closest("[data-tree-sub]");
    if (subBtn) {
      const catId = subBtn.getAttribute("data-tree-cat");
      const subId = subBtn.getAttribute("data-tree-sub");
      if (state.scopeCategory === catId && state.scopeSubfamily === subId) {
        state.scopeCategory = null;
        state.scopeSubfamily = null;
      } else {
        state.scopeCategory = catId;
        state.scopeSubfamily = subId;
        state.expandedCats.add(catId);
      }
      renderCatalog();
      return;
    }

    const catBtn = target.closest("[data-tree-cat]");
    if (catBtn) {
      const catId = catBtn.getAttribute("data-tree-cat");
      if (state.scopeCategory === catId && !state.scopeSubfamily) {
        state.scopeCategory = null;
        state.scopeSubfamily = null;
      } else {
        state.scopeCategory = catId;
        state.scopeSubfamily = null;
        state.expandedCats.add(catId);
      }
      renderCatalog();
    }
  }

  function resetAllFilters() {
    state.scopeCategory = null;
    state.scopeSubfamily = null;
    state.geometry = "all";
    state.support = "all";
    state.moduli = "all";
    state.lens = "all";
    state.search = "";
    const searchInput = document.getElementById("orb-search");
    if (searchInput) searchInput.value = "";
    renderCatalog();
  }

  function attachEvents() {
    if (dom.sidebarTree) dom.sidebarTree.addEventListener("click", handleTreeClick);
    if (dom.mobileNav) dom.mobileNav.addEventListener("click", handleTreeClick);
    if (dom.scopeBar) dom.scopeBar.addEventListener("click", handleTreeClick);

    if (dom.filterPanel) {
      dom.filterPanel.addEventListener("click", (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;

        const chip = target.closest(".fchip");
        if (chip) {
          const grp = chip.getAttribute("data-filter-group");
          const val = chip.getAttribute("data-filter-val");
          state[grp] = state[grp] === val && val !== "all" ? "all" : val;
          renderCatalog();
          return;
        }

        const viewBtn = target.closest(".view-btn");
        if (viewBtn) {
          state.view = viewBtn.getAttribute("data-view-mode") || "cards";
          renderCatalog();
          return;
        }

        if (target.closest("#reset-filters-btn")) {
          resetAllFilters();
          return;
        }

        if (target.closest("#copy-subset-btn")) {
          const payload = {
            count: visibleEntries.length,
            entries: visibleEntries.map(cleanEntryForExport)
          };
          copyText(JSON.stringify(payload, null, 2), `${visibleEntries.length} visible orbifolds as JSON`);
          return;
        }

        if (target.closest("#dl-subset-btn")) {
          const payload = {
            count: visibleEntries.length,
            entries: visibleEntries.map(cleanEntryForExport)
          };
          downloadJson(payload, "famous-orbifolds-subset.json");
          showToast(`Downloaded ${visibleEntries.length} orbifolds as JSON`);
        }
      });

      dom.filterPanel.addEventListener("input", (e) => {
        if (e.target && e.target.id === "orb-search") {
          state.search = e.target.value || "";
          renderCatalog();
        }
      });
    }

    if (dom.catalog) {
      dom.catalog.addEventListener("click", (e) => {
        const target = e.target instanceof Element ? e.target : null;
        if (!target) return;
        const resetBtn = target.closest("[data-action='reset-all']");
        if (resetBtn) {
          resetAllFilters();
          return;
        }
        if (target.closest(".card-disclosures, .card-more, .card-even-more")) return;
        const openTrigger = target.closest("[data-open-entry]");
        if (openTrigger) {
          openModal(openTrigger.getAttribute("data-open-entry"), openTrigger, true);
        }
      });

      dom.catalog.addEventListener("keydown", (e) => {
        if (e.key !== "Enter" && e.key !== " ") return;
        const target = e.target instanceof Element ? e.target : null;
        if (!target || target.closest(".card-disclosures, .card-more, .card-even-more")) return;
        const openTrigger = target.closest("[data-open-entry]");
        if (openTrigger) {
          e.preventDefault();
          openModal(openTrigger.getAttribute("data-open-entry"), openTrigger, true);
        }
      });
    }

    if (dom.modal) {
      dom.modal.addEventListener("cancel", (e) => {
        e.preventDefault();
        closeModal();
      });

      dom.modal.addEventListener("click", (e) => {
        if (e.target === dom.modal) {
          closeModal();
          return;
        }
        const target = e.target instanceof Element ? e.target : null;
        const jumpBtn = target ? target.closest("[data-jump-entry]") : null;
        if (jumpBtn) {
          openModal(jumpBtn.getAttribute("data-jump-entry"), null, true);
        }
      });
    }

    document.addEventListener("keydown", (e) => {
      if (!dom.modal || !dom.modal.open) return;
      const activeTag = document.activeElement ? document.activeElement.tagName : "";
      if (activeTag === "INPUT" || activeTag === "TEXTAREA" || activeTag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        stepModal(-1);
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        stepModal(1);
      }
    });

    window.addEventListener("hashchange", syncModalFromHash);

    const themeBtn = document.getElementById("theme-toggle-btn");
    if (themeBtn) {
      themeBtn.addEventListener("click", () => {
        const cur = getThemeMode();
        const next = cur === "auto" ? "dark" : (cur === "dark" ? "light" : "auto");
        applyThemeMode(next);
        updateThemeToggleButton();
      });
    }
    if (darkMql) {
      const onMediaChange = () => updateThemeToggleButton();
      if (typeof darkMql.addEventListener === "function") darkMql.addEventListener("change", onMediaChange);
      else if (typeof darkMql.addListener === "function") darkMql.addListener(onMediaChange);
    }
  }

  /* ---------- Init ---------- */
  renderHero();
  renderFilterPanelStatic();
  attachEvents();
  renderCatalog();
  syncModalFromHash();
})();
