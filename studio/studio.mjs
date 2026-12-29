// Films a demo one scene after another, keeping a point of the whole machine before each, and films any scene again from
// its point. A cut is { scenes: [{ name, steps, seen, take }], points }: points[i] is the machine just before scene i, and
// the last one is the machine as the demo ended. Cuts are never changed, only replaced, so the one before can be taken back.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join as path } from "node:path";
import { likeness } from "./join.mjs";

// Two scenes match when the second begins on the picture and the words the first ended on. The words are compared too
// because one changed digit hardly changes the picture.
const matches = async (one, two) => one.take.words.last === two.take.words.first && (await likeness(one.take.file, two.take.file)) > 35; // dB

// Copies need room on the worker, so only a few are awake at a time.
async function fewAtATime(all, work, few = 3) {
  const results = [];
  const left = all.entries();
  await Promise.all(Array.from({ length: few }, async () => { for (const [i, each] of left) results[i] = await work(each, i); }));
  return results;
}

export class Studio {
  #machines; #dir; #made = 0;
  #touched = false; // whether someone has tried things in the machine since its last point
  #tried = false; // whether an interactive action (not just scrolling) was sent since the last point
  cut; previous; machine;
  later = []; // the scenes after a retake that still have to play themselves
  stopped; // where one of them could not: { scene, name, step, why }

