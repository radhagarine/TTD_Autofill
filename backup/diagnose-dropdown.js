// DROPDOWN DIAGNOSTIC (delayed): paste in Console, press Enter, then within 4 seconds CLICK the last row's Gender box
// on the page so its list opens. After 4s it prints a report (no personal data).
(() => {
  console.log("Now click the Gender box on the page... capturing in 4 seconds");
  setTimeout(() => {
    const props = (n) => { const k = n && Object.keys(n).find((k) => k.startsWith("__reactProps$")); return k ? Object.keys(n[k]).filter((x) => typeof n[k][x] === "function") : []; };
    const desc = (n) => n ? `${n.tagName}.${String(n.className).slice(0, 50)} role=${n.getAttribute("role") || ""} handlers=[${props(n)}]` : "";
    const hits = [...document.querySelectorAll("body *")].filter((n) => /^(male|female|transgender|others?)$/i.test((n.textContent || "").trim()) && n.getBoundingClientRect().width > 0);
    const rep = hits.slice(0, 6).map((n) => { const chain = []; for (let a = n, d = 0; a && d < 5; a = a.parentElement, d++) chain.push(desc(a)); return { text: n.textContent.trim(), chain }; });
    const out = JSON.stringify({ options: rep, active: desc(document.activeElement) });
    console.log("TTD DROPDOWN REPORT:\n" + out);
    try { copy(out); } catch (e) {}
  }, 4000);
  return "waiting...";
})();
