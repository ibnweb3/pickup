// The machines Pickup films in, on virtax. Everything it makes carries one label, so that all of it can be found and removed.
import { setTimeout as sleep } from "node:timers/promises";
import { connect, GiB } from "virtax";

export class VirtaxMachines {
  #client; #network; #labels; #image; #credentials; #service; #scale;

  static async open({ project, image, credentials, service = "pickup-stage", scale = 1 }) {
    const machines = new VirtaxMachines();
    machines.#client = await connect();
    machines.#labels = { pickup: project };
    machines.#image = image;
    // Kept by the cluster, not only shown to it: it fetches from a private address only where it keeps a credential.
    if (credentials) machines.#credentials = await machines.#client.registryCredential.create({ registry: image.split("/")[0], ...credentials, name: `pickup-${project}`, labels: machines.#labels });
    machines.#service = service;
    machines.#scale = scale; // 1.5 films in 1920 by 1080, with the page laid out as before
    machines.#network = await machines.#client.network.create({ name: `pickup-${project}`, labels: machines.#labels });
    return machines;
  }

  // No egress: a filmed app cannot reach anything that a retake could not take back.
  #net() { return this.#client.machine.device.net({ name: "eth0", network: this.#network, egress: false }); }

  async boot(name, image = this.#image) {
    const from = await this.#client.image.oci(image, { labels: this.#labels, ...(this.#credentials && { credentials: this.#credentials }) });
    const machine = await this.#client.machine.create({
      name, from, cpus: 2, memory: GiB(2), labels: this.#labels, devices: [this.#net()], services: [{ service: this.#service, config: { browser: 9222, scale: this.#scale } }],
    });
    await this.#client.machine.until(machine, "running");
    for (let tries = 0; ; tries++) {
      try {
        await this.play(machine, { steps: [], pace: 0 });
        return machine;
      } catch (error) {
        if (tries === 120) throw error;
        await sleep(500);
      }
    }
  }

  // Memory, processes and disk, at one instant. The stage's before-capture hook has ended the open film by then.
  capture(machine, name) { return this.#client.machine.capture(machine, { name, labels: this.#labels }, { wait: true }); }

  // A new machine that carries on from that instant.
  async copy(point, name) {
    const machine = await this.#client.machine.create({ name, labels: this.#labels, from: await this.#client.image.point(point), devices: [this.#net()] });
    await this.#client.machine.until(machine, "running");
    return machine;
  }

  // A machine nobody is filming in sleeps: its memory goes to the pool, and the worker has room for the next one.
  rest(machine) { return this.#client.machine.hibernate(machine, { wait: true }); }

  async wake(machine) {
    if ((await this.#client.machine.get(machine)).phase !== "hibernated") return;
    await this.#client.machine.wake(machine);
    await this.#client.machine.until(machine, "running");
  }

  async remove(machine) {
    if ((await this.#client.machine.get(machine)).phase !== "hibernated") await this.#client.machine.stop(machine, { force: true, wait: true });
    await this.#client.machine.remove(machine, { disks: "all" });
  }

  async #ask(machine, method, request) {
    await this.wake(machine);
    return this.#call(machine, method, request);
  }

  async #call(machine, method, request) {
    const bytes = await this.#client.machine.service(machine, this.#service).unary(`/pickup.Stage/${method}`, new TextEncoder().encode(JSON.stringify(request)));
    const { ok, problem } = JSON.parse(new TextDecoder().decode(bytes));
    if (problem) throw new Error(problem);
    return ok;
  }

  play(machine, request) { return this.#ask(machine, "Play", request); }
  open(machine, url) { return this.#ask(machine, "Open", { url }); }
  touch(machine, event) { return this.#ask(machine, "Touch", event); }
  steps(machine) { return this.#ask(machine, "Steps", {}); }
  look(machine, after) { return this.#call(machine, "Look", { after }); } // looking alone wakes nobody

  async take(machine) {
    const take = await this.#call(machine, "Take", {});
    return { ...take, bytes: await this.#client.machine.fs.read(machine, take.file) };
  }

  async run(machine, command) {
    await this.wake(machine);
    const { code, output, errors } = await this.#client.machine.exec(machine, command);
    if (code !== 0) throw new Error(new TextDecoder().decode(errors));
    return new TextDecoder().decode(output);
  }

  async close() {
    const mine = { labels: this.#labels };
    const { machine, point, disk, network } = this.#client;
    await Promise.all((await machine.list(mine)).map((each) => this.remove(each)));
    await Promise.all((await point.list(mine)).map((each) => point.remove(each)));
    await Promise.all((await disk.list(mine)).map((each) => disk.remove(each)));
    await network.remove(this.#network);
    if (this.#credentials) await this.#client.registryCredential.remove(this.#credentials);
  }
}
