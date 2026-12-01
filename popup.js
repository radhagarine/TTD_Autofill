const MAX_PILGRIMS = 10;
const BACKUP_APP_ID = "ttd-booking-autofill";
const BACKUP_SCHEMA_VERSION = 1;
const STORAGE_KEYS = { pilgrims: "ttdPilgrims", general: "ttdGeneral" };
const GENDERS = ["Male", "Female", "Transgender"];
const ID_PROOFS = ["Aadhaar Card", "Passport"];
const DISCLAIMER =
  "This is an independent third-party tool. Not affiliated with, endorsed by, or connected to Tirumala Tirupati Devasthanams (TTD).";

const DEFAULT_GENERAL = { email: "", city: "", state: "", country: "India", pincode: "", gothram: "" };
const DEFAULT_PILGRIM = { name: "", age: "", gender: "Male", idProofType: "Aadhaar Card", idNumber: "" };

const state = {
  general: { ...DEFAULT_GENERAL },
  pilgrims: [],
  view: "list", // "list" | "pilgrim_form"
  draft: null, // pilgrim being added/edited
  editingId: null, // id of pilgrim being edited, or null when adding
  formError: "",
};

// --- DOM helper -----------------------------------------------------------
function el(tag, props = {}, children = []) {
  const node = document.createElement(tag);
  for (const [key, value] of Object.entries(props)) {
    if (key === "class") node.className = value;
    else if (key === "text") node.textContent = value;
    else if (key.startsWith("on") && typeof value === "function") node.addEventListener(key.slice(2), value);
    else if (value !== null && value !== undefined) node.setAttribute(key, value);
  }
  for (const child of [].concat(children)) {
    if (child == null) continue;
    node.appendChild(typeof child === "string" ? document.createTextNode(child) : child);
  }
  return node;
}

// --- Storage --------------------------------------------------------------
function loadFromStorage() {
  return new Promise((resolve) => {
    chrome.storage.local.get([STORAGE_KEYS.pilgrims, STORAGE_KEYS.general], (data) => {
      state.pilgrims = Array.isArray(data[STORAGE_KEYS.pilgrims])
        ? data[STORAGE_KEYS.pilgrims].slice(0, MAX_PILGRIMS)
        : [];
      state.general = { ...DEFAULT_GENERAL, ...(data[STORAGE_KEYS.general] || {}) };
      resolve();
    });
  });
}

function persist() {
  chrome.storage.local.set({
    [STORAGE_KEYS.pilgrims]: state.pilgrims.slice(0, MAX_PILGRIMS),
    [STORAGE_KEYS.general]: state.general,
  });
}

// --- Status ---------------------------------------------------------------
let statusTimer = null;
function setStatus(text, kind = "") {
  const node = document.getElementById("status");
  if (!node) return;
  node.textContent = text;
  node.className = "status" + (kind ? " " + kind : "");
  if (statusTimer) clearTimeout(statusTimer);
  if (text) statusTimer = setTimeout(() => setStatus(""), 30000);
}

// --- Messaging to content script -----------------------------------------
async function sendToPage(message) {
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id) {
    setStatus("No active tab found.", "err");
    return;
  }
  // Never send pilgrim data to anything but the TTD site. (tab.url is only visible for TTD tabs.)
  let host = "";
  try { host = new URL(tab.url || "").hostname; } catch (_) {}
  if (!/(^|\.)(ttdevasthanams|tirupatibalaji)\.ap\.gov\.in$/i.test(host)) {
    setStatus("This tab is not the TTD booking site — nothing was sent.", "err");
    return;
  }
  try {
    const resp = await chrome.tabs.sendMessage(tab.id, message);
    showResponse(resp);
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (!msg.includes("Could not establish connection")) {
      setStatus("Autofill failed: " + msg, "err");
      return;
    }
    if (globalThis.chrome?.scripting) {
      try {
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["smartfill.js"], world: "MAIN" });
        await chrome.scripting.executeScript({ target: { tabId: tab.id }, files: ["content.js"] });
        const resp = await chrome.tabs.sendMessage(tab.id, message);
        showResponse(resp);
      } catch (e2) {
        setStatus("Open the TTD booking page first, then try again.", "err");
      }
    } else {
      setStatus("Autofill script is not loaded on this page. Reload the tab and try again.", "err");
    }
  }
}

function showResponse(resp) {
  if (!resp || !resp.status) {
    setStatus("No response from page.", "err");
    return;
  }
  const kind = resp.status.startsWith("Error") || resp.status.startsWith("No ") ? "err" : "ok";
  setStatus(resp.status, kind);
}

