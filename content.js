// Autofill engine for the TTD darshan booking forms.
//
// The form is React-rendered, so values must be set via the native value setter
// and accompanied by bubbling input/change/blur events for React to register them.
// Field names vary across pages, so each canonical field maps to a list of name
// "variants" matched case-insensitively. Pilgrim rows are located by a cascade of
// selectors with a name-token grouping fallback that survives class-name changes.

// The fill engine (smartfill.js) runs in the page's MAIN world: an extension's own sandbox cannot see the
// form's React handlers/stored values. We talk to it through DOM events carrying JSON.
function callMain(op, args, timeoutMs = 30000) {
  return new Promise((resolve) => {
    const id = Math.random().toString(36).slice(2) + Date.now().toString(36);
    const onRes = (e) => {
      let d; try { d = JSON.parse(e.detail); } catch (_) { return; }
      if (!d || d.id !== id) return;
      document.removeEventListener("__ttd_res", onRes); clearTimeout(timer); resolve(d.res);
    };
    const timer = setTimeout(() => { document.removeEventListener("__ttd_res", onRes); resolve(null); }, timeoutMs);
    document.addEventListener("__ttd_res", onRes);
    document.dispatchEvent(new CustomEvent("__ttd_req", { detail: JSON.stringify({ id, op, args: args || {} }) }));
  });
}
function visibleEl(el) {
  if (el.closest("[hidden],[aria-hidden='true']")) return false;
  const cs = getComputedStyle(el);
  if (cs.display === "none" || cs.visibility === "hidden") return false;
  if (/jsdom/i.test(navigator.userAgent)) return true;
  const r = el.getBoundingClientRect();
  return el.getClientRects().length > 0 && r.width > 0 && r.height > 0;
}

const PILGRIM_FIELDS = [
  { canonical: "name", variants: ["name", "fname", "fName", "firstName", "pilgrimName", "fullName"] },
  { canonical: "age", variants: ["age", "pilgrimAge", "years"] },
  { canonical: "gender", variants: ["gender", "sex", "pilgrimGender"] },
  { canonical: "idProofType", variants: ["idType", "photoIdType", "idProofType", "idCardType", "proofS", "selectedProof"] },
  { canonical: "idNumber", variants: ["idNumber", "idProofNumber", "photoIdNumber", "cardNumber", "proofId", "photoId"] },
];

const GENERAL_FIELDS = [
  { canonical: "email", variants: ["email", "pilgrimEmail", "emailAddress", "contactEmail"] },
  { canonical: "city", variants: ["city", "pilgrimCity", "townCity"] },
  { canonical: "state", variants: ["state", "pilgrimState", "stateName"] },
  { canonical: "country", variants: ["country", "pilgrimCountry", "countryName"] },
  { canonical: "pincode", variants: ["pincode", "pilgrimPincode", "zipCode", "postalCode", "pin"] },
  { canonical: "gothram", variants: ["gothram", "gotra", "pilgrimGothram"] },
];

const FORM_VARIANTS = [
  { name: "pilgrim_only", requiredFields: ["name", "age", "gender", "idProofType", "idNumber"], fieldMappings: PILGRIM_FIELDS },
  { name: "general_details", requiredFields: ["email", "city", "state", "country", "pincode"], fieldMappings: GENERAL_FIELDS },
  { name: "full_form", requiredFields: ["name", "age", "gender", "idProofType", "idNumber", "email", "city", "state", "country", "pincode"], fieldMappings: [...PILGRIM_FIELDS, ...GENERAL_FIELDS] },
];

const PILGRIM_NAME_TOKENS = [
  "fname", "name", "firstName", "fullName", "age", "years", "gender", "sex",
  "photoIdType", "idType", "idProofType", "proofS", "selectedProof",
  "idProofNumber", "idNumber", "photoIdNumber", "proofId", "photoId", "cardNumber",
];

const DROPDOWN_OPEN_WAIT_MS = 100;
const DROPDOWN_SELECT_WAIT_MS = 50;

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function getVariants(canonical, fieldList) {
  const field = fieldList.find((f) => f.canonical === canonical);
  return field ? field.variants : [canonical];
}

