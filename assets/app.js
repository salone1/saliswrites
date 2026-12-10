function qs(selector, context = document) {
  return context.querySelector(selector);
}

const config = window.SAWRITES_CONFIG || {};
const BRAND = "Salis Writes";
const SITE_VERSION = "20261211b";
const WRITINGS_CACHE_KEY = "salisWrites.publicWritings.v2";
const WRITINGS_CACHE_TTL = 300000;
const VISITOR_ID_KEY = "salisWrites.visitorId";
const types = ["poem", "ghazal", "couplet", "nazm", "book", "quote", "article", "other"];
let pendingWritingsRequest = null;
let currentVisitorId = "";
let currentWritingId = "";
let engagementPollTimer = null;
const Icons = {
  instagram: `<svg class="icon" viewBox="0 0 24 24" fill="none"><rect x="2" y="2" width="20" height="20" rx="5" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="6" r="1.5" fill="currentColor"/></svg>`,
  x: `<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M4 4 L20 20 M20 4 L4 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  telegram: `<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M3 12l18-7-5 16-5-6-4 3 2-6z" stroke="currentColor" stroke-width="2"/></svg>`,
  share: `<svg class="icon" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="12" r="2" fill="currentColor"/><circle cx="18" cy="6" r="2" fill="currentColor"/><circle cx="18" cy="18" r="2" fill="currentColor"/><path d="M8 12l8-6M8 12l8 6" stroke="currentColor" stroke-width="2"/></svg>`,
  link: `<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M10 13a5 5 0 017 0l2 2a5 5 0 01-7 7l-2-2M14 11a5 5 0 00-7 0l-2 2a5 5 0 007 7l2-2" stroke="currentColor" stroke-width="2"/></svg>`
};

function siteUrl(path) {
  const root = document.body && document.body.dataset.page === "admin" ? "../" : "./";
  const url = new URL(path, new URL(root, location.href));
  url.searchParams.set("v", SITE_VERSION);
  return url.href;
}

function normalizeType(type) {
  return type === "books" ? "book" : type;
}

function displayTitle(item) {
  if (item.title) return item.title;
  return normalizeType(item.type) === "ghazal" ? "Untitled Ghazal" : "Untitled writing";
}

function formatPublishedDate(value) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value || "";
  return new Intl.DateTimeFormat(undefined, { year: "numeric", month: "short", day: "numeric" }).format(date);
}

function newestFirst(items) {
  return items.slice().sort((a, b) => {
    const aDate = Date.parse(a.createdAt || "") || 0;
    const bDate = Date.parse(b.createdAt || "") || 0;
    if (aDate !== bDate) return bDate - aDate;
    return (Date.parse(b.updatedAt || "") || 0) - (Date.parse(a.updatedAt || "") || 0);
  });
}

function requestWritings() {
  if (pendingWritingsRequest) return pendingWritingsRequest;
  if (!config.apiUrl) return Promise.reject(new Error("Google Sheets is not connected yet. See README.md for setup."));

  pendingWritingsRequest = new Promise((resolve, reject) => {
    const callback = `salisWritesCallback${Date.now()}${Math.floor(Math.random() * 100000)}`;
    const script = document.createElement("script");
    let completed = false;
    const timeout = setTimeout(() => finish(new Error("Timed out while loading writings.")), 15000);
    function finish(error, data) {
      if (completed) return;
      completed = true;
      clearTimeout(timeout);
      delete window[callback];
      script.remove();
      pendingWritingsRequest = null;
      if (error) reject(error);
      else if (data && data.error) reject(new Error(data.error));
      else {
        const items = newestFirst(Array.isArray(data) ? data : []);
        try {
          localStorage.setItem(WRITINGS_CACHE_KEY, JSON.stringify({ savedAt: Date.now(), items }));
        } catch (cacheError) {
          console.warn("Could not cache public writings in this browser.", cacheError);
        }
        resolve(items);
      }
    }
    window[callback] = data => finish(null, data);
    script.onerror = () => finish(new Error("Could not reach the Google Sheets service."));
    script.src = `${config.apiUrl}${config.apiUrl.includes("?") ? "&" : "?"}callback=${callback}&_=${Date.now()}`;
    document.head.appendChild(script);
  });
  return pendingWritingsRequest;
}

