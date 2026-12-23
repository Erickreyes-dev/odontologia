// Cliente CDP mínimo: abre Chrome sin ventana con un perfil temporal propio.
const { spawn } = require("child_process"), fs = require("fs"), path = require("path");
const sleep = (t) => new Promise((r) => setTimeout(r, t));
exports.sleep = sleep;
exports.launch = async (port, name) => {
  const prof = path.join(__dirname, "chrome-" + name);
  const c = spawn("C:/Program Files/Google/Chrome/Application/chrome.exe", ["--headless=new", "--remote-debugging-port=" + port, "--user-data-dir=" + prof, "--no-first-run", "--hide-scrollbars", "--force-color-profile=srgb", "--allow-file-access-from-files", "about:blank"], { stdio: "ignore" });
  let v; for (let i = 0; i < 60 && !v; i++) { await sleep(250); try { v = await (await fetch(`http://127.0.0.1:${port}/json/version`)).json(); } catch {} }
  const ws = new WebSocket(v.webSocketDebuggerUrl); await new Promise((r) => (ws.onopen = r));
  let n = 0; const wait = new Map(), subs = [];
  ws.onmessage = (e) => { const m = JSON.parse(e.data); if (m.id) { const [a, b] = wait.get(m.id); wait.delete(m.id); m.error ? b(new Error(m.error.message)) : a(m.result); } else subs.forEach((f) => f(m)); };
  const send = (method, params = {}, sessionId) => new Promise((a, b) => { wait.set(++n, [a, b]); ws.send(JSON.stringify({ id: n, method, params, sessionId })); });
  const page = async (w, h, dpr = 2) => {
    const { targetId } = await send("Target.createTarget", { url: "about:blank" }); const { sessionId } = await send("Target.attachToTarget", { targetId, flatten: true });
    const s = (m, q) => send(m, q, sessionId); await s("Page.enable"); await s("Runtime.enable");
    const size = (w, h, dpr = 2) => s("Emulation.setDeviceMetricsOverride", { width: w, height: h, deviceScaleFactor: dpr, mobile: false }); await size(w, h, dpr);
    const ev = async (x) => { const r = await s("Runtime.evaluate", { expression: x, awaitPromise: true, returnByValue: true }); if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text); return r.result.value; };
    const until = async (x, ms = 45000) => { const t = Date.now(); while (Date.now() - t < ms) { try { if (await ev(`!!(${x})`)) return true; } catch {} await sleep(150); } throw new Error("Tiempo agotado: " + x); };
    const go = async (u) => { await s("Page.navigate", { url: u }); await sleep(200); await until("document.readyState==='complete'"); };
    const shot = async (f, clip) => { const r = await s("Page.captureScreenshot", { format: "png", ...(clip ? { clip: { ...clip, scale: 1 }, captureBeyondViewport: true } : {}) }); fs.writeFileSync(f, Buffer.from(r.data, "base64")); };
    const mouse = async (x, y) => { for (const t of ["mouseMoved", "mousePressed", "mouseReleased"]) await s("Input.dispatchMouseEvent", { type: t, x, y, button: t === "mouseMoved" ? "none" : "left", clickCount: 1 }); };
    return { s, ev, until, go, shot, size, mouse, type: (t) => s("Input.insertText", { text: t }), close: () => send("Target.closeTarget", { targetId }) };
  };
  return { page, send, subs, close: async () => { try { await send("Browser.close"); } catch {} c.kill(); } };
};
