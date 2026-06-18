/* Global Alcohol Consumption — Static Interactive Dashboard */

const DATE_PRESETS = {
  "1990-2000": { start: 1990, end: 2000 },
  "2000-2010": { start: 2000, end: 2010 },
  "2010-2020": { start: 2010, end: 2020 },
  "1990-2020": { start: 1990, end: 2020 },
};

const REGIONS = ["Asia", "Europe", "Americas", "Africa", "Oceania", "Other"];

const PERIOD_LABELS = {
  "1990-2000": "1990–2000",
  "2000-2010": "2000–2010",
  "2010-2020": "2010–2020",
  "1990-2020": "All 1990–2020",
};
const MAP_COLORS = ["#2563eb", "#7c3aed", "#c026d3", "#ec4899", "#f472b6"];
const ALCOHOL_COLORS = { beer: "#3b82f6", wine: "#f472b6", spirits: "#a78bfa", other: "#94a3b8" };
const COMPARISON_COLORS = ["#a78bfa", "#f472b6", "#60a5fa", "#34d399", "#fbbf24"];

const CHART_TOOLTIP = {
  backgroundColor: "rgba(10, 14, 32, 0.98)",
  borderColor: "rgba(167, 139, 250, 0.55)",
  borderWidth: 1,
  titleColor: "#ffffff",
  bodyColor: "#e8edf5",
  padding: 14,
  cornerRadius: 12,
  titleFont: { family: "Inter, system-ui, sans-serif", size: 14, weight: "600" },
  bodyFont: { family: "Inter, system-ui, sans-serif", size: 13 },
};

const CHART_TICK_COLOR = "#e2e8f0";
const CHART_AXIS_TITLE_COLOR = "#d1d9e6";
const CHART_LEGEND_COLOR = "#e8edf5";

const CHART_SCALES = {
  grid: { color: "rgba(255,255,255,0.12)" },
  ticks: { color: CHART_TICK_COLOR, font: { family: "Inter, system-ui, sans-serif", size: 13, weight: "500" } },
};

let countries = [];
let records = [];
let filters = {
  countries: [],
  region: null,
  yearStart: 1990,
  yearEnd: 2020,
  alcoholType: "all",
  consumptionMin: 0,
  consumptionMax: 20,
  searchQuery: "",
};
let datePreset = "1990-2020";
let selectedCountry = null;

let mapInstance = null;
let geoLayer = null;
let geoJsonData = null;
let tileLayerRef = null;
let theme = "dark";
let unreadNotifications = 3;

const charts = {};

// ─── Data layer (ported from src/lib/data.ts) ───────────────────────────────

function isValidCountryCode(code) {
  return /^[A-Z]{3}$/.test(code.trim());
}

function getConsumptionValue(record, type) {
  switch (type) {
    case "beer": return record.beer;
    case "wine": return record.wine;
    case "spirits": return record.spirits;
    case "other": return record.other;
    default: return record.consumption;
  }
}

function getMetric(record, alcoholType) {
  return getConsumptionValue(record, alcoholType);
}

function getFilteredRecords(f) {
  return records.filter((r) => {
    if (!isValidCountryCode(r.code)) return false;
    if (f.countries.length > 0 && !f.countries.includes(r.country)) return false;
    if (f.region && r.region !== f.region) return false;
    if (r.year < f.yearStart || r.year > f.yearEnd) return false;
    const metric = getMetric(r, f.alcoholType);
    if (metric < f.consumptionMin || metric > f.consumptionMax) return false;
    if (f.alcoholType !== "all" && metric <= 0) return false;
    if (f.searchQuery) {
      const q = f.searchQuery.toLowerCase();
      if (
        !r.country.toLowerCase().includes(q) &&
        !r.region.toLowerCase().includes(q) &&
        !r.code.toLowerCase().includes(q)
      ) return false;
    }
    return true;
  });
}

function computeKPIs(filtered, alcoholType = "all") {
  const latestYear = Math.max(...filtered.map((r) => r.year), 0);
  const prevYear = latestYear - 1;
  const latestRecords = filtered.filter((r) => r.year === latestYear);
  const prevRecords = filtered.filter((r) => r.year === prevYear);

  const globalConsumption =
    latestRecords.reduce((s, r) => s + getMetric(r, alcoholType), 0) / (latestRecords.length || 1);
  const prevGlobal =
    prevRecords.reduce((s, r) => s + getMetric(r, alcoholType), 0) / (prevRecords.length || 1);
  const yoyChange = prevGlobal > 0 ? ((globalConsumption - prevGlobal) / prevGlobal) * 100 : 0;

  const sorted = [...latestRecords].sort((a, b) => getMetric(b, alcoholType) - getMetric(a, alcoholType));
  const highest = sorted[0] || { country: "N/A", consumption: 0 };

  const changes = latestRecords
    .map((r) => {
      const prev = prevRecords.find((p) => p.country === r.country);
      if (!prev) return null;
      return { country: r.country, change: getMetric(r, alcoholType) - getMetric(prev, alcoholType) };
    })
    .filter(Boolean);

  const increases = [...changes].sort((a, b) => b.change - a.change);
  const decreases = [...changes].sort((a, b) => a.change - b.change);

  return {
    globalConsumption,
    yoyChange,
    highestCountry: { name: highest.country, value: getMetric(highest, alcoholType) },
    largestIncrease: { name: increases[0]?.country || "N/A", value: increases[0]?.change || 0 },
    largestDecrease: { name: decreases[0]?.country || "N/A", value: decreases[0]?.change || 0 },
  };
}

function getTopCountries(filtered, limit = 10, alcoholType = "all") {
  const latestYear = Math.max(...filtered.map((r) => r.year), 0);
  const latest = filtered.filter((r) => r.year === latestYear);
  return [...latest]
    .sort((a, b) => getMetric(b, alcoholType) - getMetric(a, alcoholType))
    .slice(0, limit)
    .map((r) => ({ country: r.country, value: getMetric(r, alcoholType), code: r.code }));
}

function getRegionalTypeComparison(filtered) {
  const latestYear = Math.max(...filtered.map((r) => r.year), 0);
  return REGIONS.map((region) => {
    const latest = filtered.filter((r) => r.region === region && r.year === latestYear);
    const count = latest.length || 1;
    return {
      region,
      beer: latest.reduce((s, r) => s + r.beer, 0) / count,
      wine: latest.reduce((s, r) => s + r.wine, 0) / count,
      spirits: latest.reduce((s, r) => s + r.spirits, 0) / count,
    };
  });
}

function getTopCountriesTrendComparison(filtered, limit = 5) {
  const top = getTopCountries(filtered, limit, "all");
  const years = [...new Set(filtered.map((r) => r.year))].sort((a, b) => a - b);
  return {
    years,
    countries: top.map((t) => t.country),
    series: top.map((t) => ({
      country: t.country,
      values: years.map((year) => {
        const rec = filtered.find((r) => r.country === t.country && r.year === year);
        return rec ? rec.consumption : 0;
      }),
    })),
  };
}

function getRegionalAverages(filtered, alcoholType = "all") {
  const latestYear = Math.max(...filtered.map((r) => r.year), 0);
  const prevYear = latestYear - 1;
  return REGIONS.map((region) => {
    const latest = filtered.filter((r) => r.region === region && r.year === latestYear);
    const prev = filtered.filter((r) => r.region === region && r.year === prevYear);
    const avg = latest.reduce((s, r) => s + getMetric(r, alcoholType), 0) / (latest.length || 1);
    const prevAvg = prev.reduce((s, r) => s + getMetric(r, alcoholType), 0) / (prev.length || 1);
    return { region, value: avg, change: prevAvg > 0 ? ((avg - prevAvg) / prevAvg) * 100 : 0 };
  });
}

