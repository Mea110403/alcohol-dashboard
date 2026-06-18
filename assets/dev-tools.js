/* Developer tools — HTML / JSON / screenshot export */

(function () {
  const HTML2CANVAS_CDN =
    "https://cdn.jsdelivr.net/npm/html2canvas@1.4.1/dist/html2canvas.min.js";

  let html2canvasLoaded = false;

  function downloadBlob(blob, filename) {
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
  }

  function getApi() {
    if (!window.DashboardAPI) {
      throw new Error("Dashboard not ready yet");
    }
    return window.DashboardAPI;
  }

  async function buildHtmlExport() {
    const [cssText, jsText] = await Promise.all([
      fetch("assets/dashboard.css").then((r) => r.text()),
      fetch("assets/dashboard.js").then((r) => r.text()),
    ]);

    const api = getApi();
    const embedded = {
      countries: api.getCountries(),
      records: api.getRecords(),
      geoJson: api.getGeoJson(),
      filters: api.getFilters(),
      datePreset: api.getDatePreset(),
    };

    const doc = new DOMParser().parseFromString(
      "<!DOCTYPE html>" + document.documentElement.outerHTML,
      "text/html"
    );

    ["dev-tools-btn", "dev-tools-menu", "dev-tools-modal", "dev-tools-modal-overlay"].forEach(
      (id) => doc.getElementById(id)?.remove()
    );

    const cssLink = doc.querySelector('link[href="assets/dashboard.css"]');
    if (cssLink) {
      const style = doc.createElement("style");
      style.textContent = cssText;
      cssLink.replaceWith(style);
    }

    doc.querySelector('script[src="assets/dev-tools.js"]')?.remove();

    const dashScript = doc.querySelector('script[src="assets/dashboard.js"]');
    if (dashScript) {
      const embeddedScript = doc.createElement("script");
      embeddedScript.textContent =
        "window.__EMBEDDED_DASHBOARD__=" + JSON.stringify(embedded) + ";";

      const mainScript = doc.createElement("script");
      mainScript.textContent = jsText;

      dashScript.replaceWith(embeddedScript, mainScript);
    }

    return "<!DOCTYPE html>\n" + doc.documentElement.outerHTML;
  }

  async function downloadHtml() {
    const html = await buildHtmlExport();
    downloadBlob(new Blob([html], { type: "text/html;charset=utf-8" }), "dashboard.html");
  }

  function buildJsonExport() {
    const api = getApi();
    const filtered = api.getFilteredRecords();
    return {
      exportedAt: new Date().toISOString(),
      url: location.href,
      filters: api.getFilters(),
      datePreset: api.getDatePreset(),
      selectedCountry: api.getSelectedCountry(),
      kpis: api.computeKPIs(),
      topCountries: api.getTopCountries(10),
      regionalComparison: api.getRegionalTypeComparison(),
      countryTrendComparison: api.getTopCountriesTrendComparison(5),
      insights: api.generateInsights(),
      recordCount: filtered.length,
    };
  }

  function downloadJson() {
    const data = buildJsonExport();
    downloadBlob(
      new Blob([JSON.stringify(data, null, 2)], { type: "application/json" }),
      "dashboard-export.json"
    );
  }

  async function loadHtml2Canvas() {
    if (html2canvasLoaded && window.html2canvas) return window.html2canvas;
    await new Promise((resolve, reject) => {
      const script = document.createElement("script");
      script.src = HTML2CANVAS_CDN;
      script.onload = resolve;
      script.onerror = () => reject(new Error("Failed to load html2canvas"));
      document.head.appendChild(script);
    });
    html2canvasLoaded = true;
    return window.html2canvas;
  }

  async function captureScreenshot() {
    const html2canvas = await loadHtml2Canvas();
    const target = document.querySelector(".app");
    if (!target) throw new Error("Dashboard container not found");

    // Leaflet tiles and Chart.js canvases may render partially in html2canvas
    const canvas = await html2canvas(target, {
      backgroundColor: "#050816",
      scale: 2,
      useCORS: true,
      logging: false,
      ignoreElements: (el) =>
        el.id === "dev-tools-btn" ||
        el.id === "dev-tools-menu" ||
        el.classList?.contains("dev-tools-modal-overlay") ||
        el.classList?.contains("dev-tools-modal"),
    });

    canvas.toBlob((blob) => {
      if (blob) downloadBlob(blob, "dashboard-screenshot.png");
    }, "image/png");
  }

  function openSourceModal(html) {
    const overlay = document.getElementById("dev-tools-modal-overlay");
    const modal = document.getElementById("dev-tools-modal");
    const pre = document.getElementById("dev-tools-source-pre");
    pre.textContent = html;
    overlay.classList.add("open");
    modal.classList.add("open");
  }

  function closeSourceModal() {
    document.getElementById("dev-tools-modal-overlay").classList.remove("open");
    document.getElementById("dev-tools-modal").classList.remove("open");
  }

  function openMenu(x, y) {
    const menu = document.getElementById("dev-tools-menu");
    menu.style.left = x + "px";
    menu.style.top = y + "px";
    menu.classList.add("open");
  }

  function closeMenu() {
    document.getElementById("dev-tools-menu").classList.remove("open");
  }

  function bindDevTools() {
    const btn = document.getElementById("dev-tools-btn");
    const menu = document.getElementById("dev-tools-menu");

    btn.addEventListener("click", (e) => {
      e.preventDefault();
      closeMenu();
      downloadHtml().catch((err) => alert("Export failed: " + err.message));
    });

    btn.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      openMenu(e.clientX, e.clientY);
    });

    menu.querySelector('[data-action="download-html"]').addEventListener("click", () => {
      closeMenu();
      downloadHtml().catch((err) => alert("Export failed: " + err.message));
    });

    menu.querySelector('[data-action="view-source"]').addEventListener("click", () => {
      closeMenu();
      buildHtmlExport()
        .then(openSourceModal)
        .catch((err) => alert("Export failed: " + err.message));
    });

    menu.querySelector('[data-action="export-json"]').addEventListener("click", () => {
      closeMenu();
      try {
        downloadJson();
      } catch (err) {
        alert("Export failed: " + err.message);
      }
    });

    menu.querySelector('[data-action="export-png"]').addEventListener("click", () => {
      closeMenu();
      captureScreenshot().catch((err) => alert("Screenshot failed: " + err.message));
    });

    document.getElementById("dev-tools-modal-close").addEventListener("click", closeSourceModal);
    document.getElementById("dev-tools-modal-overlay").addEventListener("click", closeSourceModal);

    document.addEventListener("click", (e) => {
      if (!menu.contains(e.target) && e.target !== btn && !btn.contains(e.target)) {
        closeMenu();
      }
    });

    document.addEventListener("keydown", (e) => {
      if (e.key === "Escape") {
        closeMenu();
        closeSourceModal();
      }
    });
  }

  if (document.readyState === "loading") {
    document.addEventListener("DOMContentLoaded", bindDevTools);
  } else {
    bindDevTools();
  }

  window.DevToolsExport = {
    downloadHtml,
    downloadJson,
    captureScreenshot,
    buildJsonExport,
    buildHtmlExport,
  };
})();
