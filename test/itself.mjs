// Pickup films itself: node test/itself.mjs OUT [here]
// The page being filmed drives real machines through the door. "here" does it on this computer without virtax, straight through.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { mkdir } from "node:fs/promises";
import { createServer } from "node:http";
import { join as path } from "node:path";
import { startApp } from "../sample/server.mjs";
import { join } from "../studio/join.mjs";
import { Studio } from "../studio/studio.mjs";
import { VirtaxMachines } from "../studio/virtax.mjs";
import { Within } from "../studio/within.mjs";
import { address, ready, scenes } from "./itself-scenes.mjs";
import { StartAgain } from "./start-again.mjs";

const [out, where] = process.argv.slice(2);
await mkdir(out, { recursive: true });
const stop = new AbortController();
let within, checks = 0, failed = false;
const check = (what, passed, detail) => { checks++; failed ||= !passed; console.log(`${passed ? "PASS" : "FAIL"}  ${what}  ${JSON.stringify(detail ?? null)}`); };
const timed = async (what, work) => { const began = performance.now(); try { return await work(); } finally { console.log(`${what}: ${((performance.now() - began) / 1000).toFixed(1)} s`); } };

if (where === "here") {
  const door = createServer(async (request, response) => {
    let ask = "";
    for await (const part of request) ask += part;
    response.end(await within.reply(request.url.slice(1), ask));
  }).listen(0, "127.0.0.1");
  await once(door, "listening");
  const pickup = async (dir, id) => {
    const node = spawn(process.execPath, ["studio/main.mjs"], { env: { ...process.env, PICKUP_DOOR: `http://127.0.0.1:${door.address().port}/${id}`, PORT: "0", OUT: path(dir, "films") }, stdio: ["ignore", "pipe", "inherit"] });
    const [said] = await once(node.stdout, "data");
    return { port: Number(/:(\d+)/.exec(String(said).replace("127.0.0.1", ""))[1]), close: async () => { const ended = once(node, "exit"); node.kill(); await ended; } };
  };
  const apps = { stage: pickup, within: (dir) => startApp({ port: 0, file: path(dir, "savings.db") }) };
  within = new Within(new StartAgain((dir, id, name) => apps[name](dir, id)));
} else {
  const { MACHINE_IMAGE, ITSELF_IMAGE, IMAGE_USER: username, IMAGE_PASSWORD: password, DOOR, DOOR_KEY } = process.env;
  within = new Within(await VirtaxMachines.open({ project: `itself-${Date.now()}`, image: ITSELF_IMAGE, credentials: { username, password } }), MACHINE_IMAGE);
  within.wait(DOOR, DOOR_KEY, stop.signal);
}

try {
  const studio = new Studio(within, out);
  await timed("start both", () => studio.open(address, ready));
  for (const scene of scenes) {
    const stopped = await timed("film", () => studio.film(scene));
    if (stopped) throw new Error(`"${scene.name}", step ${stopped.step}: ${stopped.why}`);
    check(`films "${scene.name}"`, true, studio.cut.scenes.at(-1).take.frames);
  }
  check("the video plays cleanly", true, await join(studio.cut, path(out, "itself.mp4")));

  if (where !== "here") {
    // The page is taken back to before its own retake, so the machine it films has to hold the wrong deposit again.
    await timed("go back", () => studio.back(3));
    await timed("the rest plays itself", () => studio.catchUp());
    check("the later scenes of a Pickup that films played themselves", !studio.stopped, studio.stopped);
    check("the second video plays cleanly", true, await join({ scenes: [...studio.cut.scenes] }, path(out, "itself-again.mp4")));
  }
} catch (error) {
  failed = true;
  console.error(error);
} finally {
  stop.abort();
  await within.close();
}
process.exit(failed ? 1 : 0);
