// One of many runs on real virtax: a demo with a mistake is filmed, taken back, filmed again, and measured.
//   node test/repeat.mjs OUT     needs what test/virtax.mjs needs. Writes OUT/run.json, however far it came.
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join as path } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { address, deposit, scenes } from "../sample/scenes.mjs";
import { join, likeness } from "../studio/join.mjs";
import { Studio } from "../studio/studio.mjs";
import { VirtaxMachines } from "../studio/virtax.mjs";

const out = process.argv[2] ?? "out";
await mkdir(out, { recursive: true });
const { MACHINE_IMAGE: image, IMAGE_USER: username, IMAGE_PASSWORD: password } = process.env;
const run = { ms: {}, passed: false, step: "connect to virtax" };
const does = async (step, work) => {
  run.step = step;
  const began = performance.now();
  const value = await work();
  run.ms[step] = Math.round(performance.now() - began);
  return value;
};
const must = (true_, what) => { if (!true_) throw new Error(what); };
const played = (stopped) => must(!stopped, `it stopped: ${stopped?.why}`);
const sha256 = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");
// What the kernel could not hand out, in MiB, as virtax counts it. This program runs on the worker itself.
const inUse = async () => {
  const of = (await readFile("/proc/meminfo", "utf8")).matchAll(/^(MemTotal|MemAvailable): +(\d+)/gm);
  const { MemTotal, MemAvailable } = Object.fromEntries([...of].map(([, name, kib]) => [name, kib / 1024]));
  return Math.round(MemTotal - MemAvailable);
};
const settled = async () => { await sleep(5000); return inUse(); };

let machines;
try {
  machines = await VirtaxMachines.open({ project: `repeat-${Date.now()}`, image, credentials: password && { username, password } });
  const state = async (machine) => JSON.parse(await machines.run(machine, ["node", "-e", "fetch('http://127.0.0.1:8080/api/state').then(r=>r.text()).then(t=>process.stdout.write(t))"]));
  const studio = new Studio(machines, out);
  const none = await settled();
  await does("start the machine", () => studio.open(address));
  run.first = (await settled()) - none;
  await does("film three scenes", async () => {
    for (const scene of scenes) {
      const began = performance.now();
      played(await studio.film(scene));
      const { endedInMs, ms, frames, told } = studio.cut.scenes.at(-1).take;
      console.log(scene.name, JSON.stringify({ whole: Math.round(performance.now() - began), endedInMs, ms, frames }));
      for (const each of told) console.log("told", JSON.stringify(each));
    }
  });
  const before = await state(studio.machine);
  must(before.balance === 5000, "the mistake was not made");
  const [opening] = studio.cut.scenes;
  const kept = await sha256(opening.take.file);

  await does("go back", () => studio.back(2));
  await does("film scene 2 again", async () => played(await studio.film(deposit(500))));
  await does("scene 3 replays", async () => { await studio.catchUp(); played(studio.stopped); });
  await does("check the app", async () => {
    const now = await state(studio.machine);
    must(now.balance === 500 && now.deposits === 1, `the balance is ${now.balance}`);
    must(now.rate !== null && now.rate === before.rate, "what was only in memory is lost");
    must(now.goal === "A new laptop", "what was typed and not sent is lost");
  });
  await does("check the video", async () => {
    must((await sha256(opening.take.file)) === kept, "scene 1 was touched");
    await join(studio.cut, path(out, "retaken.mp4"));
    must((await likeness(studio.cut.scenes[0].take.file, studio.cut.scenes[1].take.file)) > 35, "scene 2 does not begin where scene 1 ended");
  });

  const alone = await settled();
  const copy = await does("copy a machine", () => machines.copy(studio.cut.points[1], "copy"));
  must((await state(copy)).balance === 0, "the copy is not as it was before scene 2");
  run.copy = (await settled()) - alone;
  run.passed = true;
} catch (error) {
  console.error(error);
  run.why = error.message;
} finally {
  await machines?.close().catch((error) => { run.passed = false; run.why ??= `closing: ${error.message}`; });
  await writeFile(path(out, "run.json"), JSON.stringify(run));
  console.log(run);
}
process.exit(run.passed ? 0 : 1);