function getTypeEvolution(filtered) {
  const years = [...new Set(filtered.map((r) => r.year))].sort((a, b) => a - b);
  return years.map((year) => {
    const yearData = filtered.filter((r) => r.year === year);
    const count = yearData.length || 1;
    return {
      year,
      beer: yearData.reduce((s, r) => s + r.beer, 0) / count,
      wine: yearData.reduce((s, r) => s + r.wine, 0) / count,
      spirits: yearData.reduce((s, r) => s + r.spirits, 0) / count,
      other: yearData.reduce((s, r) => s + r.other, 0) / count,
    };
  });
}

function getGlobalConsumptionByYear(filtered, alcoholType = "all") {
  const years = [...new Set(filtered.map((r) => r.year))].sort((a, b) => a - b);
  return years.map((year) => {
    const yearData = filtered.filter((r) => r.year === year);
    const value = yearData.reduce((s, r) => s + getMetric(r, alcoholType), 0) / (yearData.length || 1);
    return { year, value };
  });
}

function fitLinearTrend(points) {
  const n = points.length;
  if (n < 2) {
    const only = points[0]?.value ?? 0;
    return { slope: 0, intercept: only, stdError: 0 };
  }
  const meanX = points.reduce((s, p) => s + p.year, 0) / n;
  const meanY = points.reduce((s, p) => s + p.value, 0) / n;
  let num = 0;
  let den = 0;
  for (const p of points) {
    num += (p.year - meanX) * (p.value - meanY);
    den += (p.year - meanX) ** 2;
  }
  const slope = den === 0 ? 0 : num / den;
  const intercept = meanY - slope * meanX;
  const residuals = points.map((p) => p.value - (intercept + slope * p.year));
  const rss = residuals.reduce((s, r) => s + r ** 2, 0);
  const stdError = Math.sqrt(rss / Math.max(1, n - 2));
  return { slope, intercept, stdError };
}

function getPeriodLabel() {
  if (datePreset === "custom") {
    return `${filters.yearStart}–${filters.yearEnd} (custom)`;
  }
  return PERIOD_LABELS[datePreset] || `${filters.yearStart}–${filters.yearEnd}`;
}

function clampYearRange() {
  filters.yearStart = Math.max(1990, Math.min(2020, filters.yearStart));
  filters.yearEnd = Math.max(1990, Math.min(2020, filters.yearEnd));
  if (filters.yearStart > filters.yearEnd) {
    filters.yearStart = filters.yearEnd;
  }
}

function getGlobalForecast(filtered, alcoholType = "all", forecastYears = 10) {
  const historical = getGlobalConsumptionByYear(filtered, alcoholType);
  if (!historical.length) {
    return { points: [], summary: null };
  }
  const fit = fitLinearTrend(historical);
  const predict = (year) => Math.max(0, fit.intercept + fit.slope * year);
  const last = historical[historical.length - 1];
  const endYear = last.year + forecastYears;
  const points = historical.map((p) => ({
    year: p.year,
    actual: p.value,
    forecast: null,
    lower: null,
    upper: null,
  }));
  for (let year = last.year; year <= endYear; year++) {
    const stepsAhead = year - last.year;
    const forecast = predict(year);
    const margin = fit.stdError * (1 + stepsAhead * 0.12) * 1.96;
    if (year === last.year) {
      const bridge = points.find((p) => p.year === year);
      if (bridge) bridge.forecast = forecast;
      continue;
    }
    points.push({
      year,
      actual: null,
      forecast,
      lower: Math.max(0, forecast - margin),
      upper: forecast + margin,
    });
  }
  const endForecastValue = predict(endYear);
  const isReliable = historical.length >= 5;
  return {
    points,
    summary: {
      lastHistoricalYear: last.year,
      lastHistoricalValue: last.value,
      endForecastYear: endYear,
      endForecastValue,
      totalChangePct: last.value > 0 ? ((endForecastValue - last.value) / last.value) * 100 : 0,
      annualTrend: fit.slope,
      historicalYears: historical.length,
      isReliable,
      method: isReliable
        ? "Linear regression on global per-capita trend"
        : "Linear regression (limited history — interpret with caution)",
    },
  };
}

function getTypeBreakdown(filtered) {
  const latestYear = Math.max(...filtered.map((r) => r.year), 0);
  const latest = filtered.filter((r) => r.year === latestYear);
  const count = latest.length || 1;
  return [
    { name: "Beer", value: latest.reduce((s, r) => s + r.beer, 0) / count, color: ALCOHOL_COLORS.beer },
    { name: "Wine", value: latest.reduce((s, r) => s + r.wine, 0) / count, color: ALCOHOL_COLORS.wine },
    { name: "Spirits", value: latest.reduce((s, r) => s + r.spirits, 0) / count, color: ALCOHOL_COLORS.spirits },
    { name: "Other", value: latest.reduce((s, r) => s + r.other, 0) / count, color: ALCOHOL_COLORS.other },
  ];
}

function getCountryHistory(country, filtered) {
  return filtered.filter((r) => r.country === country).sort((a, b) => a.year - b.year);
}

function getCountryMapData(filtered, alcoholType = "all") {
  const latestYear = Math.max(...filtered.map((r) => r.year), 0);
  const map = new Map();
  filtered
    .filter((r) => r.year === latestYear && isValidCountryCode(r.code))
    .forEach((r) => map.set(r.code.trim(), { ...r, displayConsumption: getMetric(r, alcoholType) }));
  return map;
}

function getSparklineData(filtered, metric, countryName, alcoholType = "all") {
  const years = [...new Set(filtered.map((r) => r.year))].sort((a, b) => a - b);
  return years.map((year) => {
    const yearData = filtered.filter((r) => r.year === year);
    if (metric === "country" && countryName) {
      const rec = yearData.find((r) => r.country === countryName);
      return rec ? getMetric(rec, alcoholType) : 0;
    }
    return yearData.reduce((s, r) => s + getMetric(r, alcoholType), 0) / (yearData.length || 1);
  });
}

function generateInsights(filtered) {
  const regional = getRegionalAverages(filtered);
  const topGrowth = [...regional].sort((a, b) => b.change - a.change)[0];
  const typeEvolution = getTypeEvolution(filtered);
  const first = typeEvolution[0];
  const last = typeEvolution[typeEvolution.length - 1];
  const beerChange = first && last ? ((last.beer - first.beer) / (first.beer || 1)) * 100 : 0;
  const wineChange = first && last ? ((last.wine - first.wine) / (first.wine || 1)) * 100 : 0;
  const topCountries = getTopCountries(filtered, 1);

  return [
    {
      id: "1", icon: "🌏", trend: "up",
      title: `${topGrowth?.region || "Asia"} showed highest regional growth`,
      description: `${topGrowth?.region || "Asia"} recorded a ${topGrowth?.change?.toFixed(1) || "0"}% change in per-capita alcohol consumption over the selected period.`,
    },
    {
      id: "2", icon: "🍷", trend: wineChange < 0 ? "down" : "up",
      title: wineChange < 0 ? "Wine consumption declined globally" : "Wine consumption is rising",
      description: `Global wine consumption per capita ${wineChange < 0 ? "decreased" : "increased"} by ${Math.abs(wineChange).toFixed(1)}% across the analyzed timeframe.`,
    },
    {
      id: "3", icon: "🍺", trend: beerChange > 0 ? "up" : "down",
      title: "Beer remains the dominant category",
      description: `Beer accounts for the largest share of global alcohol consumption, with a ${beerChange > 0 ? "positive" : "negative"} trend of ${beerChange.toFixed(1)}%.`,
    },
    {
      id: "4", icon: "🏆", trend: "neutral",
      title: `${topCountries[0]?.country || "Belarus"} leads in consumption`,
      description: `${topCountries[0]?.country || "Belarus"} has the highest per-capita consumption at ${topCountries[0]?.value?.toFixed(2) || "0"} liters of pure alcohol.`,
    },
    {
      id: "5", icon: "📊", trend: "up",
      title: "Emerging markets driving growth",
      description: "Asian and African regions show accelerating consumption patterns, signaling shifting global alcohol market dynamics.",
    },
    {
      id: "6", icon: "⚠️", trend: "neutral",
      title: "Regional disparities remain significant",
      description: "Consumption levels vary by more than 10x between highest and lowest consuming nations, highlighting deep regional inequalities.",
    },
  ];
}

