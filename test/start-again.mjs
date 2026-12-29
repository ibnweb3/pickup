// The way without virtax: to get back to a scene, start everything again and hurry through the scenes before it.
// It runs the same stage and studio on any computer. It also shows what this way loses: whatever was only in memory.
import { spawn } from "node:child_process";
import { existsSync, readdirSync } from "node:fs";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import { startApp } from "../sample/server.mjs";
import { Browser } from "../stage/browser.mjs";
import { Stage } from "../stage/stage.mjs";

const installed = join(process.env.LOCALAPPDATA ?? homedir(), "ms-playwright");
const chrome = process.env.CHROME ?? [
  "/usr/bin/chromium",
  ...(existsSync(installed) ? readdirSync(installed).filter((name) => /^chromium-\d/.test(name)).sort().reverse().map((name) => join(installed, name, "chrome-win64/chrome.exe")) : []),
].find(existsSync);

const sample = (dir) => startApp({ port: 0, file: join(dir, "savings.db") });

export class StartAgain {
  #all = new Set(); #app; #scale;

  // `app` starts the app with its files in a folder of its own, and answers { port, close }.
  constructor(app = sample, scale = 1) { this.#app = app; this.#scale = scale; }

  #made = 0;
  async boot(name) {
    if (!chrome) throw new Error("Chromium was not found. Set CHROME to its path.");
    const id = `here-${++this.#made}`;
    const dir = await mkdtemp(join(tmpdir(), "pickup-"));
    const app = await this.#app(dir, id, name);
    const browser = spawn(chrome, ["--headless=new", "--remote-debugging-port=0", `--user-data-dir=${join(dir, "profile")}`, "--no-first-run", "--hide-scrollbars", "about:blank"], { stdio: ["ignore", "ignore", "pipe"] });
    const port = await new Promise((resolve, reject) => {
      let said = "";
      browser.stderr.on("data", (text) => { const found = /127\.0\.0\.1:(\d+)/.exec((said += text)); if (found) resolve(Number(found[1])); });
      browser.once("exit", () => reject(new Error(`the browser ended: ${said}`)));
    });
    const tab = await Browser.connect(port, { scale: this.#scale });
    const machine = { id, dir, app, browser, tab, stage: new Stage(tab, dir), played: [] };
    this.#all.add(machine);
    return machine;
  }

  async capture(machine) { await machine.stage.beforeCapture(); return { url: machine.url, played: [...machine.played] }; }

  async copy(point, name) {
    const machine = await this.boot(name);
    await this.open(machine, point.url);
    for (const steps of point.played) await this.play(machine, { steps, pace: 0 });
    return machine;
  }

  open(machine, url) { machine.url = url; return machine.stage.open({ url: Object.assign(new URL(url), { port: machine.app.port }).href }); }
  look(machine, after) { return machine.stage.look({ after }); }
  touch(machine, event) { return machine.stage.touch(event); }
  steps(machine) { return machine.stage.steps(); }

  async play(machine, request) {
    const played = await machine.stage.play(request);
    machine.played.push(request.steps);
    return played;
  }

  async take(machine) { const take = await machine.stage.take(); return { ...take, bytes: await readFile(take.file) }; }
  async rest() {}
  async wake() {}
  state(machine) { return fetch(`http://127.0.0.1:${machine.app.port}/api/state`).then((r) => r.json()); }

  async remove(machine) {
    if (!this.#all.delete(machine)) return;
    const { dir, app, browser, tab } = machine;
    const ended = new Promise((done) => browser.once("exit", done));
    await tab.send("Browser.close").catch(() => {});
    await Promise.all([ended, app.close()]);
    await rm(dir, { recursive: true, force: true, maxRetries: 10, retryDelay: 200 });
  }

  async close() { await Promise.all([...this.#all].map((machine) => this.remove(machine))); }
}
