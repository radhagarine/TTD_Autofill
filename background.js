// Background service worker: the only place that reads pilgrims.json. Content scripts ask it for data,
// so the file is never exposed to web pages (no web_accessible_resources).
const TTD_HOST = /(^|\.)(ttdevasthanams|tirupatibalaji)\.ap\.gov\.in$/i;

async function loadFileData() {
  try {
    const r = await fetch(chrome.runtime.getURL("pilgrims.json"), { cache: "no-store" });
    const j = await r.json();
    const pilgrims = (j.pilgrims || []).filter((p) => p && p.name && !/^FULL NAME/i.test(p.name));
    return pilgrims.length ? { pilgrims, general: j.general || {} } : null;
  } catch (_) { return null; }
}

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg && msg.type === "ttd_get_file_data") {
    // Only our own content scripts running on a TTD page may ask.
    let host = "";
    try { host = new URL(sender.url || (sender.tab && sender.tab.url) || "").hostname; } catch (_) {}
    if (sender.id !== chrome.runtime.id || !TTD_HOST.test(host)) { sendResponse(null); return; }
    loadFileData().then(sendResponse);
    return true;
  }
});
