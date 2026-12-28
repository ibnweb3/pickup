// Films the sample app for real. The machines here start again instead of being copied, so this tests the stage, the
// retake, the stop and the join, and not virtax. test/virtax.mjs does that.
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, before, test } from "node:test";
import { deposit, scenes } from "../sample/scenes.mjs";
import { join as joinScenes, likeness } from "../studio/join.mjs";
import { Studio } from "../studio/studio.mjs";
import { StartAgain } from "./start-again.mjs";

const machines = new StartAgain();
const sha256 = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
let out, studio, first;

before(async () => {
  out = process.env.OUT ?? (await mkdtemp(join(tmpdir(), "pickup-out-")));
  studio = new Studio(machines, out);
  first = await studio.record(scenes);
});
after(async () => { await machines.close(); if (!process.env.OUT) await rm(out, { recursive: true, force: true }); });

test("films every scene, and each capture ends its film", async () => {
  assert.equal((await machines.state(first.machine)).balance, 5000);
  assert.deepEqual(first.scenes.map(({ take }) => take.endedBy), ["capture", "capture", "asked"]);
  await joinScenes(first, join(out, "first.mp4"));
});

test("a scene begins on the picture the last one ended on", async () => {
  const [one, two, three] = first.scenes.map(({ take }) => take.file);
  for (const db of await Promise.all([likeness(one, two), likeness(two, three)])) assert.ok(db > 35, `${db} dB`);
});

test("retakes scene 2, and scene 3 plays itself again", async () => {
  const kept = await sha256(first.scenes[0].take.file);
  const { cut, stopped } = await studio.retake(first, 2, deposit(500));
  assert.equal(stopped, undefined);
  const { balance, deposits, goal } = await machines.state(cut.machine);
  assert.deepEqual({ balance, deposits, goal }, { balance: 500, deposits: 1, goal: "A new laptop" });
  assert.equal(await sha256(cut.scenes[0].take.file), kept);
  assert.notEqual(cut.scenes[2].take.sha256, first.scenes[2].take.sha256);
  await joinScenes(cut, join(out, "retaken.mp4"));
});

test("stops where the page is not the same any more", async () => {
  const { stopped } = await studio.retake(first, 2, deposit(50));
  assert.deepEqual(stopped, { scene: 3, step: 2, why: '"You are saving for: A new laptop" did not appear because of: Save at least 100 before you set a goal. OK' });
});

test("films all scenes at once after one quick run", async () => {
  const cut = await studio.together(scenes);
  await joinScenes(cut, join(out, "together.mp4"));
});
