// The stage: everything Pickup does inside the machine. virtax's hooks call beforeCapture and afterCopy.
import { createHash } from "node:crypto";
import { open, unlink } from "node:fs/promises";
import { join } from "node:path";
import { act } from "./act.mjs";
import { Hands } from "./hands.mjs";
import { Recorder } from "./recorder.mjs";

export class Stage {
  #browser; #dir; #recorder; #take; #hands; #began; #ending;
  copies = 0; // how many times this memory was copied into a new machine

  constructor(browser, dir) { this.#browser = browser; this.#dir = dir; this.#hands = new Hands(browser); }

  open({ url }) { return this.#browser.open(url); }

  async look({ after }) {
    const { seq, jpeg } = await this.#browser.look(after);
    return { seq, jpeg: jpeg.toString("base64") };
  }

  // Someone tries the scene by hand. Nothing is filmed: what they did comes back as steps, to be played for the camera.
  touch(event) { return this.#hands.touch(event); }
  steps() { return this.#hands.steps(); }

  // Plays a scene, on film when it is given a take to file it under. The film stays open: the capture that follows ends it.
  async play({ steps, take, pace, expect }) {
    await this.#ending; // a copy may have been made while a film was being ended
    if (this.#recorder) throw new Error("the last take is still open");
    if (take !== undefined) {
      this.#recorder = await Recorder.start(this.#browser, join(this.#dir, `${take}.mp4`));
      this.#take = undefined;
      this.#began = await this.#browser.words();
    }
    let played;
    try {
      played = await act(this.#browser, steps, { pace, expect, camera: this.#recorder });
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

  // Whoever asks while a film is being ended waits for the same ending: virtax goes on with a capture after ten seconds.
  #end(by) {
    const recorder = this.#recorder;
    this.#recorder = undefined;
    return (this.#ending = recorder ? this.#finish(recorder, by) : this.#ending);
  }

  async #finish(recorder, by) {
    const began = performance.now();
    const ms = {};
    const mark = (what) => { ms[what] = Math.round(performance.now() - began); };
    const words = { first: this.#began, last: await this.#browser.words() };
    mark("words");
    await recorder.finish(mark);
    mark("encoded");
    const file = await open(recorder.file, "r+");
    try {
      await file.sync();
      mark("synced");
      const sha256 = createHash("sha256").update(await file.readFile()).digest("hex");
      this.#take = { file: recorder.file, frames: recorder.frames, repeated: recorder.repeated, sha256, words, ms, told: recorder.told, endedBy: by, endedInMs: Math.round(performance.now() - began) };
    } finally {
      await file.close();
    }
  }
}