// ─── Geo layer ───────────────────────────────────────────────────────────────

function getGeoCountryCode(properties) {
  const code = properties["ISO3166-1-Alpha-3"] || properties.ISO_A3 || properties.ADM0_A3 || properties.iso_a3;
  if (!code || code === "-99" || code === "NA") return null;
  return code.trim();
}

function getGeoCountryName(properties) {
  return properties.name || properties.NAME || properties.ADMIN || null;
}

function buildCountryLookup(mapData) {
  const byCode = new Map();
  const byName = new Map();
  mapData.forEach((record) => {
    if (isValidCountryCode(record.code)) byCode.set(record.code.trim(), record);
    byName.set(record.country.toLowerCase(), record);
  });
  return { byCode, byName };
}

function findRecordForFeature(properties, lookup) {
  const code = getGeoCountryCode(properties);
  if (code) {
    const byCode = lookup.byCode.get(code);
    if (byCode) return byCode;
  }
  const name = getGeoCountryName(properties);
  if (name) return lookup.byName.get(name.toLowerCase());
  return undefined;
}

// ─── Color helpers ───────────────────────────────────────────────────────────

function lerpColor(a, b, t) {
  const parse = (hex) => {
    const h = hex.replace("#", "");
    return [parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16)];
  };
  const [r1, g1, b1] = parse(a);
  const [r2, g2, b2] = parse(b);
  const r = Math.round(r1 + (r2 - r1) * t);
  const g = Math.round(g1 + (g2 - g1) * t);
  const bl = Math.round(b1 + (b2 - b1) * t);
  return `rgb(${r},${g},${bl})`;
}

function getMapColor(value, max) {
  const stops = MAP_COLORS;
  const t = Math.min(value / max, 1);
  const idx = t * (stops.length - 1);
  const i = Math.floor(idx);
  const frac = idx - i;
  if (i >= stops.length - 1) return stops[stops.length - 1];
  return lerpColor(stops[i], stops[i + 1], frac);
}

function formatPercent(value, decimals = 1) {
  const sign = value > 0 ? "+" : "";
  return `${sign}${value.toFixed(decimals)}%`;
}

// ─── Count-up animation ──────────────────────────────────────────────────────

function animateValue(el, end, decimals, suffix, prefix = "", duration = 1000) {
  const start = 0;
  const startTime = performance.now();
  function tick(now) {
    const progress = Math.min((now - startTime) / duration, 1);
    const eased = 1 - Math.pow(1 - progress, 3);
    const current = start + (end - start) * eased;
    el.textContent = `${prefix}${current.toFixed(decimals)}${suffix}`;
    if (progress < 1) requestAnimationFrame(tick);
  }
  requestAnimationFrame(tick);
}

// ─── Sparkline canvas ────────────────────────────────────────────────────────

function drawSparkline(canvas, data, color) {
  const ctx = canvas.getContext("2d");
  const w = canvas.width = canvas.offsetWidth * 2;
  const h = canvas.height = 80;
  ctx.clearRect(0, 0, w, h);
  if (!data.length) return;
  const max = Math.max(...data, 0.01);
  const min = Math.min(...data, 0);
  const range = max - min || 1;
  const step = w / (data.length - 1 || 1);
  ctx.beginPath();
  ctx.strokeStyle = color;
  ctx.lineWidth = 2;
  data.forEach((v, i) => {
    const x = i * step;
    const y = h - ((v - min) / range) * (h - 10) - 5;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.stroke();
}

// ─── UI helpers ──────────────────────────────────────────────────────────────

function showToast(message) {
  let toast = document.getElementById("app-toast");
  if (!toast) {
    toast = document.createElement("div");
    toast.id = "app-toast";
    toast.className = "toast";
    document.body.appendChild(toast);
  }
  toast.textContent = message;
  toast.classList.add("show");
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => toast.classList.remove("show"), 2800);
}

function scrollToSection(id) {
  document.getElementById(id)?.scrollIntoView({ behavior: "smooth", block: "start" });
}

function closeAllDropdowns() {
  document.getElementById("notifications-dropdown")?.classList.add("hidden");
  document.getElementById("profile-dropdown")?.classList.add("hidden");
}

function positionDropdown(dropdown, anchor) {
  const rect = anchor.getBoundingClientRect();
  const dropdownWidth = Math.min(360, Math.max(280, dropdown.offsetWidth || 280));
  let left = rect.right - dropdownWidth;
  left = Math.max(12, Math.min(left, window.innerWidth - dropdownWidth - 12));

  dropdown.style.position = "fixed";
  dropdown.style.top = `${rect.bottom + 8}px`;
  dropdown.style.left = `${left}px`;
  dropdown.style.right = "auto";
  dropdown.style.bottom = "auto";
  dropdown.style.zIndex = "10050";
}

function filterByCountry(country) {
  if (!country || country === "N/A") return;
  filters.countries = [country];
  selectedCountry = country;
  syncFilterUI();
  renderAll();
  openCountryPanel(country, getFilteredRecords(filters));
  showToast(`Filtered to ${country}`);
}

function applyInsightAction(id, filtered) {
  switch (id) {
    case "1": {
      const regional = getRegionalAverages(filtered);
      const top = [...regional].sort((a, b) => b.change - a.change)[0];
      if (top) {
        filters.region = top.region;
        showToast(`Filtered to ${top.region}`);
      }
      break;
    }
    case "2":
      filters.alcoholType = "wine";
      showToast("Filtered to wine consumption");
      break;
    case "3":
      filters.alcoholType = "beer";
      showToast("Filtered to beer consumption");
      break;
    case "4": {
      const top = getTopCountries(filtered, 1)[0];
      if (top) filterByCountry(top.country);
      return;
    }
    case "5":
      scrollToSection("section-comparison");
      showToast("Opening regional comparison");
      return;
    case "6":
      scrollToSection("section-map");
      showToast("Showing world map");
      return;
    default:
      return;
  }
  syncFilterUI();
  renderAll();
}

function handleKpiAction(action, country) {
  switch (action) {
    case "overview":
      scrollToSection("section-overview");
      showToast("Showing global overview");
      break;
    case "charts":
      scrollToSection("section-charts");
      showToast("Showing trend analytics");
      break;
    case "filter-country":
      filterByCountry(country);
      break;
    default:
      break;
  }
}

function renderNotifications(filtered) {
  const dropdown = document.getElementById("notifications-dropdown");
  if (!dropdown) return;
  const insights = generateInsights(filtered).slice(0, 3);
  dropdown.innerHTML = insights
    .map(
      (ins, i) => `
    <button class="notification-item${i >= unreadNotifications ? " read" : ""}" type="button" data-insight-id="${ins.id}">
      <p class="notification-title">${ins.title}</p>
      <p class="notification-desc">${ins.description}</p>
    </button>`
    )
    .join("");
  const badge = document.getElementById("notifications-badge");
  if (badge) {
    if (unreadNotifications <= 0) badge.classList.add("hidden");
    else {
      badge.classList.remove("hidden");
      badge.textContent = String(unreadNotifications);
    }
  }
}

function toggleTheme() {
  theme = theme === "dark" ? "light" : "dark";
  document.documentElement.classList.toggle("light", theme === "light");
  const btn = document.getElementById("theme-toggle");
  if (btn) btn.textContent = theme === "dark" ? "☾" : "☀";
  if (tileLayerRef) {
    tileLayerRef.setUrl(
      theme === "light"
        ? "https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png"
        : "https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png"
    );
  }
  showToast(`${theme === "dark" ? "Dark" : "Light"} theme enabled`);
}

// ─── Render functions ────────────────────────────────────────────────────────

function renderKPIs(filtered) {
  const kpis = computeKPIs(filtered, filters.alcoholType);
  const sparkGlobal = getSparklineData(filtered, "global", undefined, filters.alcoholType);

  const cards = [
    { title: "Global Alcohol Consumption", value: kpis.globalConsumption, suffix: "L", icon: "G", color: "#8b5cf6", spark: sparkGlobal, sub: "Avg per capita (latest year)", action: "overview" },
    { title: "Year-over-Year Change", value: kpis.yoyChange, isPercent: true, icon: kpis.yoyChange >= 0 ? "↑" : "↓", color: kpis.yoyChange >= 0 ? "#22c55e" : "#ef4444", spark: sparkGlobal, sub: "vs previous year", action: "charts" },
    { title: "Highest Consumption", value: kpis.highestCountry.value, suffix: "L", icon: "★", color: "#ec4899", spark: getSparklineData(filtered, "country", kpis.highestCountry.name, filters.alcoholType), sub: kpis.highestCountry.name, action: "filter-country", country: kpis.highestCountry.name },
    { title: "Largest Increase", value: kpis.largestIncrease.value, suffix: "L", icon: "+", color: "#22c55e", spark: getSparklineData(filtered, "country", kpis.largestIncrease.name, filters.alcoholType), sub: kpis.largestIncrease.name, action: "filter-country", country: kpis.largestIncrease.name },
    { title: "Largest Decrease", value: Math.abs(kpis.largestDecrease.value), suffix: "L", icon: "−", color: "#ef4444", spark: getSparklineData(filtered, "country", kpis.largestDecrease.name, filters.alcoholType), sub: kpis.largestDecrease.name, prefix: "-", action: "filter-country", country: kpis.largestDecrease.name },
  ];

  const container = document.getElementById("kpi-grid");
  container.innerHTML = cards.map((c, i) => `
    <div class="glass-card kpi-card" style="animation-delay:${i * 0.1}s" role="button" tabindex="0"
      data-kpi-action="${c.action}"${c.country ? ` data-kpi-country="${c.country}"` : ""}
      title="Click to ${c.action === "filter-country" ? "view " + c.country : "explore"}">
      <div class="glass-border-animated"></div>
      <div class="sparkles" aria-hidden="true">
        <span class="dot d1"></span><span class="dot d2"></span><span class="dot d3"></span><span class="dot d4"></span>
      </div>
      <div class="kpi-header">
        <div class="kpi-icon" style="background:${c.color}20">${c.icon}</div>
        <span class="kpi-sub">${c.sub}</span>
      </div>
      <p class="kpi-label">${c.title}</p>
      <p class="kpi-value" style="color:${c.isPercent ? c.color : '#fff'}" data-kpi="${i}">—</p>
      <canvas class="kpi-sparkline" data-spark="${i}"></canvas>
    </div>
  `).join("");

  cards.forEach((c, i) => {
    const el = container.querySelector(`[data-kpi="${i}"]`);
    if (c.isPercent) {
      const sign = c.value > 0 ? "+" : c.value < 0 ? "-" : "";
      animateValue(el, Math.abs(c.value), 1, "%", sign);
    } else {
      animateValue(el, c.value, 2, c.suffix, c.prefix || "");
    }
    const canvas = container.querySelector(`[data-spark="${i}"]`);
    drawSparkline(canvas, c.spark, c.color);
  });
}

function renderTopCountries(filtered) {
  const data = getTopCountries(filtered, 10, filters.alcoholType);
  const ctx = document.getElementById("chart-top-countries");
  if (charts.topCountries) charts.topCountries.destroy();

  charts.topCountries = new Chart(ctx, {
    type: "bar",
    data: {
      labels: data.map((d) => d.country),
      datasets: [{
        data: data.map((d) => d.value),
        backgroundColor: data.map((_, i) => `hsla(263, 70%, ${50 + i * 3}%, 0.85)`),
        borderRadius: 6,
        borderSkipped: false,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          backgroundColor: "rgba(7,10,24,0.96)",
          borderColor: "rgba(139,92,246,0.3)",
          borderWidth: 1,
          titleColor: "#fff",
          bodyColor: "#a855f7",
          callbacks: { label: (ctx) => `${ctx.parsed.x.toFixed(2)}L per capita` },
        },
      },
      scales: {
        x: { grid: { color: "rgba(255,255,255,0.05)" }, ticks: { color: "#e8edf5" } },
        y: { grid: { display: false }, ticks: { color: "#e8edf5", font: { size: 13 } } },
      },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const country = data[elements[0].index].country;
        if (filters.countries.includes(country)) {
          filters.countries = [];
          selectedCountry = null;
        } else {
          filters.countries = [country];
          selectedCountry = country;
        }
        renderAll();
        if (selectedCountry) openCountryPanel(selectedCountry, filtered);
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? "pointer" : "default";
      },
    },
  });
}

