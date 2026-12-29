// Going back takes an app's own machines back with it. The machines here are only numbers that can be added to.
import assert from "node:assert/strict";
import { test } from "node:test";
import { Within } from "../studio/within.mjs";

class Counters {
  all = new Set(); booted = [];
  #made = 0;
  #add(value) { const machine = { id: `real-${++this.#made}`, value }; this.all.add(machine); return machine; }
  async boot(name, image) { this.booted.push(image); return this.#add(0); }
  async capture({ value }) { return { value }; }
  async copy({ value }) { return this.#add(value); }
  async remove(machine) { assert.ok(this.all.delete(machine)); }
  async touch(machine, { add }) { return (machine.value += add); }
}

test("a copy of the app finds its machines as they were at the point", async () => {
  const counters = new Counters();
  const within = new Within(counters, "theirs");
  const app = await within.boot("stage");
  const theirs = await within.answer(app.id, { does: "boot" });
  assert.deepEqual(counters.booted, [undefined, "theirs"]);
  const add = (machine, number) => within.answer(machine.id, { does: "touch", machine: theirs, event: { add: number } });
  await add(app, 5);
  const five = await within.answer(app.id, { does: "capture", machine: theirs });
  const point = await within.capture(app);

  await add(app, 100);
  await within.answer(app.id, { does: "remove", machine: theirs }); // even a machine the app has thrown away since
  const again = await within.copy(point);
  assert.equal(await add(again, 1), 6);
  const other = await within.copy(point);
  assert.equal(await add(other, 2), 7); // and each copy has its own
  const older = await within.answer(again.id, { does: "copy", point: five });
  assert.equal(await within.answer(again.id, { does: "touch", machine: older, event: { add: 0 } }), 5);

  await assert.rejects(within.answer(other.id, { does: "touch", machine: older, event: { add: 1 } }), /no such machine/);
  await assert.rejects(within.answer("a stranger", { does: "boot" }), /has no machines/);
  for (const machine of [app, again, other]) await within.remove(machine);
  assert.equal(counters.all.size, 0);
});

test("an app may ask before its machine is known to have started", async () => {
  const counters = new Counters();
  let ready;
  const boot = counters.boot.bind(counters);
  counters.boot = async (name, image) => { const machine = await boot(name, image); if (!image) await new Promise((go) => { ready = go; }); return machine; };
  const within = new Within(counters, "theirs");
  const starting = within.boot("stage");
  await new Promise(setImmediate);
  const early = within.answer("real-1", { does: "boot" });
  ready();
  assert.deepEqual(await early, { id: "machine-1" });
  assert.equal((await starting).id, "real-1");
});