// --- Actions --------------------------------------------------------------
function startAddPilgrim() {
  if (state.pilgrims.length >= MAX_PILGRIMS) return;
  state.draft = { ...DEFAULT_PILGRIM };
  state.editingId = null;
  state.formError = "";
  state.view = "pilgrim_form";
  render();
}

function startEditPilgrim(id) {
  const pilgrim = state.pilgrims.find((p) => p.id === id);
  if (!pilgrim) return;
  state.draft = { ...pilgrim };
  state.editingId = id;
  state.formError = "";
  state.view = "pilgrim_form";
  render();
}

function deletePilgrim(id) {
  if (!confirm("Remove pilgrim?")) return;
  state.pilgrims = state.pilgrims.filter((p) => p.id !== id);
  persist();
  render();
}

function movePilgrim(id, delta) {
  const i = state.pilgrims.findIndex((p) => p.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= state.pilgrims.length) return;
  [state.pilgrims[i], state.pilgrims[j]] = [state.pilgrims[j], state.pilgrims[i]];
  persist();
  render();
}

function savePilgrim() {
  const d = state.draft;
  if (!d.name.trim() || !d.age.toString().trim() || !d.idNumber.trim()) {
    state.formError = "Please fill all required fields (*).";
    render();
    return;
  }
  const ageNum = Number(String(d.age).trim());
  if (!Number.isInteger(ageNum) || ageNum < 1 || ageNum > 120) {
    state.formError = "Age must be a whole number between 1 and 120.";
    render();
    return;
  }
  if (!/^[A-Za-z][A-Za-z .]*$/.test(d.name.trim())) {
    state.formError = "Name can contain only letters, spaces and dots (TTD rejects digits/symbols).";
    render();
    return;
  }
  if (d.idProofType === "Aadhaar Card" && /^\d{12}$/.test(d.idNumber.trim()) && !verhoeffOk(d.idNumber.trim())) {
    state.formError = "This Aadhaar number looks invalid (checksum fails) — TTD will reject it. Please re-check.";
    render();
    return;
  }
  if (d.idProofType === "Aadhaar Card" && !/^\d{12}$/.test(d.idNumber.trim())) {
    state.formError = "Aadhaar number must be exactly 12 digits.";
    render();
    return;
  }

  if (state.editingId) {
    state.pilgrims = state.pilgrims.map((p) => (p.id === state.editingId ? { ...d, id: state.editingId } : p));
  } else if (state.pilgrims.length < MAX_PILGRIMS) {
    state.pilgrims.push({ ...d, id: crypto.randomUUID() });
  }
  persist();
  state.view = "list";
  state.draft = null;
  state.editingId = null;
  render();
}

function cancelPilgrimForm() {
  state.view = "list";
  state.draft = null;
  state.editingId = null;
  state.formError = "";
  render();
}

