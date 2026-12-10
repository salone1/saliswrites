const HEADERS = ["id", "title", "type", "language", "excerpt", "content", "author", "tags", "createdAt", "updatedAt"];
const VALID_TYPES = ["poem", "ghazal", "couplet", "nazm", "book", "quote", "article", "other"];
const GOOGLE_CLIENT_ID = "197376584372-runagrt658uor1pbcku853n7a7lpt8p1.apps.googleusercontent.com";
const ADMIN_EMAIL = "lonesalis4@gmail.com";

function doGet(event) {
  const callback = String((event && event.parameter && event.parameter.callback) || "");
  if (!/^[A-Za-z_$][0-9A-Za-z_$]*$/.test(callback)) {
    return ContentService.createTextOutput("Invalid callback").setMimeType(ContentService.MimeType.TEXT);
  }
  try {
    const result = JSON.stringify(readWritings_()).replace(/</g, "\\u003c").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
    return ContentService.createTextOutput(callback + "(" + result + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  } catch (error) {
    console.error(error);
    const message = JSON.stringify({ error: "Unable to load writings. Check the Google Sheet and Apps Script setup." });
    return ContentService.createTextOutput(callback + "(" + message + ");").setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
}

function doPost(event) {
  let payload = {};
  try {
    payload = JSON.parse(String(event.parameter.payload || "{}"));
    verifyAdmin_(payload.token);
    let result;
    if (payload.action === "authorize") result = "Admin access verified.";
    else if (payload.action === "save") result = saveWriting_(payload.item);
    else if (payload.action === "delete") result = deleteWriting_(payload.id);
    else throw new Error("Unsupported action.");
    return postResponse_({ nonce: payload.nonce, ok: true, message: result });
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
    createdAt: row[8]
  })).sort((a, b) => b.createdAt.localeCompare(a.createdAt));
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
    createdAt: cleanText_(source.createdAt, 20)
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