function nameMatchesPilgrimToken(name) {
  return PILGRIM_NAME_TOKENS.some((token) => name.toLowerCase().includes(token.toLowerCase()));
}

// Fallback row detection: gather pilgrim-like inputs, group them by their `id`
// attribute (TTD reuses one numeric id per pilgrim row), then for each group climb
// to the tightest ancestor that contains exactly that group's inputs and no other
// group's. Domain-agnostic, so it works even when class names differ between portals.
function groupInputsByContainer() {
  const allInputs = Array.from(document.querySelectorAll("input")).filter((i) => visibleEl(i));
  const matching = allInputs.filter((input) => {
    const name = input.getAttribute("name");
    return name ? nameMatchesPilgrimToken(name) : false;
  });

  const byId = new Map();
  matching.forEach((input) => {
    const id = input.getAttribute("id");
    if (id !== null) {
      if (!byId.has(id)) byId.set(id, []);
      byId.get(id).push(input);
    }
  });

  const groups = Array.from(byId.entries())
    .filter(([, inputs]) => inputs.length >= 3)
    .sort(([idA], [idB]) => {
      const numA = parseInt(idA);
      const numB = parseInt(idB);
      return !isNaN(numA) && !isNaN(numB) ? numA - numB : idA.localeCompare(idB);
    });

  if (groups.length === 0) return [];

  const rows = [];
  groups.forEach(([id, inputs]) => {
    let ancestor = inputs[0].parentElement;
    let depth = 0;
    while (ancestor && depth < 15) {
      const containsAll = inputs.every((input) => ancestor.contains(input));
      const foreignInputs = Array.from(ancestor.querySelectorAll("input"))
        .filter((input) => {
          const name = input.getAttribute("name");
          return name && nameMatchesPilgrimToken(name);
        })
        .filter((input) => {
          const inputId = input.getAttribute("id");
          return inputId !== null && inputId !== id;
        });
      if (containsAll && foreignInputs.length === 0) {
        rows.push(ancestor);
        break;
      }
      ancestor = ancestor.parentElement;
      depth++;
    }
  });
  return rows;
}

function findPilgrimRows() {
  const grouped = groupInputsByContainer();
  if (grouped.length > 0) return grouped;

  for (const selector of [".table_tr"]) {
    const rows = Array.from(document.querySelectorAll(selector)).filter(
      (el) => el.querySelectorAll("input, select").length >= 3
    );
    if (rows.length > 0) return rows;
  }

  for (const selector of [
    '[class*="pilDetails_mainContainer"]',
    '[class*="pilgrimDetails_container"]',
    '[class*="pilgrim"][class*="row"]',
  ]) {
    const rows = Array.from(document.querySelectorAll(selector)).filter((el) => {
      const hasField = el.querySelector("input, select, textarea") !== null;
      const hasSiblings = (el.parentElement?.querySelectorAll(selector) || []).length > 1;
      return hasField || hasSiblings;
    });
    if (rows.length > 0) return rows;
  }

  for (const selector of ['[id*="pilgrim" i]']) {
    const rows = Array.from(document.querySelectorAll(selector));
    if (rows.length > 0) return rows;
  }

  return [];
}

function detectFormType() {
  for (const formVariant of FORM_VARIANTS) {
    let matched = 0;
    for (const canonical of formVariant.requiredFields) {
      const variants = getVariants(canonical, formVariant.fieldMappings);
      for (const variant of variants) {
        if (document.querySelector(`input[name="${variant}" i], input[name*="${variant}" i]`)) {
          matched++;
          break;
        }
      }
    }
    if (matched >= formVariant.requiredFields.length * 0.5) return formVariant;
  }
  return null;
}

function setNativeValue(input, value) {
  Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value")?.set?.call(input, value);
}

function dispatchFieldEvents(el) {
  el.dispatchEvent(new Event("input", { bubbles: true }));
  el.dispatchEvent(new Event("change", { bubbles: true }));
  el.dispatchEvent(new Event("blur", { bubbles: true }));
}

function firstVisible(scope, selector) {
  const all = Array.from(scope.querySelectorAll(selector));
  const vis = all.filter((e) => visibleEl(e));
  return vis[0] || null;
}

