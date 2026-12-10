const HEADERS = ["id", "title", "type", "language", "excerpt", "content", "author", "tags", "createdAt", "updatedAt"];
const ENGAGEMENT_HEADERS = ["type", "writingId", "visitorId", "createdAt"];
const VALID_TYPES = ["poem", "ghazal", "couplet", "nazm", "book", "quote", "article", "other"];
const GOOGLE_CLIENT_ID = "197376584372-runagrt658uor1pbcku853n7a7lpt8p1.apps.googleusercontent.com";
const ADMIN_EMAIL = "lonesalis4@gmail.com";

function doGet(event) {
  const parameters = event && event.parameter ? event.parameter : {};
  const callback = String(parameters.callback || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService.createTextOutput("Invalid callback").setMimeType(ContentService.MimeType.TEXT);
  }
  try {
    const data = parameters.action === "stats"
      ? readEngagementStats_(parameters.id, parameters.visitorId)
      : readWritings_();
    const result = JSON.stringify(data).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    return ContentService.createTextOutput(callback + "(" + result + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  } catch (error) {
    console.error(error);
    const message = JSON.stringify({
      error: parameters.action === "stats"
        ? "Unable to load engagement counts. Check the Google Sheet and Apps Script deployment."
        : "Unable to load writings. Check the Google Sheet and Apps Script setup."
    });
    return ContentService.createTextOutput(callback + "(" + message + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
}

function doPost(event) {
  let payload = {};
  try {
    payload = JSON.parse(String(event.parameter.payload || "{}"));
    let result;
    if (payload.action === "visit") result = recordVisit_(payload.visitorId);
    else if (payload.action === "toggleLike") result = toggleLike_(payload.id, payload.visitorId);
    else {
      verifyAdmin_(payload.token);
      if (payload.action === "authorize") result = "Admin access verified.";
      else if (payload.action === "save") result = saveWriting_(payload.item);
      else if (payload.action === "delete") result = deleteWriting_(payload.id);
      else throw new Error("Unsupported action.");
    }
    return postResponse_({ nonce: payload.nonce, ok: true, message: typeof result === "string" ? result : "", data: typeof result === "object" ? result : undefined });
  } catch (error) {
    console.error(error);
    return postResponse_({
      nonce: payload.nonce || "",
      ok: false,
      error: error.message === "Unauthorized" ? "Access denied. Sign in with the authorized Google account." : error.message
    });
  }
}

function setupSheet() {
  const properties = PropertiesService.getScriptProperties();
  let sheetId = properties.getProperty("SHEET_ID");
  let spreadsheet;
  let isNew = false;
  if (sheetId) {
    spreadsheet = SpreadsheetApp.openById(sheetId);
  } else {
    spreadsheet = SpreadsheetApp.create("Salis Writes Collection");
    sheetId = spreadsheet.getId();
    properties.setProperty("SHEET_ID", sheetId);
    isNew = true;
  }
  let sheet = spreadsheet.getSheetByName("Writings");
  if (!sheet && isNew) {
    sheet = spreadsheet.getSheets()[0];
    sheet.setName("Writings");
  } else if (!sheet) {
    sheet = spreadsheet.insertSheet("Writings");
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, HEADERS.length).setValues([HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, HEADERS.length).setFontWeight("bold");
    sheet.setColumnWidths(1, HEADERS.length, 160);
    sheet.setColumnWidth(6, 420);
    sheet.getRange(2, 1, Math.max(sheet.getMaxRows() - 1, 1), HEADERS.length).setNumberFormat("@");
    if (isNew) seedExistingWritings_(sheet);
  }
  console.log("Salis Writes spreadsheet: " + spreadsheet.getUrl());
}

function readWritings_() {
  const cache = CacheService.getScriptCache();
  const cached = cache.get("publicWritings");
  if (cached) return JSON.parse(cached);

  const sheet = getSheet_();
  if (sheet.getLastRow() < 2) {
    cache.put("publicWritings", "[]", 60);
    return [];
  }
  const rows = sheet.getRange(2, 1, sheet.getLastRow() - 1, HEADERS.length).getDisplayValues();
  const writings = rows.filter(row => row[0]).map(row => ({
    id: row[0],
    title: row[1],
    type: row[2],
    language: row[3],
    excerpt: row[4],
    content: row[5],
    author: row[6],
    tags: row[7] ? row[7].split(",").map(tag => tag.trim()).filter(Boolean) : [],
    createdAt: row[8],
    updatedAt: row[9]
  })).sort((a, b) => {
    const aCreated = Date.parse(a.createdAt || "") || 0;
    const bCreated = Date.parse(b.createdAt || "") || 0;
    if (aCreated !== bCreated) return bCreated - aCreated;
    return (Date.parse(b.updatedAt || "") || 0) - (Date.parse(a.updatedAt || "") || 0);
  });
  try {
    cache.put("publicWritings", JSON.stringify(writings), 60);
  } catch (error) {
    console.warn("Could not cache public writings.", error);
  }
  return writings;
}

function saveWriting_(source) {
  if (!source || typeof source !== "object") throw new Error("Writing data is missing.");
  const item = {
    id: cleanText_(source.id, 100),
    title: cleanText_(source.title, 200),
    type: cleanText_(source.type, 30),
    language: cleanText_(source.language, 20),
    excerpt: cleanText_(source.excerpt, 300),
    content: cleanText_(source.content, 30000),
    author: cleanText_(source.author, 120),
    tags: Array.isArray(source.tags) ? source.tags.map(tag => cleanText_(tag, 60)).filter(Boolean).slice(0, 20) : [],
    createdAt: cleanText_(source.createdAt, 30)
  };
  if (VALID_TYPES.indexOf(item.type) < 0) throw new Error("Choose a valid writing form.");
  if (!item.id || (!item.title && item.type !== "ghazal") || !item.content) {
    throw new Error(item.type === "ghazal" ? "A writing and ID are required." : "Title and writing are required.");
  }
  if (["urdu", "english"].indexOf(item.language) < 0) throw new Error("Choose Urdu or English.");
  if (!item.excerpt) item.excerpt = item.content.replace(/\s+/g, " ").slice(0, 150);

  const sheet = getSheet_();
  const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues() : [];
  const existingIndex = rows.findIndex(row => row[0] === item.id);
  const now = new Date().toISOString();
  if (existingIndex < 0) item.createdAt = item.createdAt || now.slice(0, 10);
  const updatedAt = now;
  const values = [[item.id, item.title, item.type, item.language, item.excerpt, item.content, item.author, item.tags.join(", "), item.createdAt, updatedAt]];
  const targetRow = existingIndex < 0 ? sheet.getLastRow() + 1 : existingIndex + 2;
  sheet.getRange(targetRow, 1, 1, HEADERS.length).setNumberFormat("@").setValues(values);
  CacheService.getScriptCache().remove("publicWritings");
  return "Writing published.";
}

function deleteWriting_(id) {
  const writingId = cleanText_(id, 100);
  if (!writingId) throw new Error("Writing ID is missing.");
  const sheet = getSheet_();
  if (sheet.getLastRow() < 2) throw new Error("Writing not found.");
  const ids = sheet.getRange(2, 1, sheet.getLastRow() - 1, 1).getDisplayValues();
  const index = ids.findIndex(row => row[0] === writingId);
  if (index < 0) throw new Error("Writing not found.");
  sheet.deleteRow(index + 2);
  CacheService.getScriptCache().remove("publicWritings");
  return "Writing deleted.";
}

function recordVisit_(visitorId) {
  const id = validateVisitorId_(visitorId);
  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getEngagementSheet_();
    const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getDisplayValues() : [];
    const exists = rows.some(row => row[0] === "visitor" && row[2] === id);
    if (!exists) sheet.appendRow(["visitor", "", id, new Date().toISOString()]);
    return readEngagementStats_("", id);
  } finally {
    lock.releaseLock();
  }
}

function toggleLike_(writingId, visitorId) {
  const id = cleanText_(writingId, 100);
  const visitor = validateVisitorId_(visitorId);
  if (!id) throw new Error("Writing ID is missing.");

  const writings = getSheet_();
  const writingIds = writings.getLastRow() > 1
    ? writings.getRange(2, 1, writings.getLastRow() - 1, 1).getDisplayValues()
    : [];
  if (!writingIds.some(row => row[0] === id)) throw new Error("Writing not found.");

  const lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    const sheet = getEngagementSheet_();
    const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getDisplayValues() : [];
    const index = rows.findIndex(row => row[0] === "like" && row[1] === id && row[2] === visitor);
    if (index >= 0) sheet.deleteRow(index + 2);
    else sheet.appendRow(["like", id, visitor, new Date().toISOString()]);
    return readEngagementStats_(id, visitor);
  } finally {
    lock.releaseLock();
  }
}

function readEngagementStats_(writingId, visitorId) {
  const id = cleanText_(writingId, 100);
  const visitor = cleanText_(visitorId, 100);
  const sheet = getEngagementSheet_();
  const rows = sheet.getLastRow() > 1 ? sheet.getRange(2, 1, sheet.getLastRow() - 1, 3).getDisplayValues() : [];
  let visitors = 0;
  let likes = 0;
  let liked = false;
  rows.forEach(row => {
    if (row[0] === "visitor") visitors += 1;
    if (row[0] === "like" && row[1] === id) {
      likes += 1;
      if (visitor && row[2] === visitor) liked = true;
    }
  });
  return { visitors, likes, liked };
}

function getEngagementSheet_() {
  const spreadsheet = SpreadsheetApp.openById(requiredProperty_("SHEET_ID"));
  let sheet = spreadsheet.getSheetByName("Engagement");
  if (!sheet) {
    sheet = spreadsheet.insertSheet("Engagement");
  }
  if (sheet.getLastRow() === 0) {
    sheet.getRange(1, 1, 1, ENGAGEMENT_HEADERS.length).setValues([ENGAGEMENT_HEADERS]);
    sheet.setFrozenRows(1);
    sheet.getRange(1, 1, 1, ENGAGEMENT_HEADERS.length).setFontWeight("bold");
    sheet.getRange(2, 1, Math.max(sheet.getMaxRows() - 1, 1), ENGAGEMENT_HEADERS.length).setNumberFormat("@");
  }
  return sheet;
}

function validateVisitorId_(value) {
  const id = cleanText_(value, 100);
  if (!/^[A-Za-z0-9_-]{20,100}$/.test(id)) throw new Error("Visitor ID is invalid.");
  return id;
}

function verifyAdmin_(token) {
  if (!token || typeof token !== "string" || token.length > 5000) throw new Error("Unauthorized");
  const response = UrlFetchApp.fetch("https://oauth2.googleapis.com/tokeninfo?id_token=" + encodeURIComponent(token), {
    muteHttpExceptions: true
  });
  if (response.getResponseCode() !== 200) throw new Error("Unauthorized");
  const claims = JSON.parse(response.getContentText());
  if (claims.aud !== GOOGLE_CLIENT_ID
      || (claims.email_verified !== true && claims.email_verified !== "true")
      || String(claims.email || "").toLowerCase() !== ADMIN_EMAIL) {
    throw new Error("Unauthorized");
  }
}

function postResponse_(data) {
  const safe = JSON.stringify(data)
    .replace(/</g, "\\u003c")
    .replace(/\u2028/g, "\\u2028")
    .replace(/\u2029/g, "\\u2029");
  return HtmlService.createHtmlOutput(
    "<!doctype html><meta charset=\"utf-8\"><script>window.top.postMessage(" + safe + ",\"*\");</script>"
  ).setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

function seedExistingWritings_(sheet) {
  const initial = [
    ["lehja-01", "وہی بات", "poem", "urdu", "تم نے کہا کہ اب وہ بات نہیں رہی...", "تم نے کہا کہ اب وہ بات نہیں رہی،\nسچ ہے — مگر یہ بھی کوئی بات ہوئی؟\nمیں تو اب تک اسی لہجے میں زندہ ہوں،\nجس میں تم نے مجھے چھوڑا تھا۔", "لون ثالث", "melancholic, elia-style", "2026-03-22", new Date().toISOString()],
    ["quiet-morning-quote", "Quiet Morning", "quote", "english", "A quiet morning is a brave beginning.", "A quiet morning is a brave beginning.", "Lne Salis", "mindful", "2025-12-03", new Date().toISOString()]
  ];
  sheet.getRange(2, 1, initial.length, HEADERS.length).setNumberFormat("@").setValues(initial);
}

function getSheet_() {
  const sheet = SpreadsheetApp.openById(requiredProperty_("SHEET_ID")).getSheetByName("Writings");
  if (!sheet || sheet.getLastRow() === 0) throw new Error("Run setupSheet() in Apps Script before using the site.");
  return sheet;
}

function requiredProperty_(name) {
  const value = PropertiesService.getScriptProperties().getProperty(name);
  if (!value) throw new Error("Missing Apps Script property: " + name);
  return value;
}

function cleanText_(value, maxLength) {
  return String(value == null ? "" : value).trim().slice(0, maxLength);
}
