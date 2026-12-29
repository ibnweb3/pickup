// The page's calls, made the way an agent would: try a scene by hand, film it, redo it, and take the old one back.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { address } from "../sample/scenes.mjs";
import { serve } from "../studio/server.mjs";
import { StartAgain } from "./start-again.mjs";

let pickup, base, out;
before(async () => {
  out = await mkdtemp(join(tmpdir(), "pickup-out-"));
  pickup = await serve({ machines: new StartAgain(), url: address, dir: out, port: 0 });
  base = `http://127.0.0.1:${pickup.port}`;
  await pickup.ready;
});
after(async () => { await pickup.close(); await rm(out, { recursive: true, force: true }); });

const call = async (name, body = {}) => (await fetch(`${base}/api/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
const click = async (selector) => call("touch", { click: await pickup.studio.machine.tab.run(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(document.querySelector("${selector}").getBoundingClientRect())`) });

test("films what was tried by hand, redoes it, and takes the old take back", async () => {
  assert.match((await call("film", { name: "Nothing" })).problem, /Click through the scene first/);
  await click("#name");
  await call("touch", { text: "Ama" });
  await click("#open");
  await call("film", { name: "Open an account" });
  await click("#amount");
  await call("touch", { text: "5000" });
  await call("touch", { key: "Enter" });
  const first = await call("film", { name: "Deposit" });
  assert.equal(first.problem, undefined);
  assert.deepEqual(first.scenes.map(({ name }) => name), ["Open an account", "Deposit"]);

  const back = await call("redo", { scene: 2 });
  assert.deepEqual([back.scenes.length, back.redoing, back.canUndo, back.video], [1, "Deposit", true, undefined]);
  await click("#amount");
  await call("touch", { text: "500" });
  await click("#deposit");
  const second = await call("film", { name: "Deposit" });
  assert.equal(second.scenes[0].sha256, first.scenes[0].sha256);
  assert.notEqual(second.scenes[1].sha256, first.scenes[1].sha256);
  assert.equal((await call("undo")).scenes[1].sha256, first.scenes[1].sha256);
});

test("a scene done by hand has to end the way it did, or it stops", async () => {
  await click("#goal");
  await call("touch", { text: "A boat" });
  await click("#set-goal");
  await call("film", { name: "Goal" });
  await call("redo", { scene: 2 });
  await click("#amount");
  await call("touch", { text: "50" });
  await click("#deposit");
  const { stopped, video } = await call("film", { name: "Deposit" });
  assert.deepEqual([stopped?.scene, video], [3, undefined]);
  assert.match(stopped.why, /^"You are saving for: A boat" did not appear because of: Save at least 100/);
  assert.equal((await call("undo")).scenes.length, 3);
});

test("serves films in pieces and the live picture, and nothing outside its folder", async () => {
  const { video } = await (await fetch(`${base}/api/state`)).json();
  const piece = await fetch(`${base}/films/${video.file}`, { headers: { range: "bytes=4-7" } });
  assert.deepEqual([piece.status, await piece.text()], [206, "ftyp"]);
  const live = await fetch(`${base}/live`);
  assert.equal(Buffer.from(await live.arrayBuffer()).subarray(0, 2).toString("hex"), "ffd8");
  assert.match(live.headers.get("picture"), /^\d+\.\d+$/);
  assert.equal((await fetch(`${base}/films/..%2Fpackage.json`)).status, 404);
  assert.equal((await fetch(`${base}/api/undo`, { method: "POST", body: "{}" })).status, 415);
});