function renderDonut(filtered) {
  const data = getTypeBreakdown(filtered);
  const ctx = document.getElementById("chart-donut");
  if (charts.donut) charts.donut.destroy();

  charts.donut = new Chart(ctx, {
    type: "doughnut",
    data: {
      labels: data.map((d) => d.name),
      datasets: [{
        data: data.map((d) => d.value),
        backgroundColor: data.map((d) => d.color),
        borderWidth: 0,
        hoverOffset: 12,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      cutout: "65%",
      plugins: {
        legend: { position: "bottom", labels: { color: "#e8edf5", padding: 16 } },
        tooltip: {
          backgroundColor: "rgba(7,10,24,0.96)",
          callbacks: {
            label: (ctx) => {
              const total = ctx.dataset.data.reduce((a, b) => a + b, 0);
              const pct = ((ctx.parsed / total) * 100).toFixed(1);
              return `${ctx.parsed.toFixed(2)}L (${pct}%)`;
            },
          },
        },
      },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const type = data[elements[0].index].name.toLowerCase();
        filters.alcoholType = filters.alcoholType === type ? "all" : type;
        syncFilterUI();
        renderAll();
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? "pointer" : "default";
      },
    },
  });
}

const hiddenLines = new Set();

function renderEvolution(filtered) {
  const data = getTypeEvolution(filtered);
  const ctx = document.getElementById("chart-evolution");
  if (charts.evolution) charts.evolution.destroy();

  const datasets = [
    { key: "beer", label: "Beer", color: ALCOHOL_COLORS.beer },
    { key: "wine", label: "Wine", color: ALCOHOL_COLORS.wine },
    { key: "spirits", label: "Spirits", color: ALCOHOL_COLORS.spirits },
    { key: "other", label: "Other", color: ALCOHOL_COLORS.other },
  ].map((d) => ({
    label: d.label,
    data: data.map((row) => row[d.key]),
    borderColor: d.color,
    backgroundColor: d.color + "33",
    tension: 0.3,
    pointRadius: 3,
    pointHoverRadius: 6,
    hidden: hiddenLines.has(d.key),
  }));

  charts.evolution = new Chart(ctx, {
    type: "line",
    data: { labels: data.map((d) => d.year), datasets },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: { color: "#e8edf5" },
          onClick: (e, item, legend) => {
            const key = ["beer", "wine", "spirits", "other"][item.datasetIndex];
            if (hiddenLines.has(key)) hiddenLines.delete(key);
            else hiddenLines.add(key);
            legend.chart.getDatasetMeta(item.datasetIndex).hidden = !legend.chart.getDatasetMeta(item.datasetIndex).hidden;
            legend.chart.update();
          },
        },
        tooltip: { backgroundColor: "rgba(7,10,24,0.96)" },
      },
      scales: {
        x: { grid: { color: "rgba(255,255,255,0.05)" }, ticks: { color: "#e8edf5" } },
        y: { grid: { color: "rgba(255,255,255,0.05)" }, ticks: { color: "#e8edf5" } },
      },
    },
  });
}