  constructor(machines, dir) { this.#machines = machines; this.#dir = dir; }

  get tried() { return this.#tried; }

  // `first` are steps to take before anything is filmed, such as waiting for the app to be ready.
  async open(url, first = []) {
    this.machine = await this.#machines.boot("stage");
    await this.#machines.open(this.machine, url);
    const { stopped } = await this.#machines.play(this.machine, { steps: first, pace: 0 });
    if (stopped) throw new Error(`the app was not ready: ${stopped.why}`);
    this.cut = { scenes: [], points: [await this.#machines.capture(this.machine, "before-1")] };
  }

  touch(event) {
    this.#touched = true;
    if (event?.click || typeof event?.text === "string" || (event?.key && event.key !== "Tab")) this.#tried = true;
    return this.#machines.touch(this.machine, event);
  }

  // Films what was just tried by hand, from the point before anybody tried it.
  async filmTried(name) {
    const steps = await this.#machines.steps(this.machine);
    if (!steps.length) throw new Error("Click through the scene first.");
    const stopped = await this.film({ name, steps });
    if (stopped) throw new Error(`The scene did not play the way you did it. Step ${stopped.step}: ${stopped.why}`);
    if (this.stopped) this.later.shift(); // this one took its place
    this.stopped = undefined;
  }

  // Films one scene at the end of the cut. With `seen` from an earlier take, it stops where the page is not the same.
  async film({ name, steps, seen: expect }) {
    await this.#clean();
    const number = this.cut.scenes.length + 1;
    const { seen, stopped } = await this.#machines.play(this.machine, { steps, take: this.#name(number), expect });
    if (stopped) { this.#touched = true; return stopped; }
    const point = await this.#machines.capture(this.machine, `before-${number + 1}`); // the hook in the machine ends the film
    const scene = { name, steps, seen, take: await this.#keep(this.machine) };
    this.#tried = false;
    this.cut = { scenes: [...this.cut.scenes, scene], points: [...this.cut.points, point] };
    if (this.cut.scenes.length > this.previous?.scenes.length) this.previous = undefined; // going back would lose this scene
  }

  // Goes back to just before scene `number`. The scenes after it wait in `later`.
  async back(number) {
    const { scenes, points } = this.cut;
    if (!scenes[number - 1]) throw new Error(`There is no scene ${number}.`);
    await this.#carryOnFrom(points[number - 1]);
    this.previous = this.cut;
    this.cut = { scenes: scenes.slice(0, number - 1), points: points.slice(0, number) };
    this.later = scenes.slice(number);
    this.stopped = undefined;
  }

  // Plays the waiting scenes again, on film, until one meets a page that is not what it was.
  async catchUp() {
    while (this.later.length && !this.stopped) {
      const [scene] = this.later;
      const stopped = await this.film(scene);
      if (stopped) this.stopped = { scene: this.cut.scenes.length + 1, name: scene.name, ...stopped };
      else this.later.shift();
    }
  }

  async undo() {
    if (!this.previous) throw new Error("There is no cut before this one.");
    await this.#carryOnFrom(this.previous.points.at(-1));
    [this.cut, this.previous, this.later, this.stopped] = [this.previous, undefined, [], undefined];
  }

  // Films scene `number` in several ways at the same time, each in its own copy of the same instant, and the scenes after
  // it in each. Every ending comes back with all its scenes, the shared opening first.
  async endings(number, ways) {
    const { scenes, points } = this.cut;
    if (!scenes[number - 1]) throw new Error(`There is no scene ${number}.`);
    await this.#machines.rest(this.machine);
    const filmed = await fewAtATime(ways, async ({ name, steps }, i) => {
      const copy = await this.#machines.copy(points[number - 1], `ending-${i + 1}`);
      try {
        const own = scenes.slice(0, number - 1);
        for (const { seen: expect, ...scene } of [{ name: scenes[number - 1].name, steps }, ...scenes.slice(number)]) {
          const { seen, stopped } = await this.#machines.play(copy, { steps: scene.steps, take: this.#name(own.length + 1), expect });
          if (stopped) return { name, stopped: { scene: own.length + 1, ...stopped } };
          own.push({ ...scene, seen, take: await this.#keep(copy) });
        }
        return { name, scenes: own };
      } finally {
        await this.#machines.remove(copy);
      }
    });
    await this.#machines.wake(this.machine);
    return filmed;
  }

  // Runs through a scripted demo once, unfilmed and as fast as the page allows, then films every scene at the same time in
  // copies. A page that shows something random can come out different in each, so a join that does not match sends all of
  // them back to be filmed one after another. Answers whether they were kept.
  async together(scenes) {
    await this.#clean();
    const start = this.cut;
    const points = [...start.points];
    const seen = [];
    for (const { steps } of scenes) {
      const played = await this.#machines.play(this.machine, { steps, pace: 0 });
      if (played.stopped) throw new Error(`step ${played.stopped.step}: ${played.stopped.why}`);
      seen.push(played.seen);
      points.push(await this.#machines.capture(this.machine, `before-${points.length + 1}`));
    }
    const first = start.points.length - 1;
    await this.#machines.rest(this.machine);
    const filmed = await fewAtATime(scenes, async ({ name, steps }, i) => {
      const copy = await this.#machines.copy(points[first + i], `scene-${first + i + 1}`);
      try {
        const { stopped } = await this.#machines.play(copy, { steps, take: this.#name(first + i + 1), expect: seen[i] });
        return !stopped && { name, steps, seen: seen[i], take: await this.#keep(copy) };
      } finally {
        await this.#machines.remove(copy);
      }
    });
    const all = [...start.scenes, ...filmed];
    const joins = filmed.every(Boolean) && (await Promise.all(all.slice(1).map((scene, i) => matches(all[i], scene))));
    await this.#machines.wake(this.machine);
    if (joins && joins.every(Boolean)) { this.cut = { scenes: all, points }; return true; }

    await this.#carryOnFrom(start.points.at(-1));
    for (const scene of scenes) {
      const stopped = await this.film(scene);
      if (stopped) throw new Error(`step ${stopped.step}: ${stopped.why}`);
    }
    return false;
  }

  // Nothing tried by hand may be in a film: the machine is swapped for a copy of its last point.
  async #clean() { if (this.#touched) await this.#carryOnFrom(this.cut.points.at(-1)); }

  async #carryOnFrom(point) {
    const old = this.machine;
    this.machine = await this.#machines.copy(point, "stage");
    this.#touched = false;
    this.#tried = false;
    await this.#machines.remove(old);
  }

  #name(scene) { return `scene-${scene}-take-${++this.#made}`; }

  async #keep(machine) {
    const { bytes, ...take } = await this.#machines.take(machine);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== take.sha256) throw new Error(`${take.file} changed on its way out of the machine`);
    await mkdir(this.#dir, { recursive: true });
    const file = path(this.#dir, take.file.split(/[\\/]/).at(-1));
    await writeFile(file, bytes);
    return { ...take, file };
  }
}
