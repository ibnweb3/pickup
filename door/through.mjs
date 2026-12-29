// The machines of a Pickup that is itself being filmed: each call goes through the door to the Pickup that films it.
import { request } from "node:http";

export class ThroughTheDoor {
  #url;
  constructor(url) { this.#url = url; }

  // A connection of its own for each call, since one that was open when the machine was saved leads nowhere in a copy.
  #ask(does, machine, rest, ms) {
    return new Promise((resolve, reject) => {
      const call = request(this.#url, { method: "POST", agent: false, timeout: ms }, async (response) => {
        let text = "";
        try { for await (const part of response) text += part; } catch (error) { return reject(error); }
        const { ok, problem } = JSON.parse(text);
        if (problem) reject(new Error(problem)); else resolve(ok);
      });
      call.on("timeout", () => call.destroy(new Error("the door does not answer")));
      call.on("error", reject);
      call.end(JSON.stringify({ does, machine, ...rest }));
    });
  }

  boot() { return this.#ask("boot"); }
  capture(machine) { return this.#ask("capture", machine); }
  copy(point) { return this.#ask("copy", undefined, { point }); }
  rest(machine) { return this.#ask("rest", machine); }
  wake(machine) { return this.#ask("wake", machine); }
  remove(machine) { return this.#ask("remove", machine); }
  open(machine, url) { return this.#ask("open", machine, { url }); }
  touch(machine, event) { return this.#ask("touch", machine, { event }); }
  steps(machine) { return this.#ask("steps", machine); }
  play(machine, scene) { return this.#ask("play", machine, { scene }); }
  look(machine, after) { return this.#ask("look", machine, { after }, 4000); }
  async take(machine) { const { bytes, ...take } = await this.#ask("take", machine); return { ...take, bytes: Buffer.from(bytes, "base64") }; }
  async close() {} // the Pickup outside clears up
}
