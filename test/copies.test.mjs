// Several films at the same time, on this computer. As in film.test.mjs, the machines here start again instead of being copied.
import assert from "node:assert/strict";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join as path } from "node:path";
import { after, before, test } from "node:test";
import { address, deposit, scenes } from "../sample/scenes.mjs";
import { join } from "../studio/join.mjs";
import { Studio } from "../studio/studio.mjs";
import { StartAgain } from "./start-again.mjs";

const machines = new StartAgain();
const out = process.env.OUT ?? (await mkdtemp(path(tmpdir(), "pickup-out-")));
const studio = new Studio(machines, out);
before(() => studio.open(address));
after(async () => { await machines.close(); if (!process.env.OUT) await rm(out, { recursive: true, force: true }); });

test("films all scenes at once, or one by one when they would not match", async () => {
  const kept = await studio.together(scenes);
  assert.equal(kept, false); // these machines start again, so each shows another rate
  assert.equal(studio.cut.scenes.length, 3);
  await join(studio.cut, path(out, "together.mp4"));
});

test("another version may end another way", async () => {
  const [{ stopped }] = await studio.endings(1, [{ name: "Ama", steps: scenes[0].steps.map((step) => (step.at === "#name" ? { ...step, text: "Ama" } : step)) }]);
  assert.equal(stopped, undefined);
});

test("films three endings from one opening", async () => {
  const endings = await studio.endings(2, [500, 750, 50].map((amount) => ({ name: `${amount}`, steps: deposit(amount).steps })));
  assert.deepEqual(endings.map(({ name, scenes, stopped }) => [name, scenes?.length, stopped?.scene]), [["500", 3, undefined], ["750", 3, undefined], ["50", undefined, 3]]);
  await join(endings[1], path(out, "ending-750.mp4"));
});
