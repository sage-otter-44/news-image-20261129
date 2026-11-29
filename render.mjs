// Render the news broadsheet HTML to entry.png via Chrome DevTools Protocol.
// Own code, written fresh in this session. Usage: node render.mjs
import { spawn } from "node:child_process";
import fs from "node:fs";

const CHROME =
  process.env.HOME +
  "/.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell";
const ENTRY_DIR = "/home/hatch/workspace/makefun/news-image-20261129-entry";
const HTML_URL = "file://" + ENTRY_DIR + "/index.html";
const OUT = ENTRY_DIR + "/entry.png";
const PORT = 9333;

function sleep(ms) {
  return new Promise((r) => setTimeout(r, ms));
}

async function getTarget() {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(`http://127.0.0.1:${PORT}/json/list`);
      const list = await res.json();
      const page = list.find((t) => t.type === "page");
      if (page) return page;
    } catch {}
    await sleep(250);
  }
  throw new Error("no CDP page target");
}

const chrome = spawn(CHROME, [
  "--headless",
  "--no-sandbox",
  "--disable-gpu",
  "--hide-scrollbars",
  `--remote-debugging-port=${PORT}`,
  "--user-data-dir=/tmp/news-render-profile",
  "about:blank",
], { stdio: "ignore" });

let ws;
try {
  const target = await getTarget();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => {
    ws.onopen = res;
    ws.onerror = rej;
  });
  let id = 0;
  const pending = new Map();
  const events = [];
  ws.onmessage = (m) => {
    const d = JSON.parse(m.data);
    if (d.id && pending.has(d.id)) {
      pending.get(d.id)(d);
      pending.delete(d.id);
    } else if (d.method) {
      events.push(d);
    }
  };
  const send = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const mid = ++id;
      pending.set(mid, (d) => (d.error ? reject(new Error(JSON.stringify(d.error))) : resolve(d.result)));
      ws.send(JSON.stringify({ id: mid, method, params }));
    });
  const waitEvent = async (method, timeoutMs = 30000) => {
    const start = Date.now();
    while (Date.now() - start < timeoutMs) {
      const i = events.findIndex((e) => e.method === method);
      if (i >= 0) return events.splice(i, 1)[0];
      await sleep(100);
    }
    throw new Error("timeout waiting for " + method);
  };

  await send("Page.enable");
  await send("Runtime.enable");
  await send("Page.navigate", { url: HTML_URL });
  await waitEvent("Page.loadEventFired");
  await sleep(800); // let fonts/layout settle
  const ev = await send("Runtime.evaluate", {
    expression:
      "JSON.stringify({w: document.documentElement.scrollWidth, h: document.documentElement.scrollHeight, iw: window.innerWidth})",
    returnByValue: true,
  });
  const dims = JSON.parse(ev.result.value);
  console.log("page dims:", JSON.stringify(dims));
  const scale = Math.min(1024 / dims.w, 1024 / dims.h);
  console.log("scale:", scale, "-> out:", Math.round(dims.w * scale), "x", Math.round(dims.h * scale));
  const shot = await send("Page.captureScreenshot", {
    format: "png",
    captureBeyondViewport: true,
    clip: { x: 0, y: 0, width: dims.w, height: dims.h, scale },
  });
  fs.writeFileSync(OUT, Buffer.from(shot.data, "base64"));
  console.log("wrote", OUT, fs.statSync(OUT).size, "bytes");
} finally {
  if (ws) ws.close();
  chrome.kill("SIGKILL");
}