function fillInputBySelector(scope, selector, value, allowDisabled = false) {
  const input = firstVisible(scope, selector);
  if (!input || value == null) return false;
  if (String(input.value || "").trim()) return false; // never overwrite
  if (/^(password|search|submit|button|checkbox|radio|hidden|file)$/i.test(input.type)) return false;
  if (/user|login|search|otp|captcha|mobile|phone/i.test((input.name || "") + " " + (input.id || ""))) return false;
  const wasDisabled = input.disabled;
  const wasReadOnly = input.readOnly;
  if (allowDisabled && wasDisabled) input.disabled = false;
  if (wasReadOnly) input.readOnly = false;
  setNativeValue(input, value);
  dispatchFieldEvents(input);
  if (wasReadOnly) input.readOnly = true;
  if (allowDisabled && wasDisabled) input.disabled = true;
  return String(input.value) === String(value); // only count it if the site kept the value
}

function fillTextField(scope, canonical, value, fieldList, allowDisabled = false) {
  if (value == null || value === "") return { field: canonical, filled: false, reason: "Empty value" };
  for (const variant of getVariants(canonical, fieldList)) {
    if (
      fillInputBySelector(scope, `input[name="${variant}" i]`, value, allowDisabled) ||
      fillInputBySelector(scope, `input[name*="${variant}" i]`, value, allowDisabled)
    ) {
      return { field: canonical, filled: true, value };
    }
  }
  return { field: canonical, filled: false, reason: "Field not found" };
}

function fillNativeSelect(scope, selector, value) {
  const select = firstVisible(scope, selector);
  if (!select || value == null) return false;
  const target = value.toLowerCase().trim();
  const option = Array.from(select.options).find(
    (opt) => opt.text.toLowerCase().trim() === target || opt.value.toLowerCase().trim() === target
  );
  if (!option) return false;
  select.value = option.value;
  dispatchFieldEvents(select);
  return true;
}

async function fillCustomDropdown(scope, selector, value) {
  const input = firstVisible(scope, selector);
  if (!input || value == null) return false;
  if (input.closest("a, button, nav, header, footer")) return false;
  input.click();
  await wait(DROPDOWN_OPEN_WAIT_MS);
  const dropdown = input.parentElement?.querySelector(".dropdown_scroll");
  if (!dropdown) return false;
  const target = value.toLowerCase().trim();
  const option = Array.from(dropdown.querySelectorAll("li")).find(
    (li) => li.textContent?.trim().toLowerCase() === target && !li.querySelector("a, button") && !li.closest("a")
  );
  if (!option) return false;
  option.click();
  await wait(DROPDOWN_SELECT_WAIT_MS);
  return true;
}

async function fillDropdownField(scope, canonical, value, fieldList) {
  if (value == null || value === "") return { field: canonical, filled: false, reason: "Empty value" };
  for (const variant of getVariants(canonical, fieldList)) {
    if (
      fillNativeSelect(scope, `select[name="${variant}" i]`, value) ||
      fillNativeSelect(scope, `select[name*="${variant}" i]`, value) ||
      (await fillCustomDropdown(scope, `input[name="${variant}" i]`, value)) ||
      (await fillCustomDropdown(scope, `input[name*="${variant}" i]`, value))
    ) {
      return { field: canonical, filled: true, value };
    }
  }
  return { field: canonical, filled: false, reason: "Dropdown field not found" };
}

function fillGeneralDetails(general) {
  const results = [];
  results.push(fillTextField(document, "email", general.email, GENERAL_FIELDS));
  results.push(fillTextField(document, "city", general.city, GENERAL_FIELDS));
  results.push(fillTextField(document, "state", general.state, GENERAL_FIELDS));
  results.push(fillTextField(document, "country", general.country, GENERAL_FIELDS));
  results.push(fillTextField(document, "pincode", general.pincode, GENERAL_FIELDS));
  if (general.gothram) results.push(fillTextField(document, "gothram", general.gothram, GENERAL_FIELDS));
  return results;
}

