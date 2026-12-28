// The first test on real virtax. It films a demo with a mistake in scene 2, retakes scene 2, and checks what came back.
//   node test/virtax.mjs OUT     needs VIRTAX_API, VIRTAX_API_KEY and MACHINE_IMAGE
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join as path } from "node:path";
import { deposit, scenes } from "../sample/scenes.mjs";
import { join, likeness } from "../studio/join.mjs";
import { Studio } from "../studio/studio.mjs";
import { VirtaxMachines } from "../studio/virtax.mjs";

const out = process.argv[2] ?? "out";
await mkdir(out, { recursive: true });
const { MACHINE_IMAGE: image, IMAGE_USER: username, IMAGE_PASSWORD: password } = process.env;
if (!image) throw new Error("MACHINE_IMAGE is not set");

const checks = [];
const check = (what, passed, detail) => { checks.push({ what, passed, detail }); console.log(`${passed ? "PASS" : "FAIL"}  ${what}  ${JSON.stringify(detail)}`); };
const times = {};
const timed = async (what, work) => { const began = performance.now(); try { return await work(); } finally { times[what] = Math.round(performance.now() - began); } };
const sha256 = async (file) => createHash("sha256").update(await readFile(file)).digest("hex");

const machines = await VirtaxMachines.open({ project: `test-${Date.now()}`, image, credentials: password && { username, password } });
const state = async (machine) => JSON.parse(await machines.run(machine, ["node", "-e", "fetch('http://127.0.0.1:8080/api/state').then(r=>r.text()).then(t=>process.stdout.write(t))"]));
let problem;
try {
  const studio = new Studio(machines, out);
  const first = await timed("film three scenes", () => studio.record(scenes));
  const before = await state(first.machine);
  check("the mistake is in the first film", before.balance === 5000, before);
  check("virtax's hook ended the films", first.scenes.slice(0, -1).every(({ take }) => take.endedBy === "capture"), first.scenes.map(({ take }) => ({ by: take.endedBy, ms: take.endedInMs })));

  const kept = await sha256(first.scenes[0].take.file);
  const { cut, stopped } = await timed("retake scene 2 and replay scene 3", () => studio.retake(first, 2, deposit(500)));
  check("scene 3 played itself again", !stopped, stopped ?? null);
  if (!stopped) {
    const now = await state(cut.machine);
    check("the wrong deposit is gone from the database", now.balance === 500 && now.deposits === 1, now);
    check("the rate that was only in memory came back", now.rate !== null && now.rate === before.rate, { before: before.rate, now: now.rate });
    check("the goal that was typed but never sent came back", now.goal === "A new laptop", now.goal); // no step after scene 1 types it
    check("the first machine was left alone", (await state(first.machine)).balance === 5000, "5000");
    check("scene 1's film was not touched", (await sha256(cut.scenes[0].take.file)) === kept, kept);
    check("the joined video plays cleanly with every frame", true, await join(cut, path(out, "retaken.mp4")));
    check("scene 2 begins on the picture scene 1 ended on", (await likeness(cut.scenes[0].take.file, cut.scenes[1].take.file)) > 35, "over 35 dB");
  }

  const again = await timed("retake with too small a deposit", () => studio.retake(first, 2, deposit(50)));
  check("it stops where the page is not the same", again.stopped?.scene === 3, again.stopped ?? null);

  const together = await timed("quick run, then all scenes at once", () => studio.together(scenes));
  const film = (cut) => cut.scenes.map(({ take: { frames, repeated } }) => ({ frames, repeated }));
  console.log("frames, and those repeated because the picture came late", JSON.stringify({ alone: film(first), together: film(together) }));
  check("scenes filmed at the same time join up", true, await join(together, path(out, "together.mp4")));
} catch (error) {
  problem = error.stack;
  console.error(problem);
} finally {
  await machines.close().catch((error) => { problem ??= `could not clean up: ${error.stack}`; });
}
await writeFile(path(out, "results.json"), JSON.stringify({ checks, times, problem: problem ?? null }, null, 2));
if (problem || checks.some(({ passed }) => !passed)) process.exit(1);