function backupTimestamp() {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}_${pad(d.getHours())}-${pad(
    d.getMinutes()
  )}-${pad(d.getSeconds())}`;
}

// Aadhaar numbers carry a Verhoeff check digit; TTD validates it.
function verhoeffOk(num) {
  const d = [[0,1,2,3,4,5,6,7,8,9],[1,2,3,4,0,6,7,8,9,5],[2,3,4,0,1,7,8,9,5,6],[3,4,0,1,2,8,9,5,6,7],[4,0,1,2,3,9,5,6,7,8],[5,9,8,7,6,0,4,3,2,1],[6,5,9,8,7,1,0,4,3,2],[7,6,5,9,8,2,1,0,4,3],[8,7,6,5,9,3,2,1,0,4],[9,8,7,6,5,4,3,2,1,0]];
  const pm = [[0,1,2,3,4,5,6,7,8,9],[1,5,7,6,2,8,3,0,9,4],[5,8,0,3,7,9,6,1,4,2],[8,9,1,6,0,4,3,5,2,7],[9,4,5,3,1,2,6,8,7,0],[4,2,8,6,5,7,3,9,0,1],[2,7,9,3,8,0,6,4,1,5],[7,0,4,6,9,1,3,2,5,8]];
  let c = 0;
  const digits = num.split("").reverse().map(Number);
  for (let i = 0; i < digits.length; i++) c = d[c][pm[i % 8][digits[i]]];
  return c === 0;
}

function exportData() {
  const payload = {
    app: BACKUP_APP_ID,
    schemaVersion: BACKUP_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    general: state.general,
    pilgrims: state.pilgrims,
  };
  const blob = new Blob([JSON.stringify(payload, null, 2)], { type: "application/json" });
  const url = URL.createObjectURL(blob);
  const a = el("a", { href: url, download: `ttd-autofill-backup-${backupTimestamp()}.json` });
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
  setStatus("Backup downloaded. It contains ID numbers — keep it private and don't upload/commit it.", "ok");
}

function importData(file) {
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      const newerVersion = typeof parsed.schemaVersion === "number" && parsed.schemaVersion > BACKUP_SCHEMA_VERSION;
      if (parsed.general && typeof parsed.general === "object") {
        state.general = { ...DEFAULT_GENERAL, ...parsed.general };
      }
      if (Array.isArray(parsed.pilgrims)) {
        state.pilgrims = parsed.pilgrims.slice(0, MAX_PILGRIMS).map((p) => ({
          ...DEFAULT_PILGRIM,
          ...p,
          id: p.id || crypto.randomUUID(),
        }));
      }
      persist();
      render();
      if (newerVersion) {
        setStatus("Imported from a newer backup version — known fields only.", "err");
      } else {
        setStatus("Data imported.", "ok");
      }
    } catch (e) {
      setStatus("Import failed: invalid JSON file.", "err");
    }
  };
  reader.readAsText(file);
}

// --- Rendering ------------------------------------------------------------
function textField(labelText, key, opts = {}) {
  const target = opts.target;
  const input = el("input", {
    type: opts.type || "text",
    value: target[key] ?? "",
    placeholder: opts.placeholder || "",
    oninput: (e) => {
      target[key] = e.target.value;
      if (opts.onInput) opts.onInput(e);
    },
  });
  return el("div", { class: "field" }, [
    el("label", {}, [labelText, opts.required ? el("span", { class: "req", text: " *" }) : null]),
    input,
  ]);
}

function selectField(labelText, key, options, target, onChange) {
  const select = el(
    "select",
    {
      onchange: (e) => {
        target[key] = e.target.value;
        if (onChange) onChange(e);
      },
    },
    options.map((o) => el("option", { value: o, selected: target[key] === o ? "selected" : null }, [o]))
  );
  return el("div", { class: "field" }, [
    el("label", {}, [labelText, el("span", { class: "req", text: " *" })]),
    select,
  ]);
}

function renderGeneralCard() {
  const g = state.general;
  const onSave = () => {
    persist();
    setStatus("General details saved.", "ok");
  };
  return el("div", { class: "card" }, [
    el("div", { class: "section-title" }, ["General Details"]),
    textField("Email", "email", { target: g, type: "email", onInput: persist }),
    el("div", { class: "row-2" }, [
      textField("City", "city", { target: g, onInput: persist }),
      textField("State", "state", { target: g, onInput: persist }),
    ]),
    el("div", { class: "row-2" }, [
      textField("Country", "country", { target: g, onInput: persist }),
      textField("Pincode", "pincode", { target: g, onInput: persist }),
    ]),
    textField("Gothram", "gothram", { target: g, onInput: persist }),
    el("button", { class: "btn btn-ghost btn-block", style: "margin-top:10px", onclick: onSave }, ["Save"]),
    el("p", { class: "note", style: "margin-top:8px" }, ["Your data is stored locally on this device only"]),
  ]);
}

function renderPilgrimRow(pilgrim, index) {
  return el("div", { class: "pilgrim" }, [
    el("div", { class: "pilgrim-info" }, [
      el("div", { class: "pilgrim-name", text: pilgrim.name || "(unnamed)" }),
      el("div", {
        class: "pilgrim-sub",
        text: `${pilgrim.age ? "Age " + pilgrim.age + " · " : ""}${pilgrim.gender} · ${pilgrim.idProofType}`,
      }),
    ]),
    el("div", { class: "pilgrim-actions" }, [
      el("button", {
        class: "icon-btn",
        title: "Move up",
        disabled: index === 0 ? "disabled" : null,
        onclick: () => movePilgrim(pilgrim.id, -1),
        text: "▲",
      }),
      el("button", {
        class: "icon-btn",
        title: "Move down",
        disabled: index === state.pilgrims.length - 1 ? "disabled" : null,
        onclick: () => movePilgrim(pilgrim.id, 1),
        text: "▼",
      }),
      el("button", { class: "icon-btn", title: "Edit", onclick: () => startEditPilgrim(pilgrim.id), text: "✎" }),
      el("button", {
        class: "icon-btn danger",
        title: "Delete",
        onclick: () => deletePilgrim(pilgrim.id),
        text: "✕",
      }),
    ]),
  ]);
}

function renderPilgrimsCard() {
  const atMax = state.pilgrims.length >= MAX_PILGRIMS;
  const list = state.pilgrims.length
    ? state.pilgrims.map((p, i) => renderPilgrimRow(p, i))
    : [el("div", { class: "empty" }, ["No pilgrims saved yet. Add one to get started."])];

  return el("div", { class: "card" }, [
    el("div", { class: "section-title" }, [
      `Pilgrims (${state.pilgrims.length})`,
      el("button", {
        class: "btn btn-primary btn-sm",
        disabled: atMax ? "disabled" : null,
        title: atMax ? `Maximum ${MAX_PILGRIMS} pilgrims` : "",
        onclick: startAddPilgrim,
        text: "+ Add Pilgrim",
      }),
    ]),
    ...list,
  ]);
}

function renderBackupCard() {
  return el("div", { class: "card" }, [
    el("div", { class: "section-title" }, ["Backup"]),
    el("div", { class: "backup-row" }, [
      el("button", { class: "btn btn-ghost", onclick: exportData }, ["Export JSON"]),
      el("label", { class: "btn btn-ghost", style: "text-align:center" }, [
        "Import JSON",
        el("input", {
          type: "file",
          accept: "application/json",
          style: "display:none",
          onchange: (e) => {
            if (e.target.files[0]) importData(e.target.files[0]);
            e.target.value = "";
          },
        }),
      ]),
    ]),
  ]);
}

function renderPilgrimForm() {
  const d = state.draft;
  const placeholder = d.idProofType === "Aadhaar Card" ? "Enter 12-digit Aadhaar number" : "Enter passport number";
  return el("div", { class: "card" }, [
    el("div", { class: "section-title" }, [state.editingId ? "Edit Pilgrim" : "Add Pilgrim"]),
    textField("Name", "name", { target: d, required: true }),
    el("div", { class: "row-2" }, [
      textField("Age", "age", { target: d, type: "number", required: true }),
      selectField("Gender", "gender", GENDERS, d),
    ]),
    selectField("ID Proof", "idProofType", ID_PROOFS, d, render),
    textField("ID Number", "idNumber", { target: d, required: true, placeholder }),
    state.formError ? el("div", { class: "error" }, [state.formError]) : null,
    el("div", { class: "btn-group" }, [
      el("button", { class: "btn btn-ghost", onclick: cancelPilgrimForm }, ["Cancel"]),
      el("button", { class: "btn btn-primary", onclick: savePilgrim }, ["Save"]),
    ]),
  ]);
}

function renderFooter() {
  return el("div", { class: "footer" }, [
    el("button", {
      class: "btn btn-primary btn-block",
      onclick: () => sendToPage({ action: "fill_all", data: { general: state.general, pilgrims: state.pilgrims } }),
      text: "Fill All Details",
    }),
    el("p", { class: "fill-sub" }, ["Auto-fills the TTD form using your saved data"]),
    el("div", { class: "fill-grid" }, [
      el("button", {
        class: "btn btn-ghost btn-sm",
        onclick: () => sendToPage({ action: "fill_general", data: state.general }),
        text: "General Only",
      }),
      el("button", {
        class: "btn btn-ghost btn-sm",
        onclick: () => sendToPage({ action: "fill_single_pilgrim", data: { pilgrims: state.pilgrims } }),
        disabled: state.pilgrims.length === 0 ? "disabled" : null,
        text: "Fill One",
      }),
      el("button", {
        class: "btn btn-ghost btn-sm",
        onclick: () => sendToPage({ action: "inspect_page" }),
        text: "Inspect",
      }),
    ]),
    el("div", { id: "status", class: "status" }, []),
  ]);
}

function render() {
  const root = document.getElementById("root");
  root.innerHTML = "";

  root.appendChild(
    el("div", { class: "header" }, [
      el("img", { class: "header-icon", src: "icons/icon48.png", alt: "" }),
      el("span", { text: "TTD Booking Autofill" }),
    ])
  );
  root.appendChild(el("div", { class: "banner" }, [DISCLAIMER]));

  const content = el("div", { class: "content" }, []);
  if (state.view === "pilgrim_form") {
    content.appendChild(renderPilgrimForm());
  } else {
    content.appendChild(renderGeneralCard());
    content.appendChild(renderPilgrimsCard());
    content.appendChild(renderBackupCard());
  }
  root.appendChild(content);
  root.appendChild(renderFooter());
}

loadFromStorage().then(render);