function renderGlobalForecast(filtered) {
  const { points, summary } = getGlobalForecast(filtered, filters.alcoholType, 10);
  const ctx = document.getElementById("chart-global-forecast");
  const statsEl = document.getElementById("forecast-stats");
  if (!ctx || !summary) return;
  if (charts.globalForecast) charts.globalForecast.destroy();

  const labels = points.map((p) => p.year);
  const actual = points.map((p) => p.actual);
  const forecast = points.map((p) => p.forecast);
  const upper = points.map((p) => p.upper);
  const lower = points.map((p) => p.lower);

  if (statsEl) {
    const changeClass = summary.totalChangePct >= 0 ? "trend-up" : "trend-down";
    statsEl.innerHTML = `
      <div class="forecast-stat"><p class="lbl">${summary.lastHistoricalYear} baseline</p><p class="val">${summary.lastHistoricalValue.toFixed(2)}L</p></div>
      <div class="forecast-stat"><p class="lbl">${summary.endForecastYear} projected</p><p class="val accent">${summary.endForecastValue.toFixed(2)}L</p></div>
      <div class="forecast-stat"><p class="lbl">10-yr change</p><p class="val ${changeClass}">${summary.totalChangePct >= 0 ? "+" : ""}${summary.totalChangePct.toFixed(1)}%</p></div>
      <div class="forecast-stat"><p class="lbl">Annual trend</p><p class="val">${summary.annualTrend >= 0 ? "+" : ""}${summary.annualTrend.toFixed(3)}L/yr</p></div>`;
  }

  const titleEl = document.getElementById("forecast-title");
  if (titleEl) {
    titleEl.textContent = `Global Consumption Forecast (${summary.lastHistoricalYear + 1}–${summary.endForecastYear})`;
  }

  const subEl = document.getElementById("forecast-subtitle");
  if (subEl) {
    subEl.textContent = `${summary.method} · per-capita liters · 95% confidence band${
      summary.isReliable ? "" : ` · Only ${summary.historicalYears} year${summary.historicalYears === 1 ? "" : "s"} of history`
    }`;
  }

  charts.globalForecast = new Chart(ctx, {
    type: "line",
    data: {
      labels,
      datasets: [
        {
          label: "Confidence Lower",
          data: lower,
          borderColor: "transparent",
          backgroundColor: "rgba(236, 72, 153, 0.12)",
          fill: false,
          pointRadius: 0,
          spanGaps: true,
          order: 4,
        },
        {
          label: "Confidence Band",
          data: upper,
          borderColor: "transparent",
          backgroundColor: "rgba(236, 72, 153, 0.12)",
          fill: "-1",
          pointRadius: 0,
          spanGaps: true,
          order: 3,
        },
        {
          label: "Historical",
          data: actual,
          borderColor: "#8b5cf6",
          backgroundColor: "rgba(139, 92, 246, 0.1)",
          tension: 0.3,
          pointRadius: 2,
          pointHoverRadius: 5,
          borderWidth: 2.5,
          order: 1,
        },
        {
          label: "Forecast",
          data: forecast,
          borderColor: "#ec4899",
          backgroundColor: "transparent",
          borderDash: [8, 4],
          tension: 0.3,
          pointRadius: 2,
          pointHoverRadius: 5,
          borderWidth: 2.5,
          spanGaps: true,
          order: 0,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          labels: {
            color: "#e8edf5",
            filter: (item) => !item.text.includes("Confidence Lower"),
          },
        },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: {
            label: (ctx) => {
              if (ctx.parsed.y == null) return null;
              if (ctx.dataset.label === "Confidence Lower" || ctx.dataset.label === "Confidence Band") return null;
              return `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(2)}L`;
            },
          },
        },
        annotation: undefined,
      },
      scales: {
        x: {
          ...CHART_SCALES,
          title: { display: true, text: "Year", color: "#d1d9e6", font: { size: 13 } },
        },
        y: {
          ...CHART_SCALES,
          title: { display: true, text: "Liters per capita", color: "#d1d9e6", font: { size: 13 } },
        },
      },
    },
  });
}

function renderRegional(filtered) {
  const data = getRegionalAverages(filtered, filters.alcoholType);
  const ctx = document.getElementById("chart-regional");
  if (charts.regional) charts.regional.destroy();

  charts.regional = new Chart(ctx, {
    type: "bar",
    data: {
      labels: data.map((d) => d.region),
      datasets: [{
        data: data.map((d) => d.change),
        backgroundColor: data.map((d) => (d.change >= 0 ? "#a855f7" : "#ec4899")),
        borderRadius: 6,
      }],
    },
    options: {
      indexAxis: "y",
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: { display: false },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: {
            afterLabel: (ctx) => {
              const d = data[ctx.dataIndex];
              return `${d.value.toFixed(2)}L avg · ${formatPercent(d.change)} YoY`;
            },
          },
        },
      },
      scales: {
        x: { ...CHART_SCALES, ticks: { ...CHART_SCALES.ticks, callback: (v) => v + "%" } },
        y: { grid: { display: false }, ticks: CHART_SCALES.ticks },
      },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const region = data[elements[0].index].region;
        filters.region = filters.region === region ? null : region;
        syncFilterUI();
        renderAll();
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? "pointer" : "default";
      },
    },
  });
}

