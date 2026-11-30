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
