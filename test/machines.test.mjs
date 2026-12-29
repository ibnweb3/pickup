// The calls Pickup makes to virtax, against the fake control plane that virtax's SDK ships for tests.
import assert from "node:assert/strict";
import { after, before, test } from "node:test";
import { connect } from "virtax";
import { control } from "virtax/testing";
import { VirtaxMachines } from "../studio/virtax.mjs";

let fake, machines, client;
before(async () => {
  fake = await control();
  process.env.VIRTAX_API = "127.0.0.1";
  process.env.VIRTAX_API_KEY = "test";
  client = await connect();
  machines = await VirtaxMachines.open({ project: "one", image: "ghcr.io/example/machine:1", service: "metrics" });
  // "metrics" is the one guest service the fake cluster has.
  machines.play = async () => ({ seen: [] }); // the fake runs nothing inside its machines
});
after(() => fake.close());

test("a copy has no way out to the internet, and closing leaves nothing behind", { timeout: 20_000 }, async () => {
  const other = await client.network.create({ name: "somebody else's" });
  const source = await machines.boot("stage");
  const copy = await machines.copy(await machines.capture(source, "before-2"), "retake-2");
  for (const { id } of [source, copy]) {
    const [net] = (await client.machine.get(id)).shape.devices.filter(({ kind }) => kind === "net");
    assert.equal(net.egress, false);
  }
  await machines.rest(source);
  assert.equal((await client.machine.get(source.id)).phase, "hibernated");
  await machines.wake(source);
  assert.equal((await client.machine.get(source.id)).phase, "running");
  await machines.close();
  assert.deepEqual([await client.machine.list(), await client.point.list(), await client.disk.list()].map((left) => left.length), [0, 0, 0]);
  assert.deepEqual((await client.network.list()).map(({ id }) => id), [other.id]);
});