function renderRegionalTypeComparison(filtered) {
  const data = getRegionalTypeComparison(filtered);
  const ctx = document.getElementById("chart-regional-comparison");
  if (!ctx) return;
  if (charts.regionalComparison) charts.regionalComparison.destroy();

  charts.regionalComparison = new Chart(ctx, {
    type: "bar",
    data: {
      labels: data.map((d) => d.region),
      datasets: [
        {
          label: "Beer",
          data: data.map((d) => d.beer),
          backgroundColor: ALCOHOL_COLORS.beer,
          borderRadius: 4,
        },
        {
          label: "Wine",
          data: data.map((d) => d.wine),
          backgroundColor: ALCOHOL_COLORS.wine,
          borderRadius: 4,
        },
        {
          label: "Spirits",
          data: data.map((d) => d.spirits),
          backgroundColor: ALCOHOL_COLORS.spirits,
          borderRadius: 4,
        },
      ],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: {
        legend: {
          position: "top",
          labels: { color: "#e8edf5", usePointStyle: true, pointStyle: "circle", padding: 16 },
        },
        tooltip: {
          ...CHART_TOOLTIP,
          mode: "index",
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(2)}L`,
          },
        },
      },
      scales: {
        x: { grid: { display: false }, ticks: CHART_SCALES.ticks },
        y: {
          ...CHART_SCALES,
          title: {
            display: true,
            text: "Liters per capita",
            color: "#d1d9e6",
            font: { size: 13 },
          },
        },
      },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const region = data[elements[0].index].region;
        filters.region = filters.region === region ? null : region;
        syncFilterUI();
        renderAll();
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? "pointer" : "default";
      },
    },
  });
}

function renderCountryTrendComparison(filtered) {
  const { years, series } = getTopCountriesTrendComparison(filtered, 5);
  const ctx = document.getElementById("chart-country-comparison");
  if (!ctx) return;
  if (charts.countryComparison) charts.countryComparison.destroy();

  charts.countryComparison = new Chart(ctx, {
    type: "line",
    data: {
      labels: years,
      datasets: series.map((s, i) => ({
        label: s.country,
        data: s.values,
        borderColor: COMPARISON_COLORS[i % COMPARISON_COLORS.length],
        backgroundColor: COMPARISON_COLORS[i % COMPARISON_COLORS.length] + "22",
        tension: 0.35,
        pointRadius: 2,
        pointHoverRadius: 5,
        borderWidth: 2.5,
        fill: false,
      })),
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      interaction: { mode: "index", intersect: false },
      plugins: {
        legend: {
          position: "top",
          labels: { color: "#e8edf5", usePointStyle: true, pointStyle: "circle", padding: 14, font: { size: 13 } },
        },
        tooltip: {
          ...CHART_TOOLTIP,
          callbacks: {
            label: (ctx) => `${ctx.dataset.label}: ${ctx.parsed.y.toFixed(2)}L`,
          },
        },
      },
      scales: {
        x: {
          ...CHART_SCALES,
          title: { display: true, text: "Year", color: "#d1d9e6", font: { size: 13 } },
        },
        y: {
          ...CHART_SCALES,
          title: { display: true, text: "Liters per capita", color: "#d1d9e6", font: { size: 13 } },
        },
      },
      onClick: (_, elements) => {
        if (!elements.length) return;
        const country = series[elements[0].datasetIndex].country;
        if (filters.countries.includes(country)) {
          filters.countries = [];
          selectedCountry = null;
        } else {
          filters.countries = [country];
          selectedCountry = country;
        }
        renderAll();
        if (selectedCountry) openCountryPanel(selectedCountry, filtered);
      },
      onHover: (event, elements) => {
        event.native.target.style.cursor = elements.length ? "pointer" : "default";
      },
    },
  });
}

function renderInsights(filtered) {
  const insights = generateInsights(filtered);
  const trendClass = { up: "trend-up", down: "trend-down", neutral: "trend-neutral" };
  const trendIcon = { up: "↑", down: "↓", neutral: "—" };

  document.getElementById("insights-grid").innerHTML = insights.map((ins) => `
    <div class="glass-card insight-card" role="button" tabindex="0" data-insight-id="${ins.id}"
      title="Click to apply this insight as a filter">
      <div class="insight-inner">
        <div class="insight-icon">${ins.icon}</div>
        <div>
          <div style="display:flex;align-items:center;gap:0.5rem;margin-bottom:0.25rem">
            <h4 class="insight-title">${ins.title}</h4>
            <span class="${trendClass[ins.trend]}">${trendIcon[ins.trend]}</span>
          </div>
          <p class="insight-desc">${ins.description}</p>
        </div>
      </div>
    </div>
  `).join("");
}

function renderMap(filtered) {
  if (!mapInstance || !geoJsonData) return;

  const mapData = getCountryMapData(filtered, filters.alcoholType);
  const lookup = buildCountryLookup(mapData);
  const values = [...mapData.values()].map((r) => r.displayConsumption);
  const maxConsumption = Math.max(...values, 1);

  document.getElementById("map-match-count").textContent =
    `${lookup.byCode.size} countries with data · Click for details`;

  if (geoLayer) mapInstance.removeLayer(geoLayer);

  geoLayer = L.geoJSON(geoJsonData, {
    style: (feature) => {
      const record = findRecordForFeature(feature.properties, lookup);
      const value = record ? record.displayConsumption : 0;
      return {
        fillColor: value > 0 ? getMapColor(value, maxConsumption) : "#1a1a2e",
        weight: 1,
        opacity: 1,
        color: "rgba(139, 92, 246, 0.35)",
        fillOpacity: value > 0 ? 0.82 : 0.25,
      };
    },
    onEachFeature: (feature, layer) => {
      const record = findRecordForFeature(feature.properties, lookup);
      if (!record) return;
      const displayValue = record.displayConsumption;

      layer.bindTooltip(
        `<div style="padding:12px;min-width:180px">
          <p style="font-weight:700;color:#fff;margin-bottom:4px;font-size:13px">${record.country}</p>
          <p style="color:#a855f7;font-weight:600;font-size:12px">${displayValue.toFixed(2)}L per capita</p>
          <div style="margin-top:8px;font-size:13px;color:#e2e8f0;line-height:1.6">
            <p>Beer: ${record.beerPct}%</p>
            <p>Wine: ${record.winePct}%</p>
            <p>Spirits: ${record.spiritsPct}%</p>
          </div>
        </div>`,
        { sticky: true }
      );

      layer.on({
        mouseover: (e) => {
          e.target.setStyle({ weight: 2.5, color: "#d946ef", fillOpacity: 0.95 });
          e.target.bringToFront();
        },
        mouseout: (e) => geoLayer.resetStyle(e.target),
        click: () => {
          selectedCountry = record.country;
          filters.countries = [record.country];
          syncFilterUI();
          renderAll();
          openCountryPanel(record.country, filtered);
        },
      });
    },
  }).addTo(mapInstance);
}

function openCountryPanel(country, filtered) {
  const history = getCountryHistory(country, filtered);
  const latest = history[history.length - 1];
  if (!latest) return;

  const topAll = getTopCountries(filtered, 200, filters.alcoholType);
  const rank = topAll.findIndex((c) => c.country === country) + 1;

  document.getElementById("country-panel-title").textContent = country;
  document.getElementById("country-panel-meta").textContent = `${latest.region} · Rank #${rank}`;
  document.getElementById("country-consumption").textContent = `${latest.consumption.toFixed(2)}L`;
  document.getElementById("country-year").textContent = latest.year;

  const trendCtx = document.getElementById("chart-country-trend");
  if (charts.countryTrend) charts.countryTrend.destroy();
  charts.countryTrend = new Chart(trendCtx, {
    type: "line",
    data: {
      labels: history.map((h) => h.year),
      datasets: [{
        data: history.map((h) => h.consumption),
        borderColor: "#a855f7",
        backgroundColor: "rgba(168,85,247,0.1)",
        fill: true,
        tension: 0.3,
        pointRadius: 2,
      }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#e8edf5", font: { size: 12 } }, grid: { color: "rgba(255,255,255,0.05)" } },
        y: { ticks: { color: "#e8edf5", font: { size: 12 } }, grid: { color: "rgba(255,255,255,0.05)" } },
      },
    },
  });

  const breakdown = [
    { name: "Beer", liters: latest.beer, pct: latest.beerPct, color: ALCOHOL_COLORS.beer },
    { name: "Wine", liters: latest.wine, pct: latest.winePct, color: ALCOHOL_COLORS.wine },
    { name: "Spirits", liters: latest.spirits, pct: latest.spiritsPct, color: ALCOHOL_COLORS.spirits },
    { name: "Other", liters: latest.other, pct: latest.otherPct, color: ALCOHOL_COLORS.other },
  ];

  const breakCtx = document.getElementById("chart-country-breakdown");
  if (charts.countryBreakdown) charts.countryBreakdown.destroy();
  charts.countryBreakdown = new Chart(breakCtx, {
    type: "bar",
    data: {
      labels: breakdown.map((b) => b.name),
      datasets: [{ data: breakdown.map((b) => b.liters), backgroundColor: breakdown.map((b) => b.color), borderRadius: 4 }],
    },
    options: {
      responsive: true,
      maintainAspectRatio: false,
      plugins: { legend: { display: false } },
      scales: {
        x: { ticks: { color: "#e8edf5", font: { size: 12 } }, grid: { display: false } },
        y: { ticks: { color: "#e8edf5", font: { size: 12 } }, grid: { color: "rgba(255,255,255,0.05)" } },
      },
    },
  });

  document.getElementById("country-history-body").innerHTML = [...history].reverse().map((r) => `
    <tr>
      <td>${r.year}</td>
      <td style="text-align:right;color:#a855f7">${r.consumption.toFixed(2)}</td>
      <td style="text-align:right;color:#e8edf5">${r.beer.toFixed(2)}</td>
      <td style="text-align:right;color:#e8edf5">${r.wine.toFixed(2)}</td>
      <td style="text-align:right;color:#e8edf5">${r.spirits.toFixed(2)}</td>
    </tr>
  `).join("");

  document.getElementById("country-overlay").classList.add("open");
  document.getElementById("country-panel").classList.add("open");
}

function closeCountryPanel() {
  document.getElementById("country-overlay").classList.remove("open");
  document.getElementById("country-panel").classList.remove("open");
}

// ─── Map init ────────────────────────────────────────────────────────────────

async function initMap() {
  const loading = document.getElementById("map-loading");
  loading.classList.remove("hidden");

  mapInstance = L.map("world-map", {
    center: [25, 10],
    zoom: 2,
    minZoom: 2,
    maxZoom: 7,
    zoomControl: true,
    attributionControl: false,
    worldCopyJump: true,
    preferCanvas: true,
  });

  tileLayerRef = L.tileLayer("https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png", {
    subdomains: "abcd",
    maxZoom: 19,
  }).addTo(mapInstance);

  try {
    if (!geoJsonData) {
      const res = await fetch("countries.geojson");
      if (!res.ok) throw new Error(`Map data unavailable (${res.status})`);
      geoJsonData = await res.json();
    }
    loading.classList.add("hidden");
    setTimeout(() => mapInstance.invalidateSize(), 100);
    renderMap(getFilteredRecords(filters));
  } catch (err) {
    loading.innerHTML = `<span style="color:#f87171">Map failed to load: ${err.message}</span>`;
  }
}

// ─── Filter UI sync ──────────────────────────────────────────────────────────

function syncFilterUI() {
  document.getElementById("search-input").value = filters.searchQuery;
  document.getElementById("filter-country").value = filters.countries[0] || "";
  document.getElementById("filter-region").value = filters.region || "";
  document.getElementById("filter-alcohol").value = filters.alcoholType;
  document.getElementById("filter-year-start").value = filters.yearStart;
  document.getElementById("filter-year-end").value = filters.yearEnd;
  document.getElementById("filter-consumption-min").value = filters.consumptionMin;
  document.getElementById("filter-consumption-max").value = filters.consumptionMax;
  document.getElementById("year-start-label").textContent = filters.yearStart;
  document.getElementById("year-end-label").textContent = filters.yearEnd;
  document.getElementById("consumption-min-label").textContent = filters.consumptionMin;
  document.getElementById("consumption-max-label").textContent = filters.consumptionMax;

  document.querySelectorAll(".date-preset").forEach((btn) => {
    btn.classList.toggle("active", btn.dataset.preset === datePreset);
  });
}

function populateCountrySelect() {
  const select = document.getElementById("filter-country");
  const valid = countries.filter((c) => isValidCountryCode(c.code)).sort((a, b) => a.name.localeCompare(b.name));
  select.innerHTML = '<option value="">All Countries</option>' +
    valid.map((c) => `<option value="${c.name}">${c.name}</option>`).join("");
}

function resetFilters() {
  filters = {
    countries: [],
    region: null,
    yearStart: 1990,
    yearEnd: 2020,
    alcoholType: "all",
    consumptionMin: 0,
    consumptionMax: 20,
    searchQuery: "",
  };
  datePreset = "1990-2020";
  selectedCountry = null;
  closeCountryPanel();
  syncFilterUI();
  renderAll();
}

// ─── Main render ─────────────────────────────────────────────────────────────

function renderExecutiveHero(filtered) {
  const activeCountries = new Set(filtered.map((r) => r.country)).size;
  const totalCountries = countries.filter((c) => isValidCountryCode(c.code)).length;

  const yearEl = document.getElementById("hero-year-range");
  const countryEl = document.getElementById("hero-country-count");
  const totalEl = document.getElementById("hero-total-countries");
  const recordsEl = document.getElementById("hero-record-count");

  if (yearEl) yearEl.textContent = getPeriodLabel();
  if (countryEl) countryEl.textContent = activeCountries.toLocaleString();
  if (totalEl) totalEl.textContent = `${totalCountries} markets`;
  if (recordsEl) recordsEl.textContent = filtered.length.toLocaleString();
}

function renderAll() {
  const filtered = getFilteredRecords(filters);
  renderExecutiveHero(filtered);
  renderKPIs(filtered);
  renderMap(filtered);
  renderTopCountries(filtered);
  renderDonut(filtered);
  renderEvolution(filtered);
  renderGlobalForecast(filtered);
  renderRegional(filtered);
  renderRegionalTypeComparison(filtered);
  renderCountryTrendComparison(filtered);
  renderInsights(filtered);
  renderNotifications(filtered);
}

function applyDatePreset(preset) {
  if (!DATE_PRESETS[preset]) return;
  datePreset = preset;
  const range = DATE_PRESETS[preset];
  filters.yearStart = range.start;
  filters.yearEnd = range.end;
  syncFilterUI();
  renderAll();
  showToast(`Showing data for ${range.start}–${range.end}`);
}

function resetDateRangeToFull() {
  applyDatePreset("1990-2020");
}

function zoomToCountryOnMap(country) {
  if (!mapInstance || !geoLayer || !country) return;
  const filtered = getFilteredRecords(filters);
  const lookup = buildCountryLookup(getCountryMapData(filtered, filters.alcoholType));
  let targetLayer = null;

  geoLayer.eachLayer((layer) => {
    if (targetLayer || !layer.feature) return;
    const record = findRecordForFeature(layer.feature.properties, lookup);
    if (record && record.country === country) targetLayer = layer;
  });

  scrollToSection("section-map");
  if (targetLayer) {
    mapInstance.fitBounds(targetLayer.getBounds(), { maxZoom: 5, padding: [48, 48] });
    targetLayer.setStyle({ weight: 2.5, color: "#d946ef", fillOpacity: 0.95 });
    setTimeout(() => {
      if (geoLayer && targetLayer) geoLayer.resetStyle(targetLayer);
    }, 2200);
    showToast(`Showing ${country} on map`);
  } else {
    showToast("Country not found on map");
  }
}

function closeFilterPanel() {
  document.getElementById("filter-overlay")?.classList.remove("open");
  document.getElementById("filter-panel")?.classList.remove("open");
}

function toggleFilterPanel() {
  const panel = document.getElementById("filter-panel");
  if (panel?.classList.contains("open")) closeFilterPanel();
  else {
    document.getElementById("filter-overlay")?.classList.add("open");
    panel?.classList.add("open");
  }
}

function handleProfileAction(action) {
  closeAllDropdowns();
  switch (action) {
    case "reset":
      resetFilters();
      showToast("All filters reset");
      break;
    case "comparison":
      scrollToSection("section-comparison");
      showToast("Opened comparison charts");
      break;
    case "insights":
      scrollToSection("section-insights");
      showToast("Showing insights");
      break;
    case "export-json":
      if (window.DevToolsExport?.downloadJson) {
        window.DevToolsExport.downloadJson();
        showToast("JSON export started");
      } else showToast("Export not ready yet");
      break;
    case "export-html":
      if (window.DevToolsExport?.downloadHtml) {
        window.DevToolsExport.downloadHtml().then(() => showToast("HTML download started")).catch((err) => showToast(err.message));
      } else showToast("Export not ready yet");
      break;
    default:
      break;
  }
}

// ─── Event bindings ──────────────────────────────────────────────────────────

function bindEvents() {
  document.getElementById("search-input").addEventListener("input", (e) => {
    filters.searchQuery = e.target.value;
    renderAll();
  });

  document.querySelectorAll(".date-preset").forEach((btn) => {
    btn.addEventListener("click", () => applyDatePreset(btn.dataset.preset));
  });

  document.getElementById("filter-toggle").addEventListener("click", toggleFilterPanel);

  document.getElementById("filter-close").addEventListener("click", closeFilterPanel);
  document.getElementById("filter-overlay").addEventListener("click", closeFilterPanel);
  document.getElementById("filter-reset").addEventListener("click", resetFilters);
  document.getElementById("filter-apply")?.addEventListener("click", () => {
    syncFilterUI();
    renderAll();
    closeFilterPanel();
    showToast("Filters applied");
  });

  document.getElementById("theme-toggle")?.addEventListener("click", toggleTheme);

  document.getElementById("live-badge-btn")?.addEventListener("click", () => {
    scrollToSection("section-map");
    showToast("Showing world map");
  });

  document.getElementById("notifications-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const dropdown = document.getElementById("notifications-dropdown");
    const profile = document.getElementById("profile-dropdown");
    if (!dropdown) return;
    const willOpen = dropdown.classList.contains("hidden");
    closeAllDropdowns();
    if (willOpen) {
      dropdown.classList.remove("hidden");
      positionDropdown(dropdown, e.currentTarget);
    }
    profile?.classList.add("hidden");
  });

  document.getElementById("profile-btn")?.addEventListener("click", (e) => {
    e.stopPropagation();
    const dropdown = document.getElementById("profile-dropdown");
    const notifications = document.getElementById("notifications-dropdown");
    if (!dropdown) return;
    const willOpen = dropdown.classList.contains("hidden");
    closeAllDropdowns();
    if (willOpen) {
      dropdown.classList.remove("hidden");
      positionDropdown(dropdown, e.currentTarget);
    }
    notifications?.classList.add("hidden");
  });

  document.getElementById("profile-dropdown")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-profile-action]");
    if (btn) handleProfileAction(btn.dataset.profileAction);
  });

  document.getElementById("notifications-dropdown")?.addEventListener("click", (e) => {
    const btn = e.target.closest("[data-insight-id]");
    if (!btn) return;
    applyInsightAction(btn.dataset.insightId, getFilteredRecords(filters));
    unreadNotifications = Math.max(0, unreadNotifications - 1);
    renderNotifications(getFilteredRecords(filters));
    closeAllDropdowns();
  });

  document.getElementById("kpi-grid")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-kpi-action]");
    if (!card) return;
    handleKpiAction(card.dataset.kpiAction, card.dataset.kpiCountry);
  });
  document.getElementById("kpi-grid")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target.closest("[data-kpi-action]");
    if (!card) return;
    e.preventDefault();
    handleKpiAction(card.dataset.kpiAction, card.dataset.kpiCountry);
  });

  document.getElementById("insights-grid")?.addEventListener("click", (e) => {
    const card = e.target.closest("[data-insight-id]");
    if (!card) return;
    applyInsightAction(card.dataset.insightId, getFilteredRecords(filters));
  });
  document.getElementById("insights-grid")?.addEventListener("keydown", (e) => {
    if (e.key !== "Enter" && e.key !== " ") return;
    const card = e.target.closest("[data-insight-id]");
    if (!card) return;
    e.preventDefault();
    applyInsightAction(card.dataset.insightId, getFilteredRecords(filters));
  });

  document.getElementById("country-map-btn")?.addEventListener("click", () => {
    if (selectedCountry) zoomToCountryOnMap(selectedCountry);
  });
  document.getElementById("country-compare-btn")?.addEventListener("click", () => {
    closeCountryPanel();
    scrollToSection("section-comparison");
    showToast("Opened comparison charts");
  });
  document.getElementById("country-clear-btn")?.addEventListener("click", () => {
    filters.countries = [];
    selectedCountry = null;
    closeCountryPanel();
    syncFilterUI();
    renderAll();
    showToast("Country filter cleared");
  });

  document.addEventListener("click", (e) => {
    if (
      !e.target.closest("#notifications-btn") &&
      !e.target.closest("#notifications-dropdown") &&
      !e.target.closest("#profile-btn") &&
      !e.target.closest("#profile-dropdown")
    ) {
      closeAllDropdowns();
    }
  });

  document.getElementById("filter-country").addEventListener("change", (e) => {
    filters.countries = e.target.value ? [e.target.value] : [];
    selectedCountry = e.target.value || null;
    renderAll();
  });

  document.getElementById("filter-region").addEventListener("change", (e) => {
    filters.region = e.target.value || null;
    renderAll();
  });

  document.getElementById("filter-alcohol").addEventListener("change", (e) => {
    filters.alcoholType = e.target.value;
    renderAll();
  });

  document.getElementById("filter-year-start").addEventListener("input", (e) => {
    filters.yearStart = +e.target.value;
    datePreset = "custom";
    clampYearRange();
    syncFilterUI();
    renderAll();
  });

  document.getElementById("filter-year-end").addEventListener("input", (e) => {
    filters.yearEnd = +e.target.value;
    datePreset = "custom";
    clampYearRange();
    syncFilterUI();
    renderAll();
  });

  document.getElementById("filter-consumption-min").addEventListener("input", (e) => {
    filters.consumptionMin = +e.target.value;
    document.getElementById("consumption-min-label").textContent = filters.consumptionMin;
    renderAll();
  });

  document.getElementById("filter-consumption-max").addEventListener("input", (e) => {
    filters.consumptionMax = +e.target.value;
    document.getElementById("consumption-max-label").textContent = filters.consumptionMax;
    renderAll();
  });

  document.getElementById("country-close").addEventListener("click", () => {
    closeCountryPanel();
    filters.countries = [];
    selectedCountry = null;
    syncFilterUI();
    renderAll();
  });
  document.getElementById("country-overlay").addEventListener("click", () => {
    closeCountryPanel();
    filters.countries = [];
    selectedCountry = null;
    syncFilterUI();
    renderAll();
  });

  // Sidebar navigation
  document.querySelectorAll(".sidebar-item").forEach((btn) => {
    btn.addEventListener("click", () => {
      const section = btn.dataset.section;
      document.querySelectorAll(".sidebar-item").forEach((b) => b.classList.remove("active"));
      btn.classList.add("active");
      document.getElementById(section)?.scrollIntoView({ behavior: "smooth" });
      document.getElementById("sidebar").classList.remove("open");
    });
  });

  // Mobile menu
  document.getElementById("menu-btn").addEventListener("click", () => {
    document.getElementById("sidebar").classList.add("open");
    document.getElementById("sidebar-overlay").classList.add("open");
  });
  document.getElementById("sidebar-close").addEventListener("click", closeSidebar);
  document.getElementById("sidebar-overlay").addEventListener("click", closeSidebar);

  function closeSidebar() {
    document.getElementById("sidebar").classList.remove("open");
    document.getElementById("sidebar-overlay").classList.remove("open");
  }

  // Scroll spy for sidebar
  const sections = ["section-overview", "section-map", "section-charts", "section-forecast", "section-comparison", "section-insights"];
  const observer = new IntersectionObserver(
    (entries) => {
      entries.forEach((entry) => {
        if (entry.isIntersecting) {
          document.querySelectorAll(".sidebar-item").forEach((b) => {
            b.classList.toggle("active", b.dataset.section === entry.target.id);
          });
        }
      });
    },
    { rootMargin: "-20% 0px -60% 0px" }
  );
  sections.forEach((id) => {
    const el = document.getElementById(id);
    if (el) observer.observe(el);
  });
}

