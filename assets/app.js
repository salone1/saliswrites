function qs(selector, context = document) {
  return context.querySelector(selector);
}

const config = window.SAWRITES_CONFIG || {};
const types = ["poem", "ghazal", "couplet", "nazm", "book", "quote", "article", "other"];
const Icons = {
  instagram: `<svg class="icon" viewBox="0 0 24 24" fill="none"><rect x="2" y="2" width="20" height="20" rx="5" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="2"/><circle cx="18" cy="6" r="1.5" fill="currentColor"/></svg>`,
  x: `<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M4 4 L20 20 M20 4 L4 20" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
  telegram: `<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M3 12l18-7-5 16-5-6-4 3 2-6z" stroke="currentColor" stroke-width="2"/></svg>`,
  share: `<svg class="icon" viewBox="0 0 24 24" fill="none"><circle cx="6" cy="12" r="2" fill="currentColor"/><circle cx="18" cy="6" r="2" fill="currentColor"/><circle cx="18" cy="18" r="2" fill="currentColor"/><path d="M8 12l8-6M8 12l8 6" stroke="currentColor" stroke-width="2"/></svg>`,
  link: `<svg class="icon" viewBox="0 0 24 24" fill="none"><path d="M10 13a5 5 0 017 0l2 2a5 5 0 01-7 7l-2-2M14 11a5 5 0 00-7 0l-2 2a5 5 0 007 7l2-2" stroke="currentColor" stroke-width="2"/></svg>`
};

function siteUrl(path) {
  const root = document.body && document.body.dataset.page === "admin" ? "../" : "./";
  return new URL(path, new URL(root, location.href)).href;
}

function normalizeType(type) {
  return type === "books" ? "book" : type;
}

function escapeScriptJson(value) {
  return JSON.stringify(value).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
}