async function fillPilgrimRow(row, pilgrim) {
  const results = [];
  const safe = async (field, fn) => { try { results.push(await fn()); } catch (e) { results.push({ field, filled: false, reason: String(e) }); } };
  await safe("name", () => fillTextField(row, "name", pilgrim.name, PILGRIM_FIELDS));
  await safe("age", () => fillTextField(row, "age", pilgrim.age, PILGRIM_FIELDS));
  await safe("gender", () => fillDropdownField(row, "gender", pilgrim.gender, PILGRIM_FIELDS));
  await safe("idProofType", () => fillDropdownField(row, "idProofType", pilgrim.idProofType, PILGRIM_FIELDS));
  await safe("idNumber", () => fillTextField(row, "idNumber", pilgrim.idNumber, PILGRIM_FIELDS));
  return results;
}

async function fillSinglePilgrim(pilgrim) {
  const rows = findPilgrimRows();
  let target;

  const focused = document.activeElement;
  if (focused) target = rows.find((row) => row.contains(focused));

  if (!target) {
    target = rows.find((row) => {
      for (const variant of getVariants("name", PILGRIM_FIELDS)) {
        const input = row.querySelector(`input[name="${variant}" i], input[name*="${variant}" i]`);
        if (input && !input.value?.trim()) return true;
      }
      return false;
    });
  }

  if (!target && rows.length > 0) target = rows[0];

  return target ? { success: true, results: await fillPilgrimRow(target, pilgrim) } : { success: false };
}

async function fillAll({ general, pilgrims }) {
  general = general || {}; pilgrims = pilgrims || [];
  const generalResults = [];
  // 1) Label-based fill (primary). Fills only empty boxes; each field is skipped on error.
  try {
    const g = (await callMain("general", { general })) || 0;
    for (let i = 0; i < g; i++) generalResults.push({ field: "label", filled: true });
  } catch (e) { console.warn("TTD general (label) failed", e); }
  let smart = null;
  try { smart = await callMain("fill", { pilgrims }); } catch (e) { console.warn("TTD pilgrims (label) failed", e); }

  // 2) Name-based fill (original repo logic) only for gaps. It never overwrites a filled box.
  try { generalResults.push(...fillGeneralDetails(general).filter((r) => r.filled)); } catch (e) { console.warn(e); }
  let nameResults = [], skippedPilgrims = 0;
  const smartFoundRows = !!(smart && (smart.rowCount > 0 || (await callMain("anyRows"))));
  if (!smartFoundRows) {
    let rows = [];
    try { rows = findPilgrimRows(); } catch (e) { console.warn(e); }
    for (let i = 0; i < pilgrims.length; i++) {
      if (!rows[i]) { skippedPilgrims++; continue; }
      try { nameResults.push(await fillPilgrimRow(rows[i], pilgrims[i])); }
      catch (e) { console.warn("TTD row", i, e); nameResults.push([]); }
    }
  }
  if (smartFoundRows) {
    return {
      generalResults,
      pilgrimResults: smart.results.map((r) => Object.entries(r || {}).map(([field, filled]) => ({ field, filled }))),
      skippedPilgrims: Math.max(0, pilgrims.length - (smart.emptyRows || 0)),
    };
  }
  return { generalResults, pilgrimResults: nameResults, skippedPilgrims };
}

// One fill at a time (popup buttons, auto-fill and Alt+Shift+F share this lock): two fills clicking the same
// dropdowns would close each other's lists.
let __ttdQueue = Promise.resolve();
function exclusive(fn) {
  const run = __ttdQueue.then(fn, fn);
  __ttdQueue = run.catch(() => {});
  return run;
}
const GENERAL_KEYS = ["email", "city", "state", "country", "pincode", "gothram"];
const generalWanted = (g) => GENERAL_KEYS.filter((k) => g && String(g[k] || "").trim()).length;

// pilgrims.json is read by the background worker (never exposed to the page). Used only when the popup has no pilgrims.
async function loadFileData() {
  try {
    if (!chrome.runtime || !chrome.runtime.id) return null;
    return (await chrome.runtime.sendMessage({ type: "ttd_get_file_data" })) || null;
  } catch (_) { return null; }
}

const ON_TTD = /(^|\.)(ttdevasthanams|tirupatibalaji)\.ap\.gov\.in$/i.test(location.hostname);