// ─── Bootstrap ───────────────────────────────────────────────────────────────

async function init() {
  try {
    const embedded = window.__EMBEDDED_DASHBOARD__;
    if (embedded) {
      countries = embedded.countries || [];
      records = embedded.records || [];
      geoJsonData = embedded.geoJson || null;
      if (embedded.filters) {
        filters = { ...filters, ...embedded.filters };
      }
      if (embedded.datePreset) {
        datePreset = embedded.datePreset;
      }
    } else {
      const res = await fetch("data/consumption.json");
      if (!res.ok) throw new Error("Failed to load consumption data");
      const data = await res.json();
      countries = data.countries;
      records = data.records;
    }
    populateCountrySelect();
    bindEvents();
    syncFilterUI();
    renderAll();
    await initMap();
  } catch (err) {
    document.getElementById("kpi-grid").innerHTML =
      `<div class="glass-card" style="grid-column:1/-1;color:#f87171">Failed to load data: ${err.message}. Run via a local server: npm run serve:static</div>`;
  }
}

window.DashboardAPI = {
  getFilters: () => ({ ...filters }),
  getDatePreset: () => datePreset,
  getSelectedCountry: () => selectedCountry,
  getRecords: () => records,
  getCountries: () => countries,
  getGeoJson: () => geoJsonData,
  getFilteredRecords: () => getFilteredRecords(filters),
  computeKPIs: () => computeKPIs(getFilteredRecords(filters), filters.alcoholType),
  getTopCountries: (limit = 10) =>
    getTopCountries(getFilteredRecords(filters), limit, filters.alcoholType),
  getRegionalTypeComparison: () => getRegionalTypeComparison(getFilteredRecords(filters)),
  getTopCountriesTrendComparison: (limit = 5) =>
    getTopCountriesTrendComparison(getFilteredRecords(filters), limit),
  getGlobalForecast: () => getGlobalForecast(getFilteredRecords(filters), filters.alcoholType, 10),
  generateInsights: () => generateInsights(getFilteredRecords(filters)),
};

document.addEventListener("DOMContentLoaded", init);
