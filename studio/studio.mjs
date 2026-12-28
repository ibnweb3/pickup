// Films a demo scene by scene, keeps the whole machine from before each scene, and films any scene again from there.
import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { join } from "node:path";

export class Studio {
  #machines; #dir; #made = 0;

  constructor(machines, dir) { this.#machines = machines; this.#dir = dir; }

  // A cut is { scenes: [{ name, steps, seen, take }], points, machine }. points[i] is the machine just before scene i.
  async record(scenes) {
    const machine = await this.#machines.boot("stage");
    const cut = { scenes: [], points: [await this.#machines.capture(machine, "before-1")], machine };
    for (const scene of scenes) {
      const { stopped } = await this.#film(cut, scene, cut.scenes.length + 1 === scenes.length);
      if (stopped) throw new Error(`scene ${cut.scenes.length + 1}, step ${stopped.step}: ${stopped.why}`);
    }
    await this.#machines.rest(machine);
    return cut;
  }

  // Goes back to before scene `number`, films it as it should have been, and plays the later scenes again by itself.
  // Where the page is no longer what it was, it stops there and says why: { cut, stopped: { scene, step, why } }.
  async retake(old, number, fixed) {
    const at = number - 1;
    const machine = await this.#machines.copy(old.points[at], `retake-${number}`);
    const cut = { scenes: old.scenes.slice(0, at), points: old.points.slice(0, at + 1), machine };
    for (const [i, scene] of [fixed, ...old.scenes.slice(number)].entries()) {
      const { stopped } = await this.#film(cut, scene, at + i + 1 === old.scenes.length, i > 0 ? scene.seen : undefined);
      if (stopped) {
        await this.#machines.rest(machine);
        return { cut, stopped: { scene: at + i + 1, ...stopped } };
      }
    }
    await this.#machines.rest(machine);
    return { cut };
  }

  // Runs through the demo once, unfilmed and as fast as the page allows, then films every scene at once in copies.
  async together(scenes, atOnce = scenes.length) {
    const machine = await this.#machines.boot("stage");
    const points = [];
    const seen = [];
    for (const [i, { steps }] of scenes.entries()) {
      points.push(await this.#machines.capture(machine, `before-${i + 1}`));
      const played = await this.#machines.play(machine, { steps, pace: 0 });
      if (played.stopped) throw new Error(`scene ${i + 1}, step ${played.stopped.step}: ${played.stopped.why}`);
      seen.push(played.seen);
    }
    await this.#machines.rest(machine);
    const filmed = [];
    const waiting = [...scenes.entries()];
    const crew = Array.from({ length: Math.min(atOnce, scenes.length) }, async () => {
      for (let next; (next = waiting.shift()); ) {
        const [i, { name, steps }] = next;
        const copy = await this.#machines.copy(points[i], `scene-${i + 1}`);
        const played = await this.#machines.play(copy, { steps, take: this.#name(i + 1), expect: seen[i] });
        if (played.stopped) throw new Error(`scene ${i + 1}, step ${played.stopped.step}: ${played.stopped.why}`);
        filmed[i] = { name, steps, seen: seen[i], take: await this.#keep(copy) };
        await this.#machines.remove(copy);
      }
    });
    await Promise.all(crew);
    return { scenes: filmed, points, machine };
  }

  async #film(cut, { name, steps }, last, expect) {
    const number = cut.scenes.length + 1;
    const { seen, stopped } = await this.#machines.play(cut.machine, { steps, take: this.#name(number), expect });
    if (stopped) return { stopped };
    if (!last) cut.points.push(await this.#machines.capture(cut.machine, `before-${number + 1}`)); // this also ends the film
    cut.scenes.push({ name, steps, seen, take: await this.#keep(cut.machine) });
    return {};
  }

  #name(scene) { return `scene-${scene}-take-${++this.#made}`; }

  async #keep(machine) {
    const { bytes, ...take } = await this.#machines.take(machine);
    const sha256 = createHash("sha256").update(bytes).digest("hex");
    if (sha256 !== take.sha256) throw new Error(`${take.file} changed on its way out of the machine`);
    await mkdir(this.#dir, { recursive: true });
    const file = join(this.#dir, take.file.split(/[\\/]/).at(-1));
    await writeFile(file, bytes);
    return { ...take, file };
  }
}
