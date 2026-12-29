// The test on real virtax. It films a demo with a mistake in scene 2, retakes scene 2, and checks what came back.
//   node test/virtax.mjs OUT     needs VIRTAX_API, VIRTAX_API_KEY and MACHINE_IMAGE
import { createHash } from "node:crypto";
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { join as path } from "node:path";
import { address, deposit, scenes } from "../sample/scenes.mjs";
import { join, likeness } from "../studio/join.mjs";
import { serve } from "../studio/server.mjs";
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
  const filmed = (cut) => cut.scenes.map(({ take: { frames, repeated, endedBy, endedInMs } }) => ({ frames, repeated, endedBy, endedInMs }));
  await timed("start the machine", () => studio.open(address));
  const missed = await timed("film three scenes", async () => { for (const scene of scenes) { const stopped = await studio.film(scene); if (stopped) return stopped; } });
  if (missed) throw new Error(`scene ${studio.cut.scenes.length + 1}, step ${missed.step}: ${missed.why}`);
  const first = studio.cut;
  const before = await state(studio.machine);
  check("the mistake is in the first film", before.balance === 5000, before);
  check("virtax's hook ended the films", first.scenes.every(({ take }) => take.endedBy === "capture"), filmed(first));

  const kept = await sha256(first.scenes[0].take.file);
  await timed("go back to before scene 2", () => studio.back(2));
  await timed("film scene 2 again", () => studio.film(deposit(500)));
  await timed("scene 3 plays itself again", () => studio.catchUp());
  check("scene 3 played itself again", !studio.stopped, studio.stopped ?? null);
  const now = await state(studio.machine);
  check("the wrong deposit is gone from the database", now.balance === 500 && now.deposits === 1, now);
  check("the rate that was only in memory came back", now.rate !== null && now.rate === before.rate, { before: before.rate, now: now.rate });
  check("the goal that was typed but never sent came back", now.goal === "A new laptop", now.goal); // no step after scene 1 types it
  check("scene 1's film was not touched", (await sha256(studio.cut.scenes[0].take.file)) === kept, kept);
  check("the joined video plays cleanly with every frame on time", true, await join(studio.cut, path(out, "retaken.mp4")));
  check("scene 2 begins on the picture scene 1 ended on", (await likeness(studio.cut.scenes[0].take.file, studio.cut.scenes[1].take.file)) > 35, "over 35 dB");

  await timed("take the old cut back", () => studio.undo());
  check("the old take can be put back, deposit and all", (await state(studio.machine)).balance === 5000, "5000");

  const endings = await timed("film three endings at the same time", () => studio.endings(2, [500, 750, 1000].map((amount) => ({ name: `${amount}`, steps: deposit(amount).steps }))));
  for (const { name, scenes: all, stopped } of endings) check(`the ending with ${name} joins up`, Boolean(all), all ? await join({ scenes: all }, path(out, `ending-${name}.mp4`)) : stopped);

  await studio.back(2);
  await studio.film(deposit(50));
  await studio.catchUp();
  check("it stops where the page is not the same", studio.stopped?.scene === 3, studio.stopped ?? null);

  await studio.undo();
  await studio.back(1);
  const kept3 = await timed("quick run, then all scenes at once", () => studio.together(scenes));
  check("scenes filmed at the same time match where they join", kept3, filmed(studio.cut));
  check("and play cleanly", true, await join(studio.cut, path(out, "together.mp4")));

  // Scene 4 by hand, the way the page does it: clicks on the live picture, filmed afterwards from before they were made.
  const { seq, jpeg } = await machines.look(studio.machine);
  check("the live picture comes out of the machine", Buffer.from(jpeg, "base64").subarray(0, 2).toString("hex") === "ffd8", { seq });
  await timed("click and type by hand", async () => {
    await studio.touch({ click: [560, 390] });
    for (const text of "250") await studio.touch({ text });
    await studio.touch({ key: "Enter" });
  });
  await studio.filmTried("Add a little more");
  check("what was tried by hand is filmed, and happened once", (await state(studio.machine)).balance === 5250, studio.cut.scenes.at(-1).steps);

  // The same machines behind the page, asked over HTTP as the page asks.
  await machines.remove(studio.machine);
  const page = await serve({ machines, url: address, dir: path(out, "page"), port: 0 });
  await page.ready;
  const call = async (name, body) => (await fetch(`http://127.0.0.1:${page.port}/api/${name}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) })).json();
  await call("touch", { click: [548, 429] });
  await call("touch", { text: "Ama" });
  await call("touch", { click: [890, 429] });
  const live = await fetch(`http://127.0.0.1:${page.port}/live`);
  const { scenes: made, video, problem: wrong } = await call("film", { name: "Open an account" });
  check("the page films a scene done by hand", live.headers.get("content-type") === "image/jpeg" && made.length === 1 && Boolean(video) && (await state(page.studio.machine)).name === "Ama", wrong ?? video);
} catch (error) {
  problem = error.stack;
  console.error(problem);
} finally {
  await machines.close().catch((error) => { problem ??= `could not clean up: ${error.stack}`; });
}
await writeFile(path(out, "results.json"), JSON.stringify({ checks, times, problem: problem ?? null }, null, 2));
process.exit(problem || checks.some(({ passed }) => !passed) ? 1 : 0);