function getVisitorId() {
  try {
    const stored = localStorage.getItem(VISITOR_ID_KEY);
    if (stored && /^[A-Za-z0-9_-]{20,100}$/.test(stored)) return stored;
    const id = window.crypto && typeof window.crypto.randomUUID === "function"
      ? window.crypto.randomUUID()
      : `visitor-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
    localStorage.setItem(VISITOR_ID_KEY, id);
    return id;
  } catch (error) {
    console.warn("Could not save an anonymous visitor ID in this browser.", error);
    return `visitor-${Date.now()}-${Math.random().toString(36).slice(2, 14)}`;
  }
}

function requestEngagementStats(writingId, visitorId) {
  if (!config.apiUrl) return Promise.reject(new Error("Google Sheets is not connected yet."));
  return new Promise((resolve, reject) => {
    const callback = `salisWritesStats${Date.now()}${Math.floor(Math.random() * 100000)}`;
    const script = document.createElement("script");
    const url = new URL(config.apiUrl);
    url.searchParams.set("action", "stats");
    url.searchParams.set("id", writingId || "");
    url.searchParams.set("visitorId", visitorId);
    url.searchParams.set("callback", callback);
    url.searchParams.set("_", String(Date.now()));
    let completed = false;
    const timeout = setTimeout(() => finish(new Error("Timed out while loading engagement counts.")), 12000);
    function finish(error, data) {
      if (completed) return;
      completed = true;
      clearTimeout(timeout);
      delete window[callback];
      script.remove();
      if (error) reject(error);
      else if (data && data.error) reject(new Error(data.error));
      else if (!data || !Number.isFinite(Number(data.visitors)) || !Number.isFinite(Number(data.likes))) {
        reject(new Error("The engagement service returned invalid counts."));
      } else resolve(data);
    }
    window[callback] = data => finish(null, data);
    script.onerror = () => finish(new Error("Could not reach the engagement service."));
    script.src = url.href;
    document.head.appendChild(script);
  });
}

const API = {
  load(options = {}) {
    if (!config.apiUrl) return Promise.reject(new Error("Google Sheets is not connected yet. See README.md for setup."));
    let cached = null;
    try {
      cached = JSON.parse(localStorage.getItem(WRITINGS_CACHE_KEY) || "null");
    } catch (error) {
      console.warn("Could not read the public writings cache.", error);
    }
    if (cached && Number.isFinite(cached.savedAt) && Array.isArray(cached.items) && !options.force) {
      if (Date.now() - cached.savedAt >= WRITINGS_CACHE_TTL) {
        requestWritings().then(items => {
          if (options.onRefresh) options.onRefresh(items);
        }).catch(error => console.warn("Could not refresh cached public writings.", error));
      }
      return Promise.resolve(newestFirst(cached.items));
    }
    return requestWritings();
  },

  invalidate() {
    try {
      localStorage.removeItem(WRITINGS_CACHE_KEY);
    } catch (error) {
      console.warn("Could not clear the public writings cache.", error);
    }
  },

  engagement(payload) {
    return this.submit(payload, "");
  },

  submit(payload, token) {
    if (!config.apiUrl) return Promise.reject(new Error("Google Sheets is not connected yet. See README.md for setup."));
    return new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      const form = document.createElement("form");
      const nonce = window.crypto && typeof window.crypto.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const timer = setTimeout(() => finish(new Error("The request timed out. Check the Apps Script deployment.")), 20000);
      frame.name = `salisWrites_${nonce}`;
      frame.title = "Save writing";
      frame.hidden = true;
      form.method = "POST";
      form.action = config.apiUrl;
      form.target = frame.name;
      form.hidden = true;
      const field = document.createElement("input");
      field.type = "hidden";
      field.name = "payload";
      field.value = JSON.stringify({ ...payload, token, nonce });
      form.appendChild(field);
      function onMessage(event) {
        const fromAppsScript = event.origin === "https://script.googleusercontent.com"
          || /^https:\/\/[a-z0-9-]+-script\.googleusercontent\.com$/i.test(event.origin);
        if (!fromAppsScript || !event.data || event.data.nonce !== nonce) return;
        if (event.data.ok) finish(null, event.data);
        else finish(new Error(event.data.error || "The request was not accepted."));
      }
      function finish(error, data) {
        clearTimeout(timer);
        window.removeEventListener("message", onMessage);
        form.remove();
        frame.remove();
        if (error) reject(error);
        else resolve(data);
      }
      window.addEventListener("message", onMessage);
      document.body.append(frame, form);
      form.submit();
    });
  }
};

function setMessage(element, message, isError = false) {
  element.textContent = message;
  element.classList.toggle("error-message", isError);
  element.classList.toggle("success-message", !isError);
}

function makeBadge(label, value) {
  const badge = document.createElement("span");
  badge.className = "badge";
  badge.textContent = `${label}: ${value}`;
  return badge;
}

function applyEngagementStats(stats) {
  const visitorCount = qs("#visitor-count");
  if (visitorCount) visitorCount.textContent = Number(stats.visitors).toLocaleString();
  const likeButton = qs("#like-button");
  if (likeButton && currentWritingId) {
    likeButton.textContent = `${stats.liked ? "♥ Liked" : "♡ Like"} · ${Number(stats.likes).toLocaleString()}`;
    likeButton.setAttribute("aria-pressed", String(Boolean(stats.liked)));
    likeButton.disabled = false;
  }
}

async function refreshEngagement() {
  if (!currentVisitorId) return;
  try {
    const stats = await requestEngagementStats(currentWritingId, currentVisitorId);
    applyEngagementStats(stats);
  } catch (error) {
    console.warn("Could not refresh visitor and like counts.", error);
    const visitorCount = qs("#visitor-count");
    const likeButton = qs("#like-button");
    if (visitorCount && visitorCount.textContent === "Loading…") visitorCount.textContent = "Unavailable";
    if (likeButton && likeButton.disabled && likeButton.textContent === "Loading likes…") {
      likeButton.textContent = "Likes unavailable";
    }
  }
}

async function initEngagementTracking() {
  currentVisitorId = getVisitorId();
  const visitRequest = API.engagement({ action: "visit", visitorId: currentVisitorId });
  visitRequest.then(
    () => refreshEngagement(),
    error => {
      console.warn("Could not confirm this visit.", error);
      return refreshEngagement();
    }
  ).catch(error => console.warn("Could not refresh engagement counts.", error));
  await refreshEngagement();
  engagementPollTimer = setInterval(() => {
    if (!document.hidden) refreshEngagement();
  }, 15000);
  window.addEventListener("pagehide", () => clearInterval(engagementPollTimer), { once: true });
}

async function injectChrome() {
  const header = qs("#app-header");
  const footer = qs("#app-footer");
  if (header) {
    header.innerHTML = `
      <div class="nav container">
        <a class="brand" href="${siteUrl("")}">${BRAND}</a>
        <button id="menu-toggle" class="menu-toggle" aria-label="Open menu" aria-expanded="false">☰</button>
        <nav id="menu" class="menu-panel" aria-label="Main navigation">
          <a href="${siteUrl("")}">Home</a>
          <a href="${siteUrl("about.html")}">About</a>
          <a href="${siteUrl("contact.html")}">Contact</a>
        </nav>
        <div class="filters">
          <select id="filter-type" class="select" aria-label="Filter by type">
            <option value="">All types</option>
            ${types.map(type => `<option value="${type}">${type[0].toUpperCase()}${type.slice(1)}</option>`).join("")}
          </select>
          <select id="filter-lang" class="select" aria-label="Filter by language">
            <option value="">All languages</option>
            <option value="urdu">Urdu</option>
            <option value="english">English</option>
          </select>
        </div>
      </div>`;
    const toggle = qs("#menu-toggle");
    const menu = qs("#menu");
    toggle.addEventListener("click", () => {
      const open = menu.classList.toggle("is-open");
      toggle.setAttribute("aria-expanded", String(open));
    });
    document.addEventListener("click", event => {
      if (!menu.contains(event.target) && event.target !== toggle) {
        menu.classList.remove("is-open");
        toggle.setAttribute("aria-expanded", "false");
      }
    });
  }

  if (footer) {
    footer.innerHTML = `
      <div class="container">
        <div class="card footer-card">
          <span>© ${new Date().getFullYear()} ${BRAND} · Please credit the author when sharing.</span>
          <span class="visitor-counter" aria-live="polite">Unique visitors <strong id="visitor-count">Loading…</strong></span>
          <span class="developer-credit">Developed by <a href="https://sanasofts.salone.workers.dev/" target="_blank" rel="noopener noreferrer">SANA Softs</a></span>
          <div class="social-links">
            <a class="instagram-account" href="https://instagram.com/salis.writes" rel="noopener noreferrer" aria-label="Instagram @salis.writes">${Icons.instagram}<span>@salis.writes</span></a>
            <a href="${siteUrl("")}" aria-label="X is not available yet; return to Salis Writes" title="Not available yet — return to Salis Writes">${Icons.x}</a>
            <a href="${siteUrl("")}" aria-label="Telegram is not available yet; return to Salis Writes" title="Not available yet — return to Salis Writes">${Icons.telegram}</a>
          </div>
        </div>
      </div>`;
  }
}

async function initIndex() {
  const list = qs("#list");
  list.setAttribute("aria-live", "polite");
  list.setAttribute("aria-busy", "true");
  list.innerHTML = `
    <div class="loading-state" role="status">
      <span class="loading-spinner" aria-hidden="true"></span>
      <span>Gathering the words…</span>
    </div>
    ${[1, 2, 3].map(() => `<div class="card skeleton-card" aria-hidden="true"><span></span><span></span><span></span></div>`).join("")}`;
  let writings;
  try {
    writings = newestFirst((await API.load({ onRefresh: items => {
      writings = newestFirst(items.map(item => ({ ...item, type: normalizeType(item.type) })));
      render();
    } })).map(item => ({ ...item, type: normalizeType(item.type) })));
  } catch (error) {
    list.removeAttribute("aria-busy");
    list.textContent = error.message;
    return;
  }

  const search = qs("#search");
  const typeFilter = qs("#filter-type");
  const languageFilter = qs("#filter-lang");
  function render() {
    const query = search.value.trim().toLocaleLowerCase();
    const type = typeFilter.value;
    const language = languageFilter.value;
    const filtered = writings.filter(item => {
      const searchable = [item.title, item.author, item.excerpt, item.content, (item.tags || []).join(" ")];
      return (!query || searchable.some(value => String(value || "").toLocaleLowerCase().includes(query)))
        && (!type || normalizeType(item.type) === type)
        && (!language || item.language === language);
    });
    list.replaceChildren();
    list.removeAttribute("aria-busy");
    if (!filtered.length) {
      const empty = document.createElement("p");
      empty.className = "empty-state";
      empty.textContent = query ? "No writings match your search. Try another title or description." : "No writings found yet.";
      list.appendChild(empty);
      return;
    }
    filtered.forEach(item => {
      const card = document.createElement("article");
      card.className = "card list-item";
      card.dir = item.language === "urdu" ? "rtl" : "ltr";
      const title = document.createElement("h3");
      const link = document.createElement("a");
      link.href = `${siteUrl("content.html")}&id=${encodeURIComponent(item.id)}`;
      link.textContent = displayTitle(item);
      title.appendChild(link);
      const excerpt = document.createElement("p");
      excerpt.className = "excerpt";
      excerpt.textContent = item.excerpt || "";
      card.append(title, makeBadge("Type", item.type), makeBadge("Language", item.language));
      if (item.createdAt) card.appendChild(makeBadge("Published", formatPublishedDate(item.createdAt)));
      card.appendChild(excerpt);
      list.appendChild(card);
    });
  }
  search.addEventListener("input", render);
  typeFilter.addEventListener("change", render);
  languageFilter.addEventListener("change", render);
  render();
}

function wrapCanvasText(context, value, maxWidth) {
  const lines = [];
  String(value || "").replace(/\r/g, "").split("\n").forEach(paragraph => {
    if (!paragraph.trim()) {
      lines.push("");
      return;
    }
    let line = "";
    paragraph.trim().split(/\s+/).forEach(word => {
      const candidate = line ? `${line} ${word}` : word;
      if (context.measureText(candidate).width <= maxWidth) {
        line = candidate;
        return;
      }
      if (line) lines.push(line);
      line = "";
      if (context.measureText(word).width <= maxWidth) {
        line = word;
        return;
      }
      let fragment = "";
      Array.from(word).forEach(character => {
        if (fragment && context.measureText(fragment + character).width > maxWidth) {
          lines.push(fragment);
          fragment = character;
        } else {
          fragment += character;
        }
      });
      line = fragment;
    });
    lines.push(line);
  });
  return lines;
}

function drawRoundedRect(context, x, y, width, height, radius) {
  context.beginPath();
  context.moveTo(x + radius, y);
  context.lineTo(x + width - radius, y);
  context.quadraticCurveTo(x + width, y, x + width, y + radius);
  context.lineTo(x + width, y + height - radius);
  context.quadraticCurveTo(x + width, y + height, x + width - radius, y + height);
  context.lineTo(x + radius, y + height);
  context.quadraticCurveTo(x, y + height, x, y + height - radius);
  context.lineTo(x, y + radius);
  context.quadraticCurveTo(x, y, x + radius, y);
  context.closePath();
}

function canvasToPng(canvas) {
  return new Promise((resolve, reject) => {
    canvas.toBlob(blob => {
      if (blob) resolve(blob);
      else reject(new Error("Could not create the share image."));
    }, "image/png");
  });
}

async function createShareImage(item) {
  const width = 1080;
  const margin = 92;
  const languageIsUrdu = item.language === "urdu";
  const direction = languageIsUrdu ? "rtl" : "ltr";
  const textWidth = width - margin * 2;
  const textX = width / 2;
  const contentFamily = languageIsUrdu
    ? '"Noto Nastaliq Urdu", "Noto Naskh Arabic", serif'
    : '"Lora", Georgia, "Times New Roman", serif';
  const titleFont = languageIsUrdu
    ? `bold 50px ${contentFamily}`
    : `bold 54px ${contentFamily}`;
  const titleLineHeight = languageIsUrdu ? 82 : 68;
  const baseContentFontSize = languageIsUrdu ? 36 : 34;
  const minimumContentFontSize = 14;
  const maximumImageHeight = 8000;
  const footerHeight = 180;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  let context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser cannot create share images.");

  if (document.fonts && document.fonts.load) {
    await Promise.all([
      document.fonts.load(titleFont),
      document.fonts.load(`${baseContentFontSize}px ${contentFamily}`)
    ]);
  }
  context.font = titleFont;
  context.direction = direction;
  const titleLines = wrapCanvasText(context, item.title, textWidth);
  const contentTop = 300 + titleLines.length * titleLineHeight;
  let contentFontSize = baseContentFontSize;
  let contentLineHeight;
  let contentLines;
  let height;
  while (true) {
    context.font = `${contentFontSize}px ${contentFamily}`;
    contentLineHeight = Math.round(contentFontSize * (languageIsUrdu ? 1.9 : 1.5));
    contentLines = wrapCanvasText(context, item.content, textWidth);
    height = Math.max(1000, contentTop + contentLines.length * contentLineHeight + footerHeight);
    if (height <= maximumImageHeight || contentFontSize <= minimumContentFontSize) break;
    contentFontSize = Math.max(minimumContentFontSize, contentFontSize - 2);
  }
  if (height > maximumImageHeight) {
    throw new Error("This writing is too long to fit in one image. Shorten it and try again.");
  }

  const safeId = String(item.id || "writing").replace(/[^a-z0-9_-]/gi, "-").slice(0, 48) || "writing";
  canvas.height = height;
  context = canvas.getContext("2d");
  if (!context) throw new Error("Your browser cannot create share images.");

  const background = context.createLinearGradient(0, 0, width, height);
  background.addColorStop(0, "#101527");
  background.addColorStop(0.52, "#1a2540");
  background.addColorStop(1, "#281d3a");
  context.fillStyle = background;
  context.fillRect(0, 0, width, height);

  const glow = context.createRadialGradient(width * 0.84, height * 0.08, 12, width * 0.84, height * 0.08, 580);
  glow.addColorStop(0, "rgba(224, 177, 105, 0.2)");
  glow.addColorStop(1, "rgba(224, 177, 105, 0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, width, height);

  drawRoundedRect(context, 34, 34, width - 68, height - 68, 34);
  context.strokeStyle = "rgba(231, 195, 132, 0.72)";
  context.lineWidth = 2;
  context.stroke();
  drawRoundedRect(context, 50, 50, width - 100, height - 100, 26);
  context.strokeStyle = "rgba(255, 255, 255, 0.12)";
  context.lineWidth = 1;
  context.stroke();

  context.save();
  context.direction = "ltr";
  context.textAlign = "center";
  context.font = "22px system-ui, sans-serif";
  context.fillStyle = "rgba(255, 255, 255, 0.075)";
  for (let y = -height; y < height * 2; y += 180) {
    for (let x = -width; x < width * 2; x += 300) {
      context.save();
      context.translate(x, y);
      context.rotate(-Math.PI / 8);
      context.fillText(item.author ? `${item.author} · ${BRAND}` : BRAND, 0, 0, 280);
      context.restore();
    }
  }
  context.restore();

  context.direction = "ltr";
  context.textAlign = "left";
  context.fillStyle = "#e7c384";
  context.font = "bold 24px system-ui, sans-serif";
  context.fillText(BRAND.toUpperCase(), margin, 132);
  context.textAlign = "right";
  context.fillStyle = "rgba(244, 238, 224, 0.68)";
  context.font = "20px system-ui, sans-serif";
  context.fillText(`${normalizeType(item.type).toUpperCase()}  ·  ${(item.language || "english").toUpperCase()}`, width - margin, 132);

  context.direction = direction;
  context.textAlign = "center";
  context.fillStyle = "#fff8ea";
  context.font = titleFont;
  let titleY = 226;
  titleLines.forEach(line => {
    context.fillText(line, textX, titleY, textWidth);
    titleY += titleLineHeight;
  });

  const authorLine = item.author ? `— ${item.author}` : "Original writing";
  context.fillStyle = "#e7c384";
  context.font = languageIsUrdu ? '28px "Noto Naskh Arabic", serif' : 'italic 25px "Lora", Georgia, serif';
  const authorY = contentTop - 42;
  context.fillText(authorLine, textX, authorY, textWidth);

  context.strokeStyle = "rgba(231, 195, 132, 0.55)";
  context.lineWidth = 2;
  context.beginPath();
  context.moveTo(margin, contentTop);
  context.lineTo(width - margin, contentTop);
  context.stroke();

  context.fillStyle = "#f6f1e8";
  context.font = `${contentFontSize}px ${contentFamily}`;
  let contentY = contentTop + contentLineHeight;
  contentLines.forEach(line => {
    if (line) context.fillText(line, textX, contentY, textWidth);
    contentY += contentLineHeight;
  });

  const footerY = height - 112;
  context.strokeStyle = "rgba(231, 195, 132, 0.38)";
  context.beginPath();
  context.moveTo(margin, footerY - 38);
  context.lineTo(width - margin, footerY - 38);
  context.stroke();
  context.direction = "ltr";
  context.textAlign = "left";
  context.fillStyle = "#e7c384";
  context.font = "bold 27px system-ui, sans-serif";
  context.fillText(BRAND, margin, footerY);
  context.fillStyle = "rgba(244, 238, 224, 0.68)";
  context.font = "19px system-ui, sans-serif";
  context.fillText("Original words · Please credit the author", margin, footerY + 34);

  const blob = await canvasToPng(canvas);
  const name = `${safeId}.png`;
  const file = typeof File === "function" ? new File([blob], name, { type: "image/png" }) : null;
  canvas.width = 0;
  canvas.height = 0;
  return { blob, file, name };
}

function downloadShareImage(image) {
  const objectUrl = URL.createObjectURL(image.blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = image.name;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(objectUrl), 30000);
}

function addShareButtons(item, shareRow) {
  const url = `${siteUrl("content.html")}&id=${encodeURIComponent(item.id)}`;
  const shareText = `${displayTitle(item)} — ${BRAND}`;
  const shareImage = document.createElement("button");
  shareImage.className = "icon-btn share-primary";
  shareImage.type = "button";
  shareImage.innerHTML = `${Icons.share}<span>Share as image</span>`;
  shareImage.addEventListener("click", async () => {
    shareImage.disabled = true;
    try {
      const image = await createShareImage(item);
      const files = image.file ? [image.file] : [];
      let canShareFiles = false;
      if (navigator.share && navigator.canShare && files.length) {
        try {
          canShareFiles = navigator.canShare({ files });
        } catch (error) {
          console.warn("This browser could not check image sharing support.", error);
        }
      }
      if (canShareFiles) {
        try {
          await navigator.share({ files, title: shareText, text: `${shareText}\n${url}` });
          toast("Image shared with your signature");
          return;
        } catch (error) {
          if (error.name === "AbortError") return;
          console.warn("Native image sharing failed; downloading the image instead.", error);
        }
      }
      downloadShareImage(image);
      toast("Image saved. Attach it to your post or message.");
    } catch (error) {
      if (error.name !== "AbortError") toast(error.message || "Could not create the share image.");
    } finally {
      shareImage.disabled = false;
    }
  });

  const download = document.createElement("button");
  download.className = "icon-btn";
  download.type = "button";
  download.innerHTML = `${Icons.link}<span>Download image</span>`;
  download.addEventListener("click", async () => {
    download.disabled = true;
    try {
      downloadShareImage(await createShareImage(item));
      toast("Image downloaded.");
    } catch (error) {
      toast(error.message || "Could not create the image.");
    } finally {
      download.disabled = false;
    }
  });

  const copyLink = document.createElement("button");
  copyLink.className = "icon-btn";
  copyLink.type = "button";
  copyLink.innerHTML = `${Icons.link}<span>Copy page link</span>`;
  copyLink.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n${url}`);
      toast("Salis Writes link copied.");
    } catch {
      toast("Unable to copy the page link.");
    }
  });
  shareRow.replaceChildren(shareImage, download, copyLink);
}

