// Films an app that is not ours: node test/own-app.mjs FOLDER OUT [here]
// FOLDER/scenes.mjs says where the app answers, what to do in it, which scene 2 was meant, and what it must have saved.
// "here" runs it on this computer without virtax, with the app started by FOLDER/here.mjs.
import { mkdir, writeFile } from "node:fs/promises";
import { join as path, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { join } from "../studio/join.mjs";
import { Studio } from "../studio/studio.mjs";
import { VirtaxMachines } from "../studio/virtax.mjs";
import { StartAgain } from "./start-again.mjs";

const [folder, out, where] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const load = (file) => import(pathToFileURL(resolve(folder, file)));
const { address, scenes, fixed, saved, holds } = await load("scenes.mjs");
const { OWN_IMAGE: image, IMAGE_USER: username, IMAGE_PASSWORD: password } = process.env;
const machines = where === "here"
  ? new StartAgain((await load("here.mjs")).default)
  : await VirtaxMachines.open({ project: `own-${Date.now()}`, image, credentials: password && { username, password } });

let failed = false;
const check = (what, passed, detail) => { failed ||= !passed; console.log(`${passed ? "PASS" : "FAIL"}  ${what}  ${JSON.stringify(detail ?? null)}`); };
const timed = async (what, work) => { const began = performance.now(); const result = await work(); console.log(`${what}: ${((performance.now() - began) / 1000).toFixed(1)} s`); return result; };
try {
  const studio = new Studio(machines, out);
  await timed("start", () => studio.open(address));
  for (const scene of scenes) {
    const stopped = await timed("film", () => studio.film(scene));
    if (stopped) await writeFile(path(out, "stopped.jpg"), Buffer.from((await machines.look(studio.machine)).jpeg, "base64"));
    if (stopped) throw new Error(`"${scene.name}", step ${stopped.step}: ${stopped.why}`);
    check(`films "${scene.name}"`, true, studio.cut.scenes.at(-1).take.frames);
    for (const each of studio.cut.scenes.at(-1).take.told) if (each.moved) console.log("moved", JSON.stringify(each));
  }
  await join(studio.cut, path(out, "before.mp4"));
  const kept = studio.cut.scenes[0].take.sha256;
  await timed("go back", () => studio.back(2));
  const stopped = await timed("film scene 2 again", () => studio.film(fixed));
  await timed("the rest plays itself", () => studio.catchUp());
  check("the later scenes played themselves", !stopped && !studio.stopped, stopped ?? studio.stopped);
  const state = where === "here"
    ? await (await fetch(`http://127.0.0.1:${studio.machine.app.port}${saved}`)).json()
    : JSON.parse(await machines.run(studio.machine, ["node", "-e", `fetch(${JSON.stringify(new URL(saved, address).href)}).then(r=>r.text()).then(t=>process.stdout.write(t))`]));
  check("the app saved what was meant", holds(state), state);
  check("scene 1 was not filmed again", studio.cut.scenes[0].take.sha256 === kept);
  check("the video plays cleanly", true, await join(studio.cut, path(out, "after.mp4")));
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  await machines.close();
}
process.exit(failed ? 1 : 0);
