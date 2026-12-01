// BACKUP: paste into Chrome DevTools Console on the TTD pilgrim-details page. Edit PILGRIMS first; keep private if it has real IDs.
(async () => {
const PILGRIMS = [
  { name: "FULL NAME", age: "40", gender: "Male", idProofType: "Aadhaar Card", idNumber: "XXXXXXXXXXXX" },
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

  const NO_LAYOUT = /jsdom/i.test(navigator.userAgent);
  function visible(el) {
    if (el.closest("[hidden],[aria-hidden='true']")) return false;
    const cs = getComputedStyle(el);
    if (cs.display === "none" || cs.visibility === "hidden") return false;
    if (NO_LAYOUT) return true;
    // real browser: hidden if it or any ancestor is display:none / zero-size
    if (el.getClientRects().length === 0) return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  }
  window.__ttdVisible = visible;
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
    { const rp = reactProps(el); if (rp && el.tagName === "INPUT" && Object.prototype.hasOwnProperty.call(rp, "value") && !String(rp.value ?? "").trim()) return true; }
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
  // ---- React-proof value entry. Tries 3 strategies, stops at the first that sticks. ----
  function reactProps(el) {
    if (!el) return null;
    const k = Object.keys(el).find((k) => k.startsWith("__reactProps$"));
    return k ? el[k] : null;
  }
  function fakeEvt(el, type, extra) {
    return Object.assign({
      type, target: el, currentTarget: el, isTrusted: true, bubbles: true, defaultPrevented: false, timeStamp: Date.now(),
      nativeEvent: { isTrusted: true, type, target: el, inputType: "insertText" },
      preventDefault() {}, stopPropagation() {}, persist() {},
      isPropagationStopped() { return false; }, isDefaultPrevented() { return false; },
    }, extra || {});
  }
  // "Sticks" = the FORM accepted it, not just the text in the box. React re-renders the input with
  // props.value = what the form stored, so we check that when available.
  const same = (a, b) => norm(a) === norm(b); // ignore case/spaces (the site may format numbers with a mask)
  const sticksNow = (el, v) => {
    if (!same(el.value, v)) return false;
    const p = reactProps(el);
    if (p && Object.prototype.hasOwnProperty.call(p, "value")) return same(p.value ?? "", v);
    return true;
  };
  const sticks = sticksNow;
  async function sticksAfter(el, v) { await W(40); return sticksNow(el, v); }
  window.__ttdLog = window.__ttdLog || [];
  const log = (entry) => { window.__ttdLog.push(entry); if (window.__ttdLog.length > 60) window.__ttdLog.splice(0, window.__ttdLog.length - 60); };
  async function setText(el, value) {
    value = String(value);
    const proto = el.tagName === "TEXTAREA" ? HTMLTextAreaElement.prototype : HTMLInputElement.prototype;
    const setter = Object.getOwnPropertyDescriptor(proto, "value").set;
    const ro = el.readOnly;
    if (ro) el.readOnly = false;
    try {
      if (window.__ttdTextStrategy === "S2") {
        el.focus?.(); try { el.select?.(); document.execCommand("selectAll", false); document.execCommand("insertText", false, value); } catch (_) {}
        if (await sticksAfter(el, value)) return true;
      }
      if (window.__ttdTextStrategy === "S3") {
        const p0 = reactProps(el);
        if (p0 && (p0.onChange || p0.onInput)) { setter.call(el, value); (p0.onChange || p0.onInput)(fakeEvt(el, "change")); if (await sticksAfter(el, value)) return true; }
      }
      // S1: native setter + events (works on most React sites)
      el.focus?.();
      setter.call(el, value);
      fire(el, ["input", "change"]);
      if (await sticksAfter(el, value)) { log([el.name, "S1"]); return true; }
      // S2: browser "insertText" command = trusted input event, like real typing
      if (String(el.value) === value) setter.call(el, ""); // drop text the form didn't store
      el.focus?.();
      try { el.select?.(); } catch (_) {}
      try { document.execCommand("selectAll", false); document.execCommand("insertText", false, value); } catch (_) {}
      if (await sticksAfter(el, value)) { log([el.name, "S2"]); window.__ttdTextStrategy = "S2"; return true; }
      // S3: call the form's own React change handler directly
      const p = reactProps(el);
      if (p && (p.onChange || p.onInput)) {
        setter.call(el, value);
        (p.onChange || p.onInput)(fakeEvt(el, "change"));
        if (await sticksAfter(el, value)) { log([el.name, "S3"]); window.__ttdTextStrategy = "S3"; return true; }
      }
      log([el.name, "FAILED"]);
      return false;
    } finally {
      if (ro) el.readOnly = true;
      fire(el, ["blur"]);
      try { reactProps(el)?.onBlur?.(fakeEvt(el, "blur")); } catch (_) {}
    }
  }
  function callReact(el, handler) {
    for (let n = el, d = 0; n && d < 4; n = n.parentElement, d++) {
      if (n.closest("a, nav, header, footer, [role='navigation'], [role='menu']") || n.tagName === "BUTTON" || n.type === "submit") return false;
      const p = reactProps(n);
      if (p && typeof p[handler] === "function") {
        // target = the element actually "clicked" (the option), currentTarget = element owning the handler
        try { p[handler](fakeEvt(el, handler.slice(2).toLowerCase(), { currentTarget: n })); } catch (e) { console.warn(e); }
        return true;
      }
    }
    return false;
  }
  // Click helper: synthetic click first; if nothing reacts, call React onClick/onMouseDown on the element or a close ancestor.
  function reactClick(el) {
    for (let n = el, d = 0; n && d < 4; n = n.parentElement, d++) {
      if (n.closest("a, nav, header, footer, [role='navigation'], [role='menu']")) return false;
      if (n.tagName === "BUTTON" || n.type === "submit") return false;
      const p = reactProps(n);
      if (p && (p.onClick || p.onMouseDown || p.onFocus)) {
        try { (p.onMouseDown || p.onClick || p.onFocus)(fakeEvt(n, "click")); if (p.onClick && p.onMouseDown) p.onClick(fakeEvt(n, "click")); } catch (e) { console.warn(e); }
        return true;
      }
    }
    return false;
  }
  async function setDropdown(el, value, field) {
    if (el.tagName === "SELECT") {
      const opt = Array.from(el.options).find((o) => optionMatches(o.text, value, field) || optionMatches(o.value, value, field));
      if (!opt) return false;
      el.value = opt.value; fire(el, ["input", "change", "blur"]); return true;
    }
    const OPTSEL = "[role='option'], mat-option, li, [class*='option' i], [class*='item' i], div, span, p";
    const isLinky = (o) => !!o.closest("a, nav, header, footer, [role='navigation'], [role='menu'], [role='menubar']");
    const textOk = (o) => o !== el && !o.contains(el) && o.children.length < 3 &&
      (o.textContent || "").trim().length < 40 && optionMatches(o.textContent, value, field) &&
      !/^(INPUT|LABEL|A|BUTTON)$/.test(o.tagName) && !isLinky(o) && !o.closest("button, form [type='submit']");
    // remember what was already visible, so we only click options revealed by opening this dropdown
    const visibleBefore = new Set(Array.from(document.querySelectorAll(OPTSEL)).filter((o) => textOk(o) && visible(o)));
    let target = el;
    if (el.__ttdLabelBox) {
      target = el.querySelector("[role='combobox'], [role='button'], [aria-haspopup], [class*='select' i], [class*='dropdown' i], [tabindex]") ||
        el.querySelector("svg")?.parentElement || el;
    }
    if (target.closest("a, button, nav, header, footer, [role='navigation'], [role='menu']")) return false;
    // The field's own box: closest ancestor holding this control but no other form control. Options inside it
    // belong to THIS dropdown (the TTD list stays open between attempts), so they are always allowed.
    let fieldBox = null;
    for (let a = el.parentElement, d = 0; a && d < 5; a = a.parentElement, d++) {
      const ctrls = Array.from(a.querySelectorAll("input, select, textarea")).filter((c) => c !== el && c.type !== "hidden");
      if (ctrls.length) break;
      fieldBox = a;
    }
    const inOwnBox = (x) => !!(fieldBox && fieldBox.contains(x) && !x.contains(el));
    const findOpts = () => {
      let o = Array.from(document.querySelectorAll(OPTSEL)).filter((x) => textOk(x) && visible(x) && (inOwnBox(x) || !visibleBefore.has(x)) && !(el.__ttdLabelBox && el.contains(x)));
      const ex = o.filter((x) => norm(x.textContent) === norm(value) || (field === "idProofType" && optionMatches(x.textContent, value, field)));
      if (ex.length) o = ex;
      return o.filter((x) => !o.some((y) => y !== x && x.contains(y)));
    };
    // Openers tried in turn until the option list appears. Works even when the page lacks focus (popup open).
    const openers = [
      () => { fire(target, ["focus", "mousedown", "mouseup", "click"]); target.focus?.(); return true; },
      () => callReact(target, "onFocus"),
      () => callReact(target, "onMouseDown"),
      () => callReact(target, "onClick"),
      () => callReact(target, "onKeyDown") && false,
    ];
    let opts = findOpts(); // list may already be open (stays open on TTD) -> don't click it closed
    const order = window.__ttdOpener != null ? [window.__ttdOpener, ...openers.keys()] : [...openers.keys()];
    for (const k of order) {
      if (opts.length) break;
      if (k === 4) continue;
      if (!openers[k]()) continue;
      for (let tries = 0; tries < 3 && !opts.length; tries++) { await W(80); opts = findOpts(); }
      if (opts.length) { window.__ttdOpener = k; break; }
    }
    // prefer an option inside this field's own dropdown, then one near the control
    const own = opts.filter(inOwnBox);
    const near = own[0] || opts.find((o) => el.parentElement?.parentElement?.contains(o)) || opts[opts.length - 1];
    if (!near) { target.blur?.(); return false; }
    const beforeVal = "value" in el ? el.value : ownText(el);
    fire(near, ["mousedown", "mouseup", "click"]);
    await W(80);
    const changed = () => ("value" in el && el.tagName !== "MAT-SELECT" ? el.value : ownText(el)) !== beforeVal;
    for (const h of ["onClick", "onMouseDown", "onMouseUp"]) {
      if (changed() || !document.contains(near)) break;
      if (callReact(near, h)) await W(80);
    }
    const live = document.contains(el) ? el : (el.name && document.querySelector(`input[name="${CSS.escape(el.name)}"][id="${CSS.escape(el.id || "")}"]`)) || el;
    const rpNow = reactProps(live);
    const curNow = rpNow && Object.prototype.hasOwnProperty.call(rpNow, "value") ? String(rpNow.value ?? "") : ("value" in live && live.tagName !== "MAT-SELECT" ? live.value : ownText(live));
    const ok = optionMatches(curNow, value, field); // success only if the form now holds the RIGHT option
    if (!ok && Array.from(document.querySelectorAll(OPTSEL)).some((x) => inOwnBox(x) && visible(x) && /^(li)$/i.test(x.tagName))) {
      callReact(target, "onClick"); // don't leave our own list hanging open over the form
    }
    log([el.name || "dropdown", ok ? "picked" : "PICK-FAILED"]);
    return ok;
  }
  function setRadio(radios, value) {
    const r = radios.find((x) => optionMatches(x.value, value, "gender") || optionMatches(describe(x).split("|")[0], value, "gender") ||
      (x.labels && Array.from(x.labels).some((l) => optionMatches(l.textContent, value, "gender"))));
    if (!r || r.closest("a, nav, header, footer")) return false;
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
      const after = (a, b) => !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
      missing.forEach((r) => {
        const next = rows[rows.indexOf(r) + 1];
        const box = boxes.find((b) => after(r.name, b) && (!next || after(b, next.name)) &&
          !b.closest("a, nav, header, footer") && !b.querySelector("a, button[type='submit'], input[type='submit']") && !b.contains(r.name));
        if (box) r[field] = box;
      });
    }
    return rows;
  }

  // slots[i] = index of the form row that pilgrim i goes into (decided once, from rows whose Name was empty)
  async function fillPass(pilgrims, results, slots) {
    const rows = mapRows();
    for (let i = 0; i < Math.min(slots.length, pilgrims.length); i++) {
      if (slots[i] < 0) continue;
      const row = rows[slots[i]], p = pilgrims[i];
      if (!row) continue;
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
            const rp = reactProps(el);
            const storedEmpty = rp && Object.prototype.hasOwnProperty.call(rp, "value") && !String(rp.value ?? "").trim();
            const cur = String((rp && Object.prototype.hasOwnProperty.call(rp, "value") ? rp.value : el.value) ?? "").trim();
            // This row belongs to pilgrim p: a value is OK only if it matches p's data; stale/other values get corrected.
            const matches = (f === "gender") ? norm(cur) === norm(/^f/i.test(v) ? "Female" : /^m/i.test(v) ? "Male" : v)
              : (f === "idProofType") ? optionMatches(cur, v, f)
              : norm(cur) === norm(v);
            if (!isEmpty(el) && !storedEmpty && matches) { ok = true; }
            else if (f === "gender" || f === "idProofType") {
              ok = await setDropdown(el, v, f);
              if (!ok) { await W(150); ok = await setDropdown(el, v, f); } // immediate retry (first open sometimes misses)
              // Fallback: set the value through the box's own change handler (same path as typing), keep only if it sticks.
              if (!ok && el.tagName === "INPUT") {
                const label = f === "gender" ? (/^f/i.test(v) ? "Female" : /^m/i.test(v) ? "Male" : v) : v;
                ok = await setText(el, label);
                if (ok) log([el.name, "direct-set"]);
              }
            }
            else ok = isDropdown(el) ? await setDropdown(el, v, f) : await setText(el, v);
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
      if (!hit || !isEmpty(el) || el.disabled || el.readOnly && !isDropdown(el)) continue;
      if (/user|login|search|otp|captcha|password/.test(d)) continue;
      try { if (isDropdown(el) ? await setDropdown(el, general[hit[0]], hit[0]) : await setText(el, general[hit[0]])) n++; } catch (e) {}
    }
    return n;
  }
  window.__ttdSmartGeneral = fillGeneralByLabel; window.__ttdSmartGeneralDirect = fillGeneralByLabel;

  window.__ttdSmartFill = async function (pilgrims) {
    const results = [];
    const allRows = mapRows();
    // Pilgrim -> row: a row already showing this pilgrim's name gets its missing boxes completed;
    // otherwise the next row whose Name is blank. Rows with someone else's name are never touched.
    const used = new Set();
    const slots = pilgrims.map((p) => {
      let idx = allRows.findIndex((r, i) => !used.has(i) && r.name && !isEmpty(r.name) && norm(r.name.value) === norm(p.name));
      if (idx < 0) idx = allRows.findIndex((r, i) => !used.has(i) && r.name && isEmpty(r.name));
      if (idx >= 0) used.add(idx);
      return idx;
    });
    const placed = slots.filter((x) => x >= 0).length;
    await fillPass(pilgrims, results, slots);
    const rowCount = placed;
    const missing = () => pilgrims.some((p, i) => slots[i] >= 0 && ["name","age","gender","idProofType","idNumber"].some((f) => p[f] && !(results[i] || {})[f]));
    if (missing()) { await W(300); await fillPass(pilgrims, results, slots); } // retry only fields that appeared/unlocked late
    const filled = results.reduce((s, r) => s + Object.values(r || {}).filter(Boolean).length, 0);
    const total = pilgrims.reduce((s, p, i) => s + (slots[i] >= 0 ? ["name","age","gender","idProofType","idNumber"].filter((f) => p[f]).length : 0), 0);
    return { rowCount, emptyRows: placed, filled, total, results: results.map((r) => r || {}) };
  };
  window.__ttdSmartAnyRows = () => mapRows().length > 0;
  window.__ttdSmartRowCount = () => mapRows().filter((r) => r.name && isEmpty(r.name)).length;
  window.__ttdDebugFields = () => candidates().map((el) => ({ tag: el.tagName, name: el.name, desc: describe(el).slice(0, 90), field: classify(el, describe(el)) }));

  // Bridge: content.js (extension sandbox) sends requests as DOM events; we run them here in the page,
  // where the form's own React handlers and stored values are visible.
  if (!window.__ttdBridge) {
    window.__ttdBridge = true;
    document.addEventListener("__ttd_req", async (e) => {
      let req;
      try { req = JSON.parse(e.detail); } catch (_) { return; }
      if (!req || typeof req.id !== "string") return;
      let res = null;
      try {
        if (req.op === "fill") res = await window.__ttdSmartFill((req.args && req.args.pilgrims) || []);
        else if (req.op === "general") res = await fillGeneralByLabel((req.args && req.args.general) || {});
        else if (req.op === "anyRows") res = mapRows().length > 0;
        else if (req.op === "rowCount") res = mapRows().filter((r) => r.name && isEmpty(r.name)).length;
        else if (req.op === "log") res = window.__ttdLog.slice(-30);
      } catch (err) { console.warn("TTD autofill", err); }
      document.dispatchEvent(new CustomEvent("__ttd_res", { detail: JSON.stringify({ id: req.id, res }) }));
    });
  }
})();