async function initContent() {
  const body = qs("#content-body");
  body.setAttribute("aria-busy", "true");
  body.innerHTML = `<div class="content-loading" role="status"><span class="loading-spinner" aria-hidden="true"></span><span>Opening this writing…</span></div>`;
  const id = new URLSearchParams(location.search).get("id");
  try {
    const writings = await API.load();
    const item = writings.find(entry => entry.id === id);
    if (!item) {
      body.removeAttribute("aria-busy");
      body.textContent = "Content not found.";
      return;
    }
    document.body.dataset.language = item.language;
    qs("#content-title").textContent = displayTitle(item);
    document.title = `${displayTitle(item)} · ${BRAND}`;
    const meta = qs("#content-meta");
    meta.replaceChildren(makeBadge("Type", normalizeType(item.type)), makeBadge("Language", item.language));
    if (item.author) meta.appendChild(makeBadge("Author", item.author));
    body.textContent = item.content;
    body.removeAttribute("aria-busy");
    body.dir = item.language === "urdu" ? "rtl" : "ltr";
    currentWritingId = item.id;
    const backLink = qs(".back-link");
    const previousUrl = document.referrer ? new URL(document.referrer) : null;
    const siteRoot = new URL(siteUrl(""));
    if (previousUrl && previousUrl.origin === location.origin
        && (previousUrl.pathname === siteRoot.pathname || previousUrl.pathname === `${siteRoot.pathname}index.html`)) {
      backLink.addEventListener("click", event => {
        event.preventDefault();
        history.back();
      });
    }
    const likeButton = qs("#like-button");
    likeButton.addEventListener("click", async () => {
      const wasLiked = likeButton.getAttribute("aria-pressed") === "true";
      const shouldBeLiked = !wasLiked;
      likeButton.disabled = true;
      let confirmed = false;
      API.engagement({
        action: "toggleLike",
        id: currentWritingId,
        visitorId: currentVisitorId
      }).catch(error => {
        if (!confirmed) console.warn("Could not confirm the like update.", error);
      });
      try {
        for (let attempt = 0; attempt < 8; attempt += 1) {
          if (attempt) await new Promise(resolve => setTimeout(resolve, 750));
          const stats = await requestEngagementStats(currentWritingId, currentVisitorId);
          applyEngagementStats(stats);
          if (Boolean(stats.liked) === shouldBeLiked) {
            confirmed = true;
            return;
          }
          likeButton.disabled = true;
        }
        throw new Error("Could not confirm the like. Please try again.");
      } catch (error) {
        confirmed = true;
        toast(error.message || "Could not update this like.");
        likeButton.disabled = false;
        refreshEngagement();
      }
    });
    addShareButtons(item, qs("#share-row"));
    const watermark = qs(".watermark");
    watermark.dataset.mark = `${BRAND} · Please credit the author`;
    watermark.setAttribute("aria-hidden", "true");
    const watermarkCount = Math.ceil(qs("#content-wrap").scrollHeight / 112)
      * Math.ceil(qs("#content-wrap").clientWidth / 170);
    watermark.replaceChildren(...Array.from({ length: watermarkCount }, () => {
      const mark = document.createElement("span");
      mark.textContent = watermark.dataset.mark;
      return mark;
    }));
  } catch (error) {
    body.removeAttribute("aria-busy");
    body.textContent = error.message;
  }
}

