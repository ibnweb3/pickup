// Films the sample app for real. The machines here start again instead of being copied, so this tests the stage and the
// studio, and not virtax. test/virtax.mjs does that.
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as path } from "node:path";
import { after, before, test } from "node:test";
import { promisify } from "node:util";
import { address, deposit, scenes } from "../sample/scenes.mjs";
import { join, likeness } from "../studio/join.mjs";
import { act, sameName } from "../stage/act.mjs";
import { Studio } from "../studio/studio.mjs";
import { StartAgain } from "./start-again.mjs";

const run = promisify(execFile);
const machines = new StartAgain();
const sha256 = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
const out = process.env.OUT ?? (await mkdtemp(path(tmpdir(), "pickup-out-")));
const studio = new Studio(machines, out);
let first;

before(async () => {
  await studio.open(address);
  for (const scene of scenes) assert.equal(await studio.film(scene), undefined);
  first = studio.cut;
});
after(async () => { await machines.close(); if (!process.env.OUT) await rm(out, { recursive: true, force: true }); });

test("films every scene, and each capture ends its film", async () => {
  assert.equal((await machines.state(studio.machine)).balance, 5000);
  assert.deepEqual(first.scenes.map(({ take }) => take.endedBy), ["capture", "capture", "capture"]);
  await join(first, path(out, "first.mp4"));
  // The page's background is #eef2ee, read here from the corner as a player that trusts the file's own labels reads it.
  const { stdout } = await run("ffmpeg", ["-v", "error", "-i", path(out, "first.mp4"), "-frames:v", "1", "-vf", "crop=8:8:0:0,scale=1:1,format=rgb24", "-f", "rawvideo", "-"], { encoding: "buffer" });
  for (const [i, value] of [0xee, 0xf2, 0xee].entries()) assert.ok(Math.abs(stdout[i] - value) <= 3, `the corner is ${stdout.toString("hex")}`);
  const { stdout: labels } = await run("ffprobe", ["-v", "error", "-show_entries", "stream=color_range,color_space", "-of", "csv=p=0", path(out, "first.mp4")]);
  assert.match(labels, /^tv,bt709/);
  const [one, two, three] = first.scenes.map(({ take }) => take.file);
  for (const db of await Promise.all([likeness(one, two), likeness(two, three)])) assert.ok(db > 35, `${db} dB`);
});

test("retakes scene 2, scene 3 plays itself again, and the old cut can be taken back", async () => {
  const kept = await sha256(first.scenes[0].take.file);
  await studio.back(2);
  await studio.film(deposit(500));
  await studio.catchUp();
  assert.equal(studio.stopped, undefined);
  const { balance, deposits, goal } = await machines.state(studio.machine);
  assert.deepEqual({ balance, deposits, goal }, { balance: 500, deposits: 1, goal: "A new laptop" });
  assert.equal(await sha256(studio.cut.scenes[0].take.file), kept);
  assert.notEqual(studio.cut.scenes[2].take.sha256, first.scenes[2].take.sha256);
  await join(studio.cut, path(out, "retaken.mp4"));
  await studio.undo();
  assert.equal(studio.cut, first);
  assert.equal((await machines.state(studio.machine)).balance, 5000);
});

test("a button may count differently in a retake, but not be called something else", () => {
  assert.ok(sameName("button: Watch it (16.2 s)", "button: Watch it (9 s)"));
  assert.ok(!sameName("button: Pay 500", "button: Refund 500"));
  assert.ok(!sameName("button: Basket (3)", "button: Basket"));
});

test("a scene that empties a field leaves it empty when it plays again", async () => {
  const { tab } = studio.machine;
  await act(tab, [{ do: "type", at: "#amount", text: "75" }, { do: "type", at: "#amount", text: "" }], { pace: 0 });
  assert.equal(await tab.run(`document.querySelector("#amount").value`), "");
});

test("stops where the page is not the same any more, and goes on from a scene done by hand", async () => {
  await studio.back(2);
  await studio.film(deposit(50));
  await studio.catchUp();
  assert.deepEqual(studio.stopped, { scene: 3, name: "Set the goal", step: 2, why: '"You are saving for: A new laptop" did not appear because of: Save at least 100 before you set a goal.' });

  // By hand: put 100 in first, then set the goal. The clicks land where a person would see the targets.
  const at = (selector) => studio.machine.tab.run(`(({ x, y, width, height }) => [x + width / 2, y + height / 2])(document.querySelector("${selector}").getBoundingClientRect())`);
  await studio.touch({ key: "Escape" });
  await studio.touch({ click: await at("#amount") });
  for (const text of "1000") await studio.touch({ text });
  await studio.touch({ key: "Backspace" });
  await studio.touch({ key: "Enter" });
  await studio.touch({ click: await at("#set-goal") });
  await studio.filmTried("Set the goal");
  assert.deepEqual(studio.cut.scenes[2].steps, [
    { do: "press", key: "Escape" }, { do: "type", at: "#amount", text: "100" }, { do: "press", key: "Enter" }, { do: "click", at: "#set-goal" },
  ]);
  const { balance, goal } = await machines.state(studio.machine);
  assert.deepEqual({ balance, goal, later: studio.later, stopped: studio.stopped }, { balance: 150, goal: "A new laptop", later: [], stopped: undefined });
});
