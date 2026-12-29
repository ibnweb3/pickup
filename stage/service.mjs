#!/usr/bin/env node
// Pickup's guest service: virtax's init starts it inside every machine and tells it before a capture and after a copy.
import { mkdir } from "node:fs/promises";
import { serveGuestService } from "virtax";
import { Browser } from "./browser.mjs";
import { Stage } from "./stage.mjs";

const TAKES = "/takes";
let stage;

const answers = (work) => async (request) => {
  let answer;
  try {
    if (!stage) throw new Error("the stage is not ready yet");
    answer = { ok: (await work(request.length ? JSON.parse(new TextDecoder().decode(request)) : {})) ?? null };
  } catch (error) {
    answer = { problem: error.message };
  }
  return new TextEncoder().encode(JSON.stringify(answer));
};

await serveGuestService(
  {
    async init({ config }) {
      if (stage) return;
      await mkdir(TAKES, { recursive: true });
      // Not awaited: init waits for this answer, and the browser may still be starting.
      Browser.connect(config?.browser ?? 9222, { scale: config?.scale }).then((browser) => { stage = new Stage(browser, TAKES); }, (error) => { console.error(error); process.exit(1); });
    },
    async hook({ moment }) {
      if (moment === "before-capture") await stage?.beforeCapture();
      if (moment === "after-start-from-point") stage?.afterCopy();
    },
  },
  { methods: Object.fromEntries(["open", "look", "touch", "steps", "play", "take"].map((does) => [
    `/pickup.Stage/${does[0].toUpperCase()}${does.slice(1)}`, answers((request) => stage[does](request)),
  ])) },
);