chrome.runtime.onMessage.addListener((message, sender, sendResponse) => {
  if (!ON_TTD || sender.id !== chrome.runtime.id || sender.tab) return false; // popup only, TTD only
  if (!message || typeof message.action !== "string") return false;
  (async () => {
    try {
      if (message.action === "fill_general") {
        const g = message.data || {};
        const filled = await exclusive(async () => {
          let n = 0;
          try { n = (await callMain("general", { general: g })) || 0; } catch (e) { console.warn(e); }
          try { n += fillGeneralDetails(g).filter((r) => r.filled).length; } catch (e) { console.warn(e); }
          return n;
        });
        sendResponse({ status: `General details: ${filled} box(es) filled (${generalWanted(g)} saved; boxes already filled are left as is)` });
        return;
      }

      if (message.action === "fill_single_pilgrim" && message.data && Array.isArray(message.data.pilgrims)) {
        const list = message.data.pilgrims;
        const res = await exclusive(async () => {
          // next pilgrim whose name isn't already stored in a row
          const shown = new Set(Array.from(document.querySelectorAll("input")).map((i) => (i.value || "").toLowerCase().replace(/[^a-z0-9]/g, "")).filter(Boolean));
          const next = list.find((p) => !shown.has(String(p.name || "").toLowerCase().replace(/[^a-z0-9]/g, "")));
          if (!next) return { none: true };
          const smart = await callMain("fill", { pilgrims: [next] });
          return { next, smart };
        });
        if (res.none) { sendResponse({ status: "No pilgrim left to fill — all saved pilgrims are already in the form." }); return; }
        const s = res.smart;
        if (!s || !s.rowCount) { sendResponse({ status: "No empty pilgrim row found — select more persons on the site." }); return; }
        sendResponse({ status: `[v1.5] Filled ${res.next.name}: ${s.filled}/${s.total} fields` });
        return;
      }

      if (message.action === "fill_single_pilgrim") {
        const result = await fillSinglePilgrim(message.data);
        if (result.success && result.results) {
          const filled = result.results.filter((r) => r.filled).length;
          sendResponse({
            status: `Filled one pilgrim row: ${filled}/${result.results.length} fields`,
            results: result.results,
          });
        } else {
          sendResponse({ status: "No empty pilgrim row found", results: [] });
        }
        return;
      }

      if (message.action === "fill_all") {
        // Popup data wins; pilgrims.json is used only when the popup has no pilgrims.
        if (!message.data || !(message.data.pilgrims || []).length) {
          const fileData = await loadFileData();
          if (fileData) message.data = fileData;
        }
        const { generalResults, pilgrimResults, skippedPilgrims } = await exclusive(() => fillAll(message.data));
        const generalFilled = generalResults.filter((r) => r.filled).length;
        const totalPilgrimFields = pilgrimResults.reduce((sum, r) => sum + r.length, 0);
        const filledPilgrimFields = pilgrimResults.reduce((sum, r) => sum + r.filter((f) => f.filled).length, 0);
        let status = `[v1.5] Form filled - Pilgrims: ${filledPilgrimFields}/${totalPilgrimFields} fields, General: ${generalFilled} newly filled`;
        if (filledPilgrimFields < totalPilgrimFields) status += " — check the empty boxes";
        if (skippedPilgrims > 0) status += ` (${skippedPilgrims} pilgrim(s) skipped - not enough rows)`;
        sendResponse({ status, generalResults, pilgrimResults, skippedPilgrims });
        return;
      }

      if (message.action === "inspect_page") {
        const rows = findPilgrimRows();
        const inputs = document.querySelectorAll("input");
        sendResponse({
          status: `Page inspection complete - Found ${rows.length} pilgrim rows, ${inputs.length} total inputs`,
          pilgrimRowsFound: rows.length,
          totalInputFields: inputs.length,
        });
        return;
      }

      sendResponse({ status: "Unknown action" });
    } catch (err) {
      sendResponse({ status: `Error: ${err instanceof Error ? err.message : String(err)}` });
    }
  })();
  return true;
});

