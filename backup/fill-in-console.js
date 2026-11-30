// BACKUP: paste into Chrome DevTools Console (Cmd+Option+J) on the TTD pilgrim-details page.
// 1) Edit the PILGRIMS below BEFORE 10 AM.  2) When the form appears, paste & press Enter.
// Gender: "Male"/"Female".  ID proof text must match the site's dropdown, e.g. "Aadhaar Card", "Passport".
const PILGRIMS = [
  { name: "FULL NAME 1", age: "40", gender: "Male",   idProofType: "Aadhaar Card", idNumber: "XXXXXXXXXXXX" },
  { name: "FULL NAME 2", age: "38", gender: "Female", idProofType: "Aadhaar Card", idNumber: "XXXXXXXXXXXX" },
];
const GENERAL = { email: "", city: "", state: "", country: "India", pincode: "" };

// Label-based autofill: finds pilgrim fields by visible label / placeholder / nearby text,
// so it does not depend on the site's internal field names. Fills only empty fields.
(function () {
  const W = (ms) => new Promise((r) => setTimeout(r, ms));
  const norm = (s) => (s || "").toString().toLowerCase().replace(/[^a-z0-9]+/g, "");
  const words = (s) => (s || "").toString().replace(/([a-z])([A-Z])/g, "$1 $2").replace(/[_\-.]+/g, " ").toLowerCase().replace(/\s+/g, " ").trim();
  const SKIP_TYPES = /^(hidden|checkbox|submit|button|password|file|image|reset|search|date)$/i;
  const EXCLUDE = /email|mobile|phone|user ?name|login|password|otp|captcha|city|state|country|pin ?code|zip|address|gothr|father|guardian|nominee|search|last name|surname|middle name|coupon|amount/;

  function visible(el) {
    if (el.closest("[hidden],[aria-hidden='true']")) return false;
    const cs = getComputedStyle(el);
    return cs.display !== "none" && cs.visibility !== "hidden";
  }
  function ownText(node) {
    let out = "";
    const walk = (n) => {
      if (n.nodeType === 3) { out += " " + n.nodeValue; return; }
      if (n.nodeType !== 1) return;
      if (/^(SELECT|OPTION|UL|LI|SCRIPT|STYLE|BUTTON)$/.test(n.tagName) || n.getAttribute("role") === "listbox" || n.getAttribute("role") === "option") return;
      n.childNodes.forEach(walk);
    };
    walk(node);
    return out.replace(/\s+/g, " ").trim();
  }
  function candidates() {
    const sel = "input, select, textarea, [role='combobox'], [aria-haspopup='listbox'], mat-select";
    let els = Array.from(document.querySelectorAll(sel)).filter((el) => {
      if (el.tagName === "INPUT" && SKIP_TYPES.test(el.type) ) return false;
      return visible(el);
    });
    // keep innermost: drop wrappers that contain another candidate
    els = els.filter((el) => !els.some((o) => o !== el && el.contains(o)));
    return els;
  }
  function describe(el) {
    const parts = [];
    ["name", "id", "placeholder", "aria-label", "formcontrolname", "title", "data-testid", "data-placeholder"].forEach((a) => parts.push(el.getAttribute(a) || ""));
    if (el.labels) el.labels.forEach((l) => parts.push(ownText(l)));
    const lb = el.getAttribute("aria-labelledby");
    if (lb) lb.split(/\s+/).forEach((id) => { const n = document.getElementById(id); if (n) parts.push(ownText(n)); });
    // climb while the ancestor holds only this control; collect its text + previous sibling text
    const all = candidates;
    let node = el, depth = 0;
    while (node.parentElement && depth < 4) {
      const p = node.parentElement;
      const controls = p.querySelectorAll("input:not([type=hidden]), select, textarea, [role='combobox'], mat-select");
      const ctrlCount = Array.from(controls).filter((c) => !(c.type === "radio" && el.type === "radio" && c.name === el.name)).length;
      if (ctrlCount > (el.type === "radio" ? 0 : 1)) break;
      node = p; depth++;
      parts.push(ownText(node).slice(0, 80));
    }
    let prev = node.previousElementSibling;
    if (prev && !prev.querySelector("input,select,textarea")) parts.push(ownText(prev).slice(0, 60));
    return words(parts.join(" | "));
  }
  function classify(el, d) {
    if (el.type === "radio") {
      const v = words((el.value || "") + " " + d);
      return /\b(male|female|m|f)\b|gender/.test(v) ? "gender" : null;
    }
    if (EXCLUDE.test(d) && !/pilgrim name|devotee name/.test(d)) return null;
    if (/((\bid\b|proof|card|aadh?aa?r|passport|document|photo id)\s*(no|num|number|#)\b)|id number|proof number|card number|proof id\b/.test(d)) return "idNumber";
    if (/(id|proof)\s*type|photo ?id|id ?proof|proof of identity|identity proof|document type|selected proof|\bproof\b/.test(d)) return "idProofType";
    if (/gender|\bsex\b/.test(d)) return "gender";
    if (/\bage\b|\byears?\b/.test(d)) return "age";
    if (/\bname\b|\bfname\b|full ?name/.test(d)) return "name";
    return null;
  }
  function isDropdown(el) {
    if (el.__ttdLabelBox) return true;
    return el.tagName === "SELECT" || el.tagName === "MAT-SELECT" || el.getAttribute("role") === "combobox" ||
      el.getAttribute("aria-haspopup") === "listbox" || (el.tagName === "INPUT" && el.readOnly);
  }
  function isEmpty(el) {
    if (el.__ttdLabelBox) { const txt = norm(ownText(el)).replace(norm(el.__ttdLabelBox), ""); return !txt || /select|choose/i.test(txt); }
    if (el.tagName === "SELECT") return el.selectedIndex <= 0 || /select|choose|^-+$/i.test(el.options[el.selectedIndex]?.text || "");
    if ("value" in el && el.tagName !== "MAT-SELECT") return !String(el.value || "").trim() || /^(select|choose)/i.test(el.value);
    return !el.textContent.trim() || /select|choose/i.test(el.textContent);
  }
  function optionMatches(text, value, field) {
    const t = norm(text), v = norm(value);
    if (!t || !v) return false;
    if (field === "gender") return t === v || (t.length === 1 && v.startsWith(t)) || t.startsWith(v);
    if (field === "idProofType") {
      const keys = /aadh|adha|uid/.test(v) ? ["aadh", "adhaar", "adhar", "uid"] : /passport/.test(v) ? ["passport"] : [v];
      return keys.some((k) => t.includes(k));
    }
    return t === v || t.includes(v);
  }
  const fire = (el, types) => types.forEach((t) => el.dispatchEvent(new (t.startsWith("mouse") || t === "click" ? MouseEvent : Event)(t, { bubbles: true, cancelable: true })));
  function setText(el, value) {
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const ro = el.readOnly, dis = el.disabled;
    if (ro) el.readOnly = false;
    el.focus?.();
    Object.getOwnPropertyDescriptor(proto, "value").set.call(el, value);
    fire(el, ["input", "change", "blur"]);
    if (ro) el.readOnly = true;
    return true;
  }
  async function setDropdown(el, value, field) {
    if (el.tagName === "SELECT") {
      const opt = Array.from(el.options).find((o) => optionMatches(o.text, value, field) || optionMatches(o.value, value, field));
      if (!opt) return false;
      el.value = opt.value; fire(el, ["input", "change", "blur"]); return true;
    }
    const before = new Set(document.querySelectorAll("*"));
    let target = el;
    if (el.__ttdLabelBox) {
      target = el.querySelector("[role='combobox'], [role='button'], [aria-haspopup], [class*='select' i], [class*='dropdown' i], [tabindex]") ||
        el.querySelector("svg")?.parentElement || el;
    }
    fire(target, ["focus", "mousedown", "mouseup", "click"]); target.focus?.();
    let opts = [];
    for (let tries = 0; tries < 6 && !opts.length; tries++) {
      await W(100);
      opts = Array.from(document.querySelectorAll("[role='option'], mat-option, li, [class*='option' i], [class*='item' i], div, span, p"))
        .filter((o) => o !== el && !o.contains(el) && visible(o) && o.children.length < 3 &&
          (o.textContent || "").trim().length < 40 && optionMatches(o.textContent, value, field) &&
          !(el.__ttdLabelBox && el.contains(o)) && !/^(INPUT|LABEL)$/.test(o.tagName));
      // prefer exact text, then newly-appeared nodes, then innermost
      const ex = opts.filter((o) => norm(o.textContent) === norm(value) || (field === "idProofType" && optionMatches(o.textContent, value, field)));
      if (ex.length) opts = ex;
      const fresh = opts.filter((o) => !before.has(o));
      if (fresh.length) opts = fresh;
      opts = opts.filter((o) => !opts.some((x) => x !== o && o.contains(x)));
    }
    // prefer an option near this control
    const near = opts.find((o) => el.parentElement?.parentElement?.contains(o)) || opts[opts.length - 1];
    if (!near) { fire(document.body, ["mousedown", "click"]); return false; }
    fire(near, ["mousedown", "mouseup", "click"]);
    await W(80);
    return true;
  }
  function setRadio(radios, value) {
    const r = radios.find((x) => optionMatches(x.value, value, "gender") || optionMatches(describe(x).split("|")[0], value, "gender") ||
      (x.labels && Array.from(x.labels).some((l) => optionMatches(l.textContent, value, "gender"))));
    if (!r) return false;
    r.click(); fire(r, ["change"]); return true;
  }

  function mapRows() {
    const rows = [];
    let cur = null;
    for (const el of candidates()) {
      const field = classify(el, describe(el));
      if (!field) continue;
      if (field === "name") { cur = {}; rows.push(cur); cur.name = el; continue; }
      if (!cur) continue;
      if (field === "gender" && el.type === "radio") { (cur.genderRadios = cur.genderRadios || []).push(el); continue; }
      if (field === "idProofType" && cur.idProofType && !isDropdown(el) && !cur.idNumber) { cur.idNumber = el; continue; }
      if (!cur[field]) cur[field] = el;
    }
    // Fallback for dropdowns built from plain divs: locate by label text, use its box.
    const labelRe = { gender: /^\s*gender\s*\*?\s*$/i, idProofType: /^\s*(photo\s*id\s*proof|id\s*proof|photo\s*id\s*type|id\s*proof\s*type|proof\s*type)\s*\*?\s*$/i };
    for (const field of ["gender", "idProofType"]) {
      const missing = rows.filter((r) => !r[field] && !(field === "gender" && r.genderRadios));
      if (!missing.length) continue;
      const labels = Array.from(document.querySelectorAll("label, span, div, p")).filter((n) => visible(n) && n.children.length <= 2 && labelRe[field].test(n.textContent || ""))
        .filter((n, _, arr) => !arr.some((o) => o !== n && n.contains(o)));
      // order labels by document position and assign to rows in order
      const boxes = labels.map((n) => {
        let box = n.parentElement, d = 0;
        while (box && d < 3 && !box.querySelector("svg, img, [class*='arrow' i], [class*='chevron' i], [class*='icon' i], [class*='select' i], [class*='dropdown' i]")) { box = box.parentElement; d++; }
        box = box || n.parentElement; box.__ttdLabelBox = (n.textContent || "").trim(); return box;
      }).filter((b, i, a) => a.indexOf(b) === i);
      missing.forEach((r, i) => { if (boxes[i]) r[field] = boxes[i]; });
    }
    return rows;
  }

  async function fillPass(pilgrims, results) {
    const rows = mapRows();
    for (let i = 0; i < Math.min(rows.length, pilgrims.length); i++) {
      const row = rows[i], p = pilgrims[i];
      results[i] = results[i] || {};
      for (const f of ["name", "age", "gender", "idProofType", "idNumber"]) {
        if (results[i][f]) continue;
        const v = p[f]; if (v == null || v === "") continue;
        let ok = false;
        try {
          if (f === "gender" && row.genderRadios) ok = setRadio(row.genderRadios, v);
          else {
            const el = row[f];
            if (!el || el.disabled) continue;
            if (!isEmpty(el)) { ok = true; }
            else if (f === "gender" || f === "idProofType") { ok = await setDropdown(el, v, f); if (!ok && !isDropdown(el)) ok = setText(el, v); }
            else ok = isDropdown(el) ? await setDropdown(el, v, f) : setText(el, v);
          }
        } catch (e) { console.warn("TTD smartfill", f, e); }
        results[i][f] = ok;
        if (f === "idProofType" && ok) await W(250); // ID number box may unlock now
      }
    }
    return rows.length;
  }

  async function fillGeneralByLabel(general) {
    if (!general) return 0;
    const map = [["email", /e ?mail/], ["city", /\bcity\b|town/], ["state", /\bstate\b/], ["country", /\bcountry\b/], ["pincode", /pin ?code|postal|zip/], ["gothram", /gothr|gotra/]];
    let n = 0;
    for (const el of candidates()) {
      if (el.type === "radio") continue;
      const d = describe(el);
      const hit = map.find(([k, re]) => re.test(d) && general[k]);
      if (!hit || !isEmpty(el) || el.disabled) continue;
      try { if (isDropdown(el) ? await setDropdown(el, general[hit[0]], hit[0]) : setText(el, general[hit[0]])) n++; } catch (e) {}
    }
    return n;
  }
  window.__ttdSmartGeneral = fillGeneralByLabel;

  window.__ttdSmartFill = async function (pilgrims) {
    const results = [];
    const rowCount = await fillPass(pilgrims, results);
    await W(400);
    await fillPass(pilgrims, results); // second pass for fields that appeared/unlocked late
    const filled = results.reduce((s, r) => s + Object.values(r || {}).filter(Boolean).length, 0);
    const total = pilgrims.slice(0, rowCount).reduce((s, p) => s + ["name","age","gender","idProofType","idNumber"].filter((f) => p[f]).length, 0);
    return { rowCount, filled, total, results };
  };
  window.__ttdSmartRowCount = () => mapRows().filter((r) => r.name && isEmpty(r.name)).length;
  window.__ttdDebugFields = () => candidates().map((el) => ({ tag: el.tagName, name: el.name, desc: describe(el).slice(0, 90), field: classify(el, describe(el)) }));
})();

(async () => {
// Autofill engine for the TTD darshan booking forms.
//
// The form is React-rendered, so values must be set via the native value setter
// and accompanied by bubbling input/change/blur events for React to register them.
// Field names vary across pages, so each canonical field maps to a list of name
// "variants" matched case-insensitively. Pilgrim rows are located by a cascade of
// selectors with a name-token grouping fallback that survives class-name changes.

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
  const allInputs = Array.from(document.querySelectorAll("input"));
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

function fillInputBySelector(scope, selector, value, allowDisabled = false) {
  const input = scope.querySelector(selector);
  if (!input || value == null) return false;
  const wasDisabled = input.disabled;
  const wasReadOnly = input.readOnly;
  if (allowDisabled && wasDisabled) input.disabled = false;
  if (wasReadOnly) input.readOnly = false;
  setNativeValue(input, value);
  dispatchFieldEvents(input);
  if (wasReadOnly) input.readOnly = true;
  if (allowDisabled && wasDisabled) input.disabled = true;
  return true;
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
  const select = scope.querySelector(selector);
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
  const input = scope.querySelector(selector);
  if (!input || value == null) return false;
  input.click();
  await wait(DROPDOWN_OPEN_WAIT_MS);
  const dropdown = input.parentElement?.querySelector(".dropdown_scroll") || document.querySelector(".dropdown_scroll");
  if (!dropdown) return false;
  const target = value.toLowerCase().trim();
  const option = Array.from(dropdown.querySelectorAll("li")).find(
    (li) => li.textContent?.trim().toLowerCase() === target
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
  results.push(fillTextField(row, "name", pilgrim.name, PILGRIM_FIELDS));
  results.push(fillTextField(row, "age", pilgrim.age, PILGRIM_FIELDS));
  results.push(await fillDropdownField(row, "gender", pilgrim.gender, PILGRIM_FIELDS));
  results.push(await fillDropdownField(row, "idProofType", pilgrim.idProofType, PILGRIM_FIELDS));
  results.push(fillTextField(row, "idNumber", pilgrim.idNumber, PILGRIM_FIELDS, true));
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
  detectFormType();
  const generalResults = fillGeneralDetails(general);
  try { if (window.__ttdSmartGeneral) { const g = await window.__ttdSmartGeneral(general); if (g) generalResults.push(...Array(g).fill({ field: "label", filled: true })); } } catch (e) {}
  const rows = findPilgrimRows();

  const pilgrimResults = [];
  let skippedPilgrims = 0;
  for (let i = 0; i < pilgrims.length; i++) {
    const row = rows[i];
    if (row) {
      pilgrimResults.push(await fillPilgrimRow(row, pilgrims[i]));
    } else {
      skippedPilgrims++;
    }
  }
  // Label-based pass: fills any pilgrim fields the name-based pass missed.
  let smart = null;
  try { if (window.__ttdSmartFill) smart = await window.__ttdSmartFill(pilgrims); } catch (e) { console.warn(e); }
  if (smart && smart.rowCount > 0) {
    const nameBasedFilled = pilgrimResults.reduce((s, r) => s + r.filter((f) => f.filled).length, 0);
    if (smart.filled >= nameBasedFilled) {
      return {
        generalResults,
        pilgrimResults: smart.results.map((r) => Object.entries(r || {}).map(([field, filled]) => ({ field, filled }))),
        skippedPilgrims: Math.max(0, pilgrims.length - smart.rowCount),
      };
    }
  }
  return { generalResults, pilgrimResults, skippedPilgrims };
}


const r = await fillAll({ general: GENERAL, pilgrims: PILGRIMS });
console.log("TTD fill result:", r);
})();