function visibleEl(el){ const r=el.getBoundingClientRect(); return el.getClientRects().length>0 && r.width>0 && r.height>0; }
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
    const g = (await window.__ttdSmartGeneralDirect(general)) || 0;
    for (let i = 0; i < g; i++) generalResults.push({ field: "label", filled: true });
  } catch (e) { console.warn("TTD general (label) failed", e); }
  let smart = null;
  try { smart = await window.__ttdSmartFill(pilgrims); } catch (e) { console.warn("TTD pilgrims (label) failed", e); }

  // 2) Name-based fill (original repo logic) only for gaps. It never overwrites a filled box.
  try { generalResults.push(...fillGeneralDetails(general).filter((r) => r.filled)); } catch (e) { console.warn(e); }
  let nameResults = [], skippedPilgrims = 0;
  const smartFoundRows = !!(smart && (smart.rowCount > 0 || true));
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

const r = await fillAll({ general: GENERAL, pilgrims: PILGRIMS });
console.log("TTD fill result:", JSON.stringify(r), "strategies:", JSON.stringify(window.__ttdLog));

["__ttdSmartFill","__ttdSmartGeneral","__ttdSmartGeneralDirect","__ttdSmartAnyRows","__ttdSmartRowCount","__ttdDebugFields","__ttdVisible"].forEach((k) => { try { delete window[k]; } catch (_) {} });
})();