function createId() {
  if (window.crypto && typeof window.crypto.randomUUID === "function") return window.crypto.randomUUID();
  return `writing-${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
}

async function initAdmin() {
  const signIn = qs("#google-signin");
  const signInMessage = qs("#signin-message");
  const adminPanel = qs("#admin-panel");
  const form = qs("#writing-form");
  const formMessage = qs("#form-message");
  const writingList = qs("#admin-list");
  const saveButton = qs("#save-writing");
  let token = "";
  let currentId = "";
  let writings = [];

  function resetForm() {
    form.reset();
    qs("#writing-id").value = "";
    qs("#created-at").value = "";
    currentId = "";
    saveButton.textContent = "Publish writing";
    qs("#cancel-edit").hidden = true;
  }

  function renderAdminList() {
    writingList.replaceChildren();
    if (!writings.length) {
      writingList.textContent = "No writings yet.";
      return;
    }
    writings.forEach(item => {
      const row = document.createElement("div");
      row.className = "admin-writing";
      const details = document.createElement("div");
      const title = document.createElement("strong");
      title.textContent = displayTitle(item);
      const meta = document.createElement("span");
      meta.className = "muted";
      meta.textContent = `${normalizeType(item.type)} · ${item.language} · ${formatPublishedDate(item.createdAt)}`;
      details.append(title, meta);
      const actions = document.createElement("div");
      actions.className = "admin-actions";
      const edit = document.createElement("button");
      edit.className = "btn ghost";
      edit.type = "button";
      edit.textContent = "Edit";
      edit.addEventListener("click", () => {
        currentId = item.id;
        qs("#writing-id").value = item.id;
        qs("#writing-title").value = item.title || "";
        qs("#writing-type").value = normalizeType(item.type);
        qs("#writing-language").value = item.language || "english";
        qs("#writing-author").value = item.author || "";
        qs("#writing-tags").value = (item.tags || []).join(", ");
        qs("#writing-content").value = item.content || "";
        qs("#created-at").value = item.createdAt || "";
        qs("#writing-excerpt").value = item.excerpt || "";
        saveButton.textContent = "Save changes";
        qs("#cancel-edit").hidden = false;
        setMessage(formMessage, "Editing this published writing.");
        form.scrollIntoView({ behavior: "smooth", block: "start" });
      });
      const remove = document.createElement("button");
      remove.className = "btn danger";
      remove.type = "button";
      remove.textContent = "Delete";
      remove.addEventListener("click", async () => {
        if (!window.confirm(`Delete “${displayTitle(item)}”? This cannot be undone.`)) return;
        remove.disabled = true;
        try {
          await API.submit({ action: "delete", id: item.id }, token);
          API.invalidate();
          writings = writings.filter(entry => entry.id !== item.id);
          renderAdminList();
          setMessage(formMessage, "Writing deleted.");
        } catch (error) {
          setMessage(formMessage, error.message, true);
          remove.disabled = false;
        }
      });
      actions.append(edit, remove);
      row.append(details, actions);
      writingList.appendChild(row);
    });
  }

  async function loadAdminWritings() {
    try {
      writings = newestFirst(await API.load({ force: true }));
      renderAdminList();
    } catch (error) {
      setMessage(signInMessage, error.message, true);
    }
  }

  if (!config.googleClientId) {
    setMessage(signInMessage, "Google sign-in is not configured yet. See README.md for setup.", true);
    return;
  }

  if (!window.google || !window.google.accounts || !window.google.accounts.id) {
    setMessage(signInMessage, "Google sign-in could not load. Check your connection and reload.", true);
    return;
  }

  window.google.accounts.id.initialize({
    client_id: config.googleClientId,
    login_hint: config.adminEmail,
    callback: async response => {
      if (!response.credential) {
        setMessage(signInMessage, "Google did not provide an identity token.", true);
        return;
      }
      token = response.credential;
      setMessage(signInMessage, "Verifying admin access…");
      try {
        await API.submit({ action: "authorize" }, token);
        adminPanel.hidden = false;
        signIn.hidden = true;
        setMessage(signInMessage, "Admin access verified.");
        await loadAdminWritings();
      } catch (error) {
        token = "";
        setMessage(signInMessage, error.message, true);
      }
    }
  });
  window.google.accounts.id.renderButton(signIn, { theme: "filled_black", size: "large", text: "signin_with" });

  qs("#cancel-edit").addEventListener("click", () => {
    resetForm();
    setMessage(formMessage, "");
  });
  qs("#writing-content").addEventListener("input", () => {
    if (!qs("#writing-excerpt").value.trim()) {
      qs("#writing-excerpt").placeholder = qs("#writing-content").value.trim().replace(/\s+/g, " ").slice(0, 150);
    }
  });
  form.addEventListener("submit", async event => {
    event.preventDefault();
    if (!token) {
      setMessage(formMessage, "Sign in with the authorized Google account first.", true);
      return;
    }
    const content = qs("#writing-content").value.trim();
    const enteredExcerpt = qs("#writing-excerpt").value.trim();
    const item = {
      id: currentId || createId(),
      title: qs("#writing-title").value.trim(),
      type: qs("#writing-type").value,
      language: qs("#writing-language").value,
      author: qs("#writing-author").value.trim(),
      tags: qs("#writing-tags").value.split(",").map(tag => tag.trim()).filter(Boolean),
      content,
      excerpt: enteredExcerpt || content.replace(/\s+/g, " ").slice(0, 150),
      createdAt: qs("#created-at").value || new Date().toISOString()
    };
    if (!item.title && item.type !== "ghazal") {
      setMessage(formMessage, "Add a title, or choose Ghazal to publish without one.", true);
      qs("#writing-title").focus();
      return;
    }
    saveButton.disabled = true;
    setMessage(formMessage, "Saving to Google Sheets…");
    try {
      await API.submit({ action: "save", item }, token);
      API.invalidate();
      writings = newestFirst(await API.load({ force: true }));
      renderAdminList();
      resetForm();
      setMessage(formMessage, `Published. Your writing is now visible on ${BRAND}.`);
    } catch (error) {
      setMessage(formMessage, error.message, true);
    } finally {
      saveButton.disabled = false;
    }
  });
}

let toastTimer;
function toast(message) {
  clearTimeout(toastTimer);
  let element = qs(".toast");
  if (!element) {
    element = document.createElement("div");
    element.className = "toast";
    document.body.appendChild(element);
  }
  element.textContent = message;
  toastTimer = setTimeout(() => element.remove(), 2200);
}

document.addEventListener("DOMContentLoaded", async () => {
  await injectChrome();
  const page = document.body.dataset.page;
  const engagementTask = page === "admin" ? Promise.resolve() : initEngagementTracking();
  if (page === "index") await initIndex();
  else if (page === "content") await initContent();
  else if (page === "admin") await initAdmin();
  await engagementTask;
  if (page === "content") await refreshEngagement();
});
