// Films an app that drives machines of its own, such as Pickup. When the app is taken back to a point its machines have to go
// back too, so each capture of the app's machine also captures theirs, and each copy of it gets copies of them.
//
// A world is what one filmed machine knows of: names for its machines and points, which mean nothing outside it.
const world = () => ({ made: 0, points: new Map(), machines: new Map() });

export class Within {
  #machines; #image;
  #worlds = new Map(); // by the id of the filmed machine
  #kept = new WeakMap(); // by a point of it
  #starting = new Set();

  constructor(machines, image) { this.#machines = machines; this.#image = image; } // the image its machines start from

  // An app may ask for something before its own machine is known to have started, so questions wait for these.
  async #start(machine, itsWorld) {
    const started = machine.then(({ id }) => { this.#worlds.set(id, itsWorld); });
    this.#starting.add(started);
    try { await started; } finally { this.#starting.delete(started); }
    return machine;
  }

  boot(name) { return this.#start(this.#machines.boot(name), world()); }

  async capture(machine, name) {
    const { made, points, machines } = this.#worlds.get(machine.id);
    const theirs = await Promise.all([...machines].map(async ([each, held]) => [each, { from: held.machine ? await this.#machines.capture(await held.machine, name) : held.from }]));
    const point = await this.#machines.capture(machine, name);
    this.#kept.set(point, { made, points: new Map(points), machines: new Map(theirs) });
    return point;
  }

  copy(point, name) {
    const { made, points, machines } = this.#kept.get(point);
    return this.#start(this.#machines.copy(point, name), { made, points: new Map(points), machines: new Map([...machines].map(([each, { from }]) => [each, { from }])) });
  }

  async remove(machine) {
    const { machines } = this.#worlds.get(machine.id) ?? world();
    this.#worlds.delete(machine.id);
    await Promise.all([...machines.values()].map(async (held) => held.machine && this.#machines.remove(await held.machine)));
    await this.#machines.remove(machine);
  }

  // The machines the app in this one has now.
  theirs(machine) {
    return Promise.all([...this.#worlds.get(machine.id).machines.values()].map((held) => this.#awake(held)));
  }

  #awake(held) { return (held.machine ??= this.#machines.copy(held.from, "within")); } // copied when first needed after going back

  open(...args) { return this.#machines.open(...args); }
  play(...args) { return this.#machines.play(...args); }
  look(...args) { return this.#machines.look(...args); }
  touch(...args) { return this.#machines.touch(...args); }
  steps(...args) { return this.#machines.steps(...args); }
  take(...args) { return this.#machines.take(...args); }
  rest(...args) { return this.#machines.rest(...args); }
  wake(...args) { return this.#machines.wake(...args); }
  run(...args) { return this.#machines.run(...args); }
  close() { return this.#machines.close(); }

  // What the app in the machine called `id` asks for.
  async answer(id, { does, machine: named, point, event, scene, url, after }) {
    if (!this.#worlds.has(id)) await Promise.allSettled(this.#starting);
    const mine = this.#worlds.get(id);
    if (!mine) throw new Error("this machine has no machines");
    const add = (kind, value) => { const name = `${kind}-${++mine.made}`; mine[`${kind}s`].set(name, value); return { id: name }; };

    if (does === "boot") return add("machine", { machine: Promise.resolve(await this.#machines.boot("within", this.#image)) });
    if (does === "copy") {
      const from = mine.points.get(point.id);
      if (!from) throw new Error("there is no such point");
      return add("machine", { machine: Promise.resolve(await this.#machines.copy(from, "within")) });
    }
    const held = mine.machines.get(named?.id);
    if (!held) throw new Error("there is no such machine");
    const machine = await this.#awake(held);
    switch (does) {
      case "capture": return add("point", await this.#machines.capture(machine, "within"));
      case "remove": mine.machines.delete(named.id); return this.#machines.remove(machine);
      case "rest": return void (await this.#machines.rest(machine));
      case "wake": return void (await this.#machines.wake(machine));
      case "open": return this.#machines.open(machine, url);
      case "touch": return this.#machines.touch(machine, event);
      case "steps": return this.#machines.steps(machine);
      case "play": return this.#machines.play(machine, scene);
      case "look": return this.#machines.look(machine, after);
      case "take": { const { bytes, ...take } = await this.#machines.take(machine); return { ...take, bytes: Buffer.from(bytes).toString("base64") }; }
      default: throw new Error("nobody can ask for that");
    }
  }

  async reply(id, ask) {
    try { return JSON.stringify({ ok: (await this.answer(id, JSON.parse(ask))) ?? null }); } catch (error) { return JSON.stringify({ problem: error.message }); }
  }

  // Waits at the door for questions, until the signal says to stop.
  async wait(door, key, signal) {
    const headers = { authorization: `Bearer ${key}` };
    while (!signal.aborted) {
      try {
        const response = await fetch(door, { headers, signal });
        if (response.status === 204) continue;
        if (!response.ok) throw new Error(`the door answered ${response.status}`);
        const { number, machine, ask } = await response.json();
        this.reply(machine, ask).then((answer) => fetch(door, { method: "POST", headers, body: JSON.stringify({ number, answer }) })).catch(console.error);
      } catch (error) {
        if (signal.aborted) return;
        console.error(`at the door: ${error.message}`);
        await new Promise((later) => setTimeout(later, 500));
      }
    }
  }
}
