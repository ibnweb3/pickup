// The stage: everything Pickup does inside the machine. virtax's hooks call beforeCapture and afterCopy.
import { createHash } from "node:crypto";
import { open, unlink } from "node:fs/promises";
import { join } from "node:path";
import { act } from "./act.mjs";
import { Recorder } from "./recorder.mjs";

export class Stage {
  #browser; #dir; #recorder; #take;
  copies = 0; // how many times this memory was copied into a new machine

  constructor(browser, dir) { this.#browser = browser; this.#dir = dir; }

  // Plays a scene, on film when it is given a take to file it under. The film stays open: the capture that follows ends it.
  async play({ steps, take, pace, expect }) {
    if (this.#recorder) throw new Error("the last take is still open");
    const opens = steps[0]?.do === "open"; // the page a film begins on is opened before the camera runs
    if (opens) await this.#browser.open(steps[0].url);
    if (take !== undefined) {
      this.#recorder = await Recorder.start(this.#browser, join(this.#dir, `${take}.mp4`));
      this.#take = undefined;
    }
    let played;
    try {
      played = await act(this.#browser, opens ? steps.slice(1) : steps, { pace, expect: opens ? expect?.slice(1) : expect });
      if (opens) played = { ...played, seen: [null, ...played.seen], ...(played.stopped && { stopped: { ...played.stopped, step: played.stopped.step + 1 } }) };
    } finally {
      if (!played || played.stopped) await this.#discard(); // half a scene is no take, and the next one needs the camera
    }
    return { ...played, copies: this.copies };
  }

  // Before memory is saved: the open film is ended and on the disk, so that no copy wakes up in the middle of one.
  beforeCapture() { return this.#end("capture"); }

  afterCopy() { this.copies++; this.#take = undefined; }

  // The finished film of the last scene. A capture has ended it already, unless none was taken.
  async take() {
    await this.#end("asked");
    if (!this.#take) throw new Error("nothing was filmed");
    return this.#take;
  }

  async #discard() {
    const recorder = this.#recorder;
    this.#recorder = undefined;
    await recorder?.finish();
    if (recorder) await unlink(recorder.file);
  }

  async #end(by) {
    const recorder = this.#recorder;
    if (!recorder) return;
    this.#recorder = undefined;
    const began = performance.now();
    await recorder.finish();
    const file = await open(recorder.file, "r+");
    try {
      await file.sync();
      const sha256 = createHash("sha256").update(await file.readFile()).digest("hex");
      this.#take = { file: recorder.file, frames: recorder.frames, repeated: recorder.repeated, sha256, endedBy: by, endedInMs: Math.round(performance.now() - began) };
    } finally {
      await file.close();
    }
  }
}
