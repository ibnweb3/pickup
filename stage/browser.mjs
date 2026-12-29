// The one browser tab that is filmed, over Chromium's own debugging protocol.
import { setTimeout as sleep } from "node:timers/promises";

// Draws the pointer into the page, since a filmed tab has none.
const POINTER = `addEventListener("DOMContentLoaded", () => {
  const dot = document.createElement("div");
  dot.style.cssText = "position:fixed;left:-40px;top:-40px;width:22px;height:22px;margin:-11px;border-radius:50%;background:#17231c66;border:2px solid #fff;pointer-events:none;z-index:2147483647";
  dot.popover = "manual";
  document.body.append(dot);
  dot.showPopover();
  addEventListener("mousemove", (e) => { dot.style.left = e.clientX + "px"; dot.style.top = e.clientY + "px"; }, true);
  addEventListener("mousedown", () => { dot.hidePopover(); dot.showPopover(); dot.style.background = "#1d6b45aa"; }, true);
  addEventListener("mouseup", () => { dot.style.background = "#17231c66"; }, true);
});`;

export const KEYS = {
  Enter: { code: "Enter", windowsVirtualKeyCode: 13, text: "\r" },
  Tab: { code: "Tab", windowsVirtualKeyCode: 9 },
  Escape: { code: "Escape", windowsVirtualKeyCode: 27 },
  Backspace: { code: "Backspace", windowsVirtualKeyCode: 8 },
};

export class Browser {
  #socket;
  #next = 1;
  #calls = new Map();
  #listeners = new Map();
  #loading = new Set();
  #waiting = [];
  newest = { seq: 0, jpeg: undefined }; // the last picture the page sent
  pointer = { x: 640, y: 700 };

  static async connect(port, { width = 1280, height = 720 } = {}) {
    const browser = new Browser();
    const tab = await until(async () => {
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
      return tabs.find((t) => t.type === "page");
    }, 20_000, "the browser did not start");
    await browser.#open(tab.webSocketDebuggerUrl);
    browser.size = { width, height };
    browser.on("Network.requestWillBeSent", ({ requestId }) => browser.#loading.add(requestId));
    for (const end of ["Network.loadingFinished", "Network.loadingFailed"]) browser.on(end, ({ requestId }) => browser.#loading.delete(requestId));
    await Promise.all([
      browser.send("Page.enable"),
      browser.send("Network.enable"),
      browser.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: 1, mobile: false }),
      browser.send("Page.addScriptToEvaluateOnNewDocument", { source: POINTER }),
    ]);
    browser.on("Page.screencastFrame", ({ data, sessionId }) => {
      browser.#show(Buffer.from(data, "base64"));
      browser.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await browser.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: width, maxHeight: height });
    return browser;
  }

  #open(url) {
    this.#socket = new WebSocket(url);
    this.#socket.addEventListener("message", ({ data }) => {
      const message = JSON.parse(data);
      if (!message.id) return this.#listeners.get(message.method)?.(message.params);
      const { resolve, reject } = this.#calls.get(message.id);
      this.#calls.delete(message.id);
      message.error ? reject(new Error(message.error.message)) : resolve(message.result);
    });
    this.#socket.addEventListener("close", () => {
      for (const { reject } of this.#calls.values()) reject(new Error("the browser went away"));
      this.#calls.clear();
    });
    return new Promise((resolve, reject) => {
      this.#socket.addEventListener("open", resolve, { once: true });
      this.#socket.addEventListener("error", () => reject(new Error("the browser refused the connection")), { once: true });
    });
  }

  on(event, listener) { this.#listeners.set(event, listener); }

  send(method, params = {}) {
    return new Promise((resolve, reject) => {
      const id = this.#next++;
      this.#calls.set(id, { resolve, reject });
      this.#socket.send(JSON.stringify({ id, method, params }));
    });
  }

  async run(code) {
    const { result, exceptionDetails } = await this.send("Runtime.evaluate", { expression: code, awaitPromise: true, returnByValue: true });
    if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
    return result.value;
  }

  // Waits until nothing is being fetched and the page has drawn what came.
  async settle() {
    await until(() => this.#loading.size === 0, 10_000, "the page kept loading");
    await this.run("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))");
    if (this.#loading.size) await this.settle();
  }

  async open(url) {
    const { errorText } = await this.send("Page.navigate", { url });
    if (errorText) throw new Error(`${url}: ${errorText}`);
    await until(() => this.run("document.readyState === 'complete'").catch(() => false), 10_000, `${url} did not finish loading`);
    await this.settle();
  }

  async moveTo(x, y, ms) {
    const from = this.pointer;
    const moves = Math.max(1, Math.round(ms / 16));
    for (let i = 1; i <= moves; i++) {
      const eased = 1 - (1 - i / moves) ** 3;
      this.pointer = { x: from.x + (x - from.x) * eased, y: from.y + (y - from.y) * eased };
      await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...this.pointer });
      if (i < moves) await sleep(16);
    }
  }

  async key(key) {
    const { code, windowsVirtualKeyCode, text } = KEYS[key];
    await this.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode, text });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  }

  async press() {
    const at = { ...this.pointer, button: "left", clickCount: 1 };
    await this.send("Input.dispatchMouseEvent", { type: "mousePressed", ...at });
    await this.send("Input.dispatchMouseEvent", { type: "mouseReleased", ...at });
  }

  #show(jpeg) {
    this.newest = { seq: this.newest.seq + 1, jpeg };
    for (const wake of this.#waiting.splice(0)) wake();
  }

  // What is on screen at this instant, which the page may not have sent yet.
  async picture() {
    const { data } = await this.send("Page.captureScreenshot", { format: "jpeg", quality: 92 });
    this.#show(Buffer.from(data, "base64"));
    return this.newest.jpeg;
  }

  // Everything a viewer could read, what is typed in the fields too.
  words() { return this.run(`[document.body.innerText, ...[...document.querySelectorAll("input, textarea, select")].map((field) => field.value)].join("\\n")`); }

  // The next picture after `seq`, or the same one again when nothing has changed for a second.
  async look(seq) {
    if (!this.newest.jpeg) await this.picture();
    if (this.newest.seq === seq) await Promise.race([new Promise((wake) => this.#waiting.push(wake)), sleep(1000)]);
    return this.newest;
  }

  close() { this.#socket.close(); }
}

export async function until(check, ms, problem) {
  const end = performance.now() + ms;
  for (;;) {
    const found = await check();
    if (found) return found;
    if (performance.now() > end) throw new Error(problem);
    await sleep(25);
  }
}
