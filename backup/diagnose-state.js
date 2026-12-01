// STATE CHECK: paste in Console on the TTD pilgrim page (after a fill). Shows, per box, what is DISPLAYED vs what the
// site STORED (React props.value). Prints lengths/flags only — no personal data.
(() => {
  const rp = (n) => { const k = n && Object.keys(n).find((k) => k.startsWith("__reactProps$")); return k ? n[k] : null; };
  const fib = (n) => { const k = n && Object.keys(n).find((k) => k.startsWith("__reactFiber$")); return k ? n[k] : null; };
  const rows = [...document.querySelectorAll("input.floating-input")].map((e) => {
    const p = rp(e) || {};
    const hasValueProp = Object.prototype.hasOwnProperty.call(p, "value");
    const hasDefault = Object.prototype.hasOwnProperty.call(p, "defaultValue");
    // walk up the fiber tree looking for a parent component whose props mention this field's value
    let ownerInfo = "";
    for (let f = fib(e), d = 0; f && d < 8; f = f.return, d++) {
      const nm = typeof f.type === "string" ? f.type : (f.type && (f.type.displayName || f.type.name)) || "?";
      ownerInfo += nm + ">";
    }
    return {
      name: e.name, id: e.id,
      shownLen: (e.value || "").length,
      valueProp: hasValueProp ? (p.value == null ? "null" : "len" + String(p.value).length) : "NO value prop",
      defaultValueProp: hasDefault,
      match: hasValueProp ? String(p.value ?? "") === e.value : "n/a",
      tree: ownerInfo.slice(0, 120),
    };
  });
  const out = JSON.stringify(rows.slice(0, 8));
  console.log("TTD STATE REPORT:\n" + out);
  try { copy(out); } catch (_) {}
  return "Report printed above (also copied)";
})();
