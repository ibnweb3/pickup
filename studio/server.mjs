// The page people film with, and the calls behind it, which a script or an agent can make just as well.
import { createReadStream } from "node:fs";
import { readFile, stat } from "node:fs/promises";
import { createServer } from "node:http";
import { basename, join as path } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import { FPS } from "../stage/recorder.mjs";
import { join } from "./join.mjs";
import { Studio } from "./studio.mjs";

const PAGE = { "/": ["index.html", "text/html"], "/page.css": ["page.css", "text/css"], "/page.js": ["page.js", "text/javascript"], "/icon.svg": ["icon.svg", "image/svg+xml"] };

export async function serve({ machines, url, dir, port = 8090, host = "127.0.0.1" }) {
  const studio = new Studio(machines, dir);
  const listeners = new Set(); // pages waiting for news
  let busy = "Starting the machine", problem, last, video, endings = [], endingsOf, videos = 0, replaying = false;

  const seconds = (scenes) => scenes.reduce((sum, { take }) => sum + take.frames, 0) / FPS;
  const redoing = () => studio.stopped?.name ?? studio.previous?.scenes[studio.cut.scenes.length]?.name;
  // The scenes after the one being redone or replayed now.
  const later = () => { const left = studio.previous ? studio.previous.scenes.length - studio.cut.scenes.length - 1 : 0; return left > 0 ? studio.later.slice(-left) : []; };
  const state = () => ({
    busy, problem, last, video, endings, endingsOf,
    scenes: (studio.cut?.scenes ?? []).map(({ name, steps, seen, take }) => ({
      name,
      steps,
      labels: (seen ?? []).slice(0, steps.length).map((entry) => (typeof entry === "string" ? entry : null)),
      file: basename(take.file),
      sha256: take.sha256,
      seconds: take.frames / FPS,
    })),
    later: later().map(({ name }) => name),
    stopped: studio.stopped,
    redoing: redoing(), replaying,
    canUndo: Boolean(studio.previous),
    tried: Boolean(studio.tried),
  });
  const tell = () => { for (const page of listeners) page.write(`data: ${JSON.stringify(state())}\n\n`); };

  // One thing at a time: there is one machine to film in.
  async function job(what, work) {
    if (busy) throw new Error(`Wait for this to finish: ${busy}`);
    busy = what;
    problem = undefined;
    tell();
    const began = performance.now();
    try {
      await work();
      last = studio.stopped ? undefined : { what, seconds: (performance.now() - began) / 1000 };
    } catch (error) {
      console.error(error);
      problem = error.message;
      last = undefined;
    } finally {
      busy = undefined;
      tell();
    }
  }
  const joined = async (scenes) => {
    const { file } = await join({ scenes }, path(dir, `video-${++videos}.mp4`));
    return { file: basename(file), seconds: seconds(scenes) };
  };
  const rejoin = async () => { video = studio.cut.scenes.length && !studio.later.length ? await joined(studio.cut.scenes) : undefined; };
  const clearEndings = () => { endings = []; endingsOf = undefined; };

  const calls = {
    touch: (event) => {
      if (busy) throw new Error(`Wait for this to finish: ${busy}`);
      if (!studio.machine) throw new Error("Wait for the app to finish starting.");
      return studio.touch(event);
    },
    film: ({ name }) => job("Filming the scene", async () => {
      await studio.filmTried(String(name || redoing() || `Scene ${studio.cut.scenes.length + 1}`));
      clearEndings();
      if (studio.later.length) { busy = "Playing the later scenes again"; replaying = true; tell(); }
      try { await studio.catchUp(); } finally { replaying = false; }
      await rejoin();
    }),
    redo: ({ scene }) => {
      const number = Number(scene);
      if (!Number.isInteger(number) || number < 1) throw new Error(`There is no scene ${scene}.`);
      return job(`Going back to just before scene ${number}`, async () => { await studio.back(number); video = undefined; clearEndings(); });
    },
    undo: () => job("Putting the old take back", async () => { await studio.undo(); clearEndings(); await rejoin(); }),
    endings: ({ scene, ways }) => {
      const number = Number(scene);
      if (!Array.isArray(ways) || !ways.length) throw new Error("Type at least one version first.");
      const target = studio.cut?.scenes[number - 1];
      if (!target) throw new Error(`There is no scene ${scene}.`);
      return job(`Filming ${ways.length} versions at the same time`, async () => {
        clearEndings();
        endings = await Promise.all((await studio.endings(number, ways)).map(async ({ name, scenes, stopped }) => ({ name, stopped, ...(scenes && (await joined(scenes))) })));
        endingsOf = { scene: number, name: target.name };
      });
    },
    script: ({ scenes }) => {
      if (!Array.isArray(scenes) || !scenes.length) throw new Error("Give at least one scene.");
      return job("Filming all the scenes at the same time", async () => { clearEndings(); await studio.together(scenes); await rejoin(); });
    },
  };

  // The next picture of the live app. A picture is named by its machine and its number there, for the machine changes.
  const numbers = new WeakMap();
  let count = 0;
  async function live(after, request) {
    while (server.listening && !request.destroyed) {
      const { machine } = studio;
      if (!machine) { await sleep(200); continue; }
      try {
        if (!numbers.has(machine)) numbers.set(machine, ++count);
        const [of, seq] = after?.split(".").map(Number) ?? [];
        const next = await machines.look(machine, of === numbers.get(machine) ? seq : undefined);
        return { name: `${numbers.get(machine)}.${next.seq}`, jpeg: Buffer.from(next.jpeg, "base64") };
      } catch {
        await sleep(200); // still starting, asleep, being saved, or just replaced
      }
    }
    throw new Error("Pickup is closing.");
  }

  const server = createServer(async (request, response) => {
    const { pathname, searchParams } = new URL(request.url, "http://pickup");
    const answer = (status, body) => response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(body));
    try {
      if (request.method === "POST") {
        const call = pathname.startsWith("/api/") && Object.hasOwn(calls, pathname.slice(5)) && calls[pathname.slice(5)];
        if (!call) return answer(404, { problem: "There is no such call." });
        // Only this page and programs can send JSON here: another site's page would need permission first, and gets none.
        const type = (request.headers["content-type"] ?? "").split(";")[0].trim().toLowerCase();
        if (type !== "application/json") return answer(415, { problem: "Send JSON." });
        let text = "";
        for await (const part of request) text += part;
        let body;
        try { body = JSON.parse(text || "{}"); } catch { return answer(400, { problem: "That request could not be read." }); }
        await call(body);
        return answer(200, state());
      }
      if (PAGE[pathname]) {
        const [file, type] = PAGE[pathname];
        return response.writeHead(200, { "content-type": type }).end(await readFile(new URL(`../page/${file}`, import.meta.url)));
      }
      if (pathname === "/api/state") return answer(200, state());
      if (pathname === "/events") {
        response.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store" }).write(`data: ${JSON.stringify(state())}\n\n`);
        listeners.add(response);
        return response.on("close", () => listeners.delete(response));
      }
      if (pathname === "/live") {
        const { name, jpeg } = await live(searchParams.get("after"), request);
        if (request.destroyed) return;
        return response.writeHead(200, { "content-type": "image/jpeg", "cache-control": "no-store", picture: name }).end(jpeg);
      }
      if (/^\/films\/[\w-]+\.mp4$/.test(pathname)) return await film(path(dir, basename(pathname)), request, response);
      answer(404, { problem: "There is nothing here." });
    } catch (error) {
      if (!response.headersSent) answer(error.code === "ENOENT" ? 404 : 409, { problem: error.message });
    }
  });
  await new Promise((resolve, reject) => server.once("error", reject).listen(port, host, resolve));

  const ready = studio.open(url).catch((error) => { problem = error.message; throw error; }).finally(() => { busy = undefined; tell(); });
  return {
    port: server.address().port, studio, ready,
    async close() {
      for (const page of listeners) page.destroy();
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await machines.close();
    },
  };
}

// Browsers ask for a video in pieces, and cannot jump around in it otherwise.
async function film(file, request, response) {
  const { size } = await stat(file);
  const [, from, to] = /^bytes=(\d+)-(\d*)$/.exec(request.headers.range ?? "") ?? [];
  const headers = { "content-type": "video/mp4", "accept-ranges": "bytes" };
  if (from === undefined) {
    response.writeHead(200, { ...headers, "content-length": size });
    if (request.method === "HEAD") return response.end();
    return createReadStream(file).on("error", () => response.destroy()).pipe(response);
  }
  const start = Number(from), end = Math.min(to ? Number(to) : size - 1, size - 1);
  if (start > end) return response.writeHead(416, { "content-range": `bytes */${size}` }).end();
  response.writeHead(206, { ...headers, "content-length": end - start + 1, "content-range": `bytes ${start}-${end}/${size}` });
  if (request.method === "HEAD") return response.end();
  createReadStream(file, { start, end }).on("error", () => response.destroy()).pipe(response);
}