const API = {
  load() {
    if (!config.apiUrl) return Promise.reject(new Error("Google Sheets is not connected yet. See README.md for setup."));
    return new Promise((resolve, reject) => {
      const callback = `sawritesCallback${Date.now()}${Math.floor(Math.random() * 100000)}`;
      const script = document.createElement("script");
      const timeout = setTimeout(() => finish(new Error("Timed out while loading writings.")), 15000);
      function finish(error, data) {
        clearTimeout(timeout);
        delete window[callback];
        script.remove();
        if (error) reject(error);
        else if (data && data.error) reject(new Error(data.error));
        else resolve(Array.isArray(data) ? data : []);
      }
      window[callback] = data => finish(null, data);
      script.onerror = () => finish(new Error("Could not reach the Google Sheets service."));
      script.src = `${config.apiUrl}${config.apiUrl.includes("?") ? "&" : "?"}callback=${callback}&_=${Date.now()}`;
      document.head.appendChild(script);
    });
  },

  submit(payload, token) {
    if (!config.apiUrl) return Promise.reject(new Error("Google Sheets is not connected yet. See README.md for setup."));
    return new Promise((resolve, reject) => {
      const frame = document.createElement("iframe");
      const form = document.createElement("form");
      const nonce = window.crypto && typeof window.crypto.randomUUID === "function"
        ? window.crypto.randomUUID()
        : `${Date.now()}_${Math.random().toString(36).slice(2)}`;
      const timer = setTimeout(() => finish(new Error("The save request timed out. Check the Apps Script deployment.")), 20000);
      frame.name = `sawrites_${nonce}`;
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

async function injectChrome() {
  const header = qs("#app-header");
  const footer = qs("#app-footer");
  const page = document.body.dataset.page;

  if (header) {
    header.innerHTML = `
      <div class="nav container">
        <a class="brand" href="${siteUrl("")}">Sawrites</a>
        <button id="menu-toggle" class="menu-toggle" aria-label="Open menu" aria-expanded="false">☰</button>
        <nav id="menu" class="menu-panel" aria-label="Main navigation">
          <a href="${siteUrl("")}">Home</a>
          <a href="${siteUrl("about.html")}">About</a>
          <a href="${siteUrl("contact.html")}">Contact</a>
          ${page === "admin" ? "" : `<a href="${siteUrl("private/")}">Admin</a>`}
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
          <span>© ${new Date().getFullYear()} Sawrites · Please credit the author when sharing.</span>
          <div class="social-links">
            <a href="https://instagram.com/sawrites" rel="noopener noreferrer" aria-label="Instagram">${Icons.instagram}</a>
            <a href="https://twitter.com/sawrites" rel="noopener noreferrer" aria-label="X">${Icons.x}</a>
            <a href="https://t.me/sawrites" rel="noopener noreferrer" aria-label="Telegram">${Icons.telegram}</a>
          </div>
        </div>
      </div>`;
  }
}

async function initIndex() {
  const list = qs("#list");
  list.setAttribute("aria-live", "polite");
  list.textContent = "Loading writings…";
  let writings;
  try {
    writings = (await API.load()).map(item => ({ ...item, type: normalizeType(item.type) }));
  } catch (error) {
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
    if (!filtered.length) {
      list.textContent = "No writings found.";
      return;
    }
    filtered.forEach(item => {
      const card = document.createElement("article");
      card.className = "card list-item";
      card.dir = item.language === "urdu" ? "rtl" : "ltr";
      const title = document.createElement("h3");
      const link = document.createElement("a");
      link.href = `${siteUrl("content.html")}?id=${encodeURIComponent(item.id)}`;
      link.textContent = item.title;
      title.appendChild(link);
      const excerpt = document.createElement("p");
      excerpt.className = "excerpt";
      excerpt.textContent = item.excerpt || "";
      card.append(title, makeBadge("Type", item.type), makeBadge("Language", item.language), excerpt);
      list.appendChild(card);
    });
  }
  search.addEventListener("input", render);
  typeFilter.addEventListener("change", render);
  languageFilter.addEventListener("change", render);
  render();
}

function addShareButtons(item, shareRow) {
  const url = `${siteUrl("content.html")}?id=${encodeURIComponent(item.id)}`;
  const shareText = `${item.title} — Sawrites`;
  const native = document.createElement("button");
  native.className = "icon-btn";
  native.type = "button";
  native.innerHTML = `${Icons.share}<span>Share</span>`;
  native.addEventListener("click", async () => {
    try {
      if (navigator.share) await navigator.share({ title: shareText, text: "Read on Sawrites", url });
      else await navigator.clipboard.writeText(`${shareText}\n${url}`);
      toast("Shared with Sawrites credit");
    } catch (error) {
      if (error.name !== "AbortError") toast("Unable to share this link");
    }
  });
  const x = document.createElement("a");
  x.className = "icon-btn";
  x.rel = "noopener noreferrer";
  x.target = "_blank";
  x.href = `https://twitter.com/intent/tweet?text=${encodeURIComponent(shareText)}&url=${encodeURIComponent(url)}`;
  x.innerHTML = `${Icons.x}<span>X</span>`;
  const telegram = document.createElement("a");
  telegram.className = "icon-btn";
  telegram.rel = "noopener noreferrer";
  telegram.target = "_blank";
  telegram.href = `https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(shareText)}`;
  telegram.innerHTML = `${Icons.telegram}<span>Telegram</span>`;
  const copy = document.createElement("button");
  copy.className = "icon-btn";
  copy.type = "button";
  copy.innerHTML = `${Icons.link}<span>Copy link</span>`;
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(`${shareText}\n${url}`);
      toast("Link copied with Sawrites credit");
    } catch {
      toast("Unable to copy the link");
    }
  });
  shareRow.replaceChildren(native, x, telegram, copy);
}

async function initContent() {
  const body = qs("#content-body");
  body.textContent = "Loading writing…";
  const id = new URLSearchParams(location.search).get("id");
  try {
    const writings = await API.load();
    const item = writings.find(entry => entry.id === id);
    if (!item) {
      body.textContent = "Content not found.";
      return;
    }
    document.body.dataset.language = item.language;
    qs("#content-title").textContent = item.title;
    const meta = qs("#content-meta");
    meta.replaceChildren(makeBadge("Type", normalizeType(item.type)), makeBadge("Language", item.language));
    if (item.author) meta.appendChild(makeBadge("Author", item.author));
    body.textContent = item.content;
    body.dir = item.language === "urdu" ? "rtl" : "ltr";
    qs(".watermark").dataset.mark = "Sawrites · Please credit the author";
    addShareButtons(item, qs("#share-row"));
  } catch (error) {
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
      title.textContent = item.title;
      const meta = document.createElement("span");
      meta.className = "muted";
      meta.textContent = `${normalizeType(item.type)} · ${item.language} · ${item.createdAt || ""}`;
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
        if (!window.confirm(`Delete “${item.title}”? This cannot be undone.`)) return;
        remove.disabled = true;
        try {
          await API.submit({ action: "delete", id: item.id }, token);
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
      writings = await API.load();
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
      createdAt: qs("#created-at").value || new Date().toISOString().slice(0, 10)
    };
    saveButton.disabled = true;
    setMessage(formMessage, "Saving to Google Sheets…");
    try {
      await API.submit({ action: "save", item }, token);
      writings = await API.load();
      renderAdminList();
      resetForm();
      setMessage(formMessage, "Published. Your writing is now visible on Sawrites.");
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
  if (page === "index") await initIndex();
  else if (page === "content") await initContent();
  else if (page === "admin") await initAdmin();
});
