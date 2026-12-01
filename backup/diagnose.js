// DIAGNOSTIC: paste into the Console on the TTD pilgrim-details page. Copies a report (no personal data) to your clipboard.
(async () => {
  const rep = { fw: [], inputs: [], test: {} };
  if (document.querySelector('[ng-version]')) rep.fw.push('angular ' + document.querySelector('[ng-version]').getAttribute('ng-version'));
  if (document.querySelector('#__next') || window.__NEXT_DATA__) rep.fw.push('next');
  const anyEl = document.querySelector('input');
  if (anyEl) rep.fw.push(...Object.keys(anyEl).filter(k => /^__react|^_reactListening|^__vue|^__ng/.test(k)).map(k => k.split('$')[0]));
  if (window.Vue || document.querySelector('[data-v-app]')) rep.fw.push('vue');
  const els = [...document.querySelectorAll('input,select,textarea,[role=combobox],[contenteditable=true]')];
  rep.inputs = els.map((e, i) => {
    const r = e.getBoundingClientRect();
    let lab = ''; let n = e;
    for (let d = 0; d < 4 && n.parentElement; d++) { n = n.parentElement; const t = n.innerText?.trim(); if (t) { lab = t.slice(0, 30).replace(/\s+/g, ' '); break; } }
    return { i, tag: e.tagName, type: e.type, name: e.name, id: e.id, ph: e.placeholder, ro: e.readOnly, dis: e.disabled,
      cls: String(e.className).slice(0, 60), size: Math.round(r.width) + 'x' + Math.round(r.height), filled: !!(e.value || '').trim(),
      parentCls: String(e.parentElement?.className || '').slice(0, 60), label: lab, attrs: [...e.attributes].map(a => a.name).filter(a => !/^(class|style|value)$/.test(a)).join(',') };
  });
  // Persistence test on the first visible, empty text box (should be a Name box)
  const t = els.find(e => e.tagName === 'INPUT' && e.type === 'text' && e.getBoundingClientRect().width > 0 && !e.value);
  if (t) {
    Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(t, 'TEST');
    t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true }));
    rep.test.afterSet = t.value;
    await new Promise(r => setTimeout(r, 800));
    rep.test.after800ms = t.value; rep.test.stillInDom = document.contains(t);
    t.dispatchEvent(new Event('blur', { bubbles: true }));
    await new Promise(r => setTimeout(r, 500));
    rep.test.afterBlur = document.contains(t) ? t.value : '(element replaced)';
    rep.test.box = t.name || t.id || t.placeholder;
  }
  const out = JSON.stringify(rep);
  try { copy(out); console.log('Report copied to clipboard — paste it to Claude.'); } catch (e) { console.log(out); }
})();
