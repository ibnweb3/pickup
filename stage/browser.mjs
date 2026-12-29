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
  #loading = new Map(); // each request to when its answer was last heard from, or undefined while there is none
  #since = new Set(); // the addresses fetched since the last click or key
  #again = new Map(); // how often each was fetched again without one
  #waiting = [];
  newest = { seq: 0, jpeg: undefined }; // the last picture the page sent
  pointer = { x: 640, y: 700 };

  static async connect(port, { width = 1280, height = 720, scale = 1 } = {}) {
    const browser = new Browser();
    const tab = await until(async () => {
      const tabs = await fetch(`http://127.0.0.1:${port}/json/list`).then((r) => r.json()).catch(() => []);
      return tabs.find((t) => t.type === "page");
    }, 20_000, "the browser did not start");
    await browser.#open(tab.webSocketDebuggerUrl);
    browser.size = { width, height };
    browser.on("Network.requestWillBeSent", ({ requestId, request: { method, url } }) => {
      const [address] = url.split("?");
      if (method === "GET" && browser.#since.has(address)) browser.#again.set(address, (browser.#again.get(address) ?? 0) + 1);
      browser.#since.add(address);
      if (!(browser.#again.get(address) > 3)) browser.#loading.set(requestId, undefined); // what a page fetches over and over by itself is news, and there is no end to it
    });
    for (const part of ["Network.responseReceived", "Network.dataReceived"]) browser.on(part, ({ requestId }) => browser.#loading.has(requestId) && browser.#loading.set(requestId, performance.now()));
    for (const end of ["Network.loadingFinished", "Network.loadingFailed"]) browser.on(end, ({ requestId }) => browser.#loading.delete(requestId));
    await Promise.all([
      browser.send("Page.enable"),
      browser.send("Network.enable"),
      browser.send("Emulation.setDeviceMetricsOverride", { width, height, deviceScaleFactor: scale, mobile: false }),
      browser.send("Page.addScriptToEvaluateOnNewDocument", { source: POINTER }),
    ]);
    // alert() and confirm() stop the page and cannot be filmed, so they are answered with OK.
    browser.on("Page.javascriptDialogOpening", () => browser.send("Page.handleJavaScriptDialog", { accept: true }).catch(() => {}));
    browser.on("Page.screencastFrame", ({ data, sessionId }) => {
      browser.#show(Buffer.from(data, "base64"));
      browser.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await browser.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: width * scale, maxHeight: height * scale });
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

  // Waits until what was asked for has come and the page has drawn it. Some answers never end, such as a stream of news or
  // one the page does not read to its end, so an answer that has gone quiet counts as come, and none is waited for for ever.
  async settle() {
    const quiet = () => [...this.#loading.values()].every((heard) => heard && performance.now() - heard > 300);
    await until(quiet, 10_000, "").catch(() => {});
    this.#loading.clear();
    await this.run("new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(() => done(true))))");
    if (this.#loading.size) await this.settle();
  }

  async open(url) {
    let errorText;
    await until(async () => !({ errorText } = await this.send("Page.navigate", { url })).errorText, 60_000, "") // the app may still be starting
      .catch(() => { throw new Error(`${url} does not answer: ${errorText}`); });
    await until(() => this.run("document.readyState === 'complete'").catch(() => false), 10_000, `${url} did not finish loading`);
    await this.settle();
  }

  async moveTo(x, y, ms) {
    const from = this.pointer;
    const began = performance.now();
    for (let done = 0; done < 1; ) {
      done = ms ? Math.min(1, (performance.now() - began) / ms) : 1; // by the clock, so that a busy computer does not slow it down
      const eased = 1 - (1 - done) ** 3;
      this.pointer = { x: from.x + (x - from.x) * eased, y: from.y + (y - from.y) * eased };
      await this.send("Input.dispatchMouseEvent", { type: "mouseMoved", ...this.pointer });
      if (done < 1) await sleep(16);
    }
  }

  async key(key) {
    this.#since.clear();
    const { code, windowsVirtualKeyCode, text } = KEYS[key];
    await this.send("Input.dispatchKeyEvent", { type: text ? "keyDown" : "rawKeyDown", key, code, windowsVirtualKeyCode, text });
    await this.send("Input.dispatchKeyEvent", { type: "keyUp", key, code, windowsVirtualKeyCode });
  }

  async press() {
    this.#since.clear();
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