// ---- Added: instant auto-fill when the pilgrim form appears + Alt+Shift+F shortcut ----
(function autoFillWatcher() {
  if (!ON_TTD) return; // never auto-fill anywhere else
  let lastRowCount = 0;
  let filling = false;
  let lastFillAt = 0;

  function toast(msg) {
    try {
      let el = document.getElementById("__ttd_af_toast");
      if (!el) {
        el = document.createElement("div");
        el.id = "__ttd_af_toast";
        el.style.cssText = "position:fixed;top:12px;right:12px;z-index:2147483647;background:#1b5e20;color:#fff;padding:10px 14px;border-radius:8px;font:600 14px sans-serif;box-shadow:0 4px 12px rgba(0,0,0,.3)";
        document.body.appendChild(el);
      }
      el.textContent = msg;
      clearTimeout(el._t);
      el._t = setTimeout(() => el.remove(), 5000);
    } catch (_) {}
  }

  const alive = () => { try { return !!(chrome.runtime && chrome.runtime.id && chrome.storage && chrome.storage.local); } catch (_) { return false; } };
  function getSaved() {
    if (!alive()) { try { observer.disconnect(); } catch (_) {} return Promise.resolve({ pilgrims: [], general: {}, auto: false, dead: true }); }
    return new Promise((resolve) =>
      chrome.storage.local.get(["ttdPilgrims", "ttdGeneral", "ttdAutoFill"], async (r) => {
        const auto = r.ttdAutoFill !== false;
        if ((r.ttdPilgrims || []).length) return resolve({ pilgrims: r.ttdPilgrims, general: r.ttdGeneral || {}, auto });
        const fileData = await loadFileData(); // fallback only when the popup has no pilgrims
        if (fileData) return resolve({ ...fileData, auto });
        resolve({ pilgrims: [], general: r.ttdGeneral || {}, auto });
      })
    );
  }

  function rowsHaveEmptyName(rows) {
    return rows.some((row) =>
      getVariants("name", PILGRIM_FIELDS).some((v) => {
        const i = row.querySelector(`input[name="${v}" i], input[name*="${v}" i]`);
        return i && !i.value?.trim();
      })
    );
  }

  async function runFill(reason) {
    if (filling) return;
    filling = true;
    try {
      const data = await getSaved();
      if (data.dead) { toast("TTD Autofill was updated — refresh this page (Cmd+R) to use it."); return; }
      if (!data.pilgrims.length) { toast("TTD Autofill: no pilgrims saved"); return; }
      const res = await exclusive(() => fillAll(data));
      const total = res.pilgrimResults.reduce((s, r) => s + r.length, 0);
      const ok = res.pilgrimResults.reduce((s, r) => s + r.filter((f) => f.filled).length, 0);
      lastFillAt = Date.now();
      toast(`TTD Autofill v1.5 (${reason}): ${ok}/${total} pilgrim fields filled` +
        (res.skippedPilgrims ? ` — ${res.skippedPilgrims} skipped (select more persons)` : "") +
        ". Solve CAPTCHA & submit.");
    } catch (e) {
      toast("TTD Autofill error: " + e.message);
    } finally {
      filling = false;
    }
  }

  let scheduled = null;
  const observer = new MutationObserver(() => {
    if (scheduled) return;
    scheduled = setTimeout(async () => {
      scheduled = null;
      if (!alive()) { observer.disconnect(); return; }
      let rows = findPilgrimRows();
      if (rows.length === 0) { const n = (await callMain("rowCount", {}, 3000)) || 0; rows = new Array(n).fill(document.body); }
      if (rows.length === 0) { lastRowCount = 0; return; }
      const grew = rows.length > lastRowCount;
      lastRowCount = rows.length;
      if (!grew || Date.now() - lastFillAt < 1500) return;
      if (rows[0] !== document.body && !rowsHaveEmptyName(rows)) return;
      const { auto } = await getSaved();
      if (auto) runFill("auto");
    }, 150);
  });
  observer.observe(document.documentElement, { childList: true, subtree: true });

  document.addEventListener("keydown", (e) => {
    if (e.altKey && e.shiftKey && (e.key === "F" || e.key === "f" || e.code === "KeyF")) {
      e.preventDefault();
      runFill("Alt+Shift+F");
    }
  }, true);
})();
