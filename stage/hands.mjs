// A person's clicks and typing on the live picture, passed to the page and written down as steps that can be played again.
import { KEYS } from "./browser.mjs";

// Names an element so that the same one is found in the next take: by what its author called it, or else by its place.
const NAME = `(element) => {
  const only = (selector) => document.querySelectorAll(selector).length === 1 && selector;
  const named = (e) => (e.id && only("#" + CSS.escape(e.id)))
    || (e.dataset?.testid && only('[data-testid="' + CSS.escape(e.dataset.testid) + '"]'))
    || (e.getAttribute("name") && only(e.localName + '[name="' + CSS.escape(e.getAttribute("name")) + '"]'));
  let path = "";
  for (let e = element; e; e = e.parentElement) {
    const name = named(e);
    if (name) return name + path;
    if (e === document.documentElement) return "html" + path;
    path = " > " + e.localName + ":nth-child(" + ([...e.parentElement.children].indexOf(e) + 1) + ")" + path;
  }
}`;

export class Hands {
  #browser;
  #steps = [];
  #last = Promise.resolve();

  constructor(browser) { this.#browser = browser; }

  // One at a time, in the order they were made.
  touch(event) { return (this.#last = this.#last.catch(() => {}).then(() => this.#touch(event))); }

  async steps() {
    await this.#last.catch(() => {});
    return this.#steps.splice(0);
  }

  async #touch({ click, text, key, scroll }) {
    if (click) {
      const [x, y] = click;
      const found = await this.#browser.run(`((hit) => {
        if (!hit) return null;
        const target = hit.closest("a, button, input, textarea, select, label, summary, [role], [onclick]") ?? hit;
        const { x, y, width, height } = target.getBoundingClientRect();
        const wide = width * height > (innerWidth * innerHeight) / 5; // a map or a drawing: it matters where on it
        return { at: (${NAME})(target), ...(wide && { where: [(${Number(x)} - x) / width, (${Number(y)} - y) / height] }) };
      })(document.elementFromPoint(${Number(x)}, ${Number(y)}))`);
      if (!found) return;
      await this.#browser.moveTo(x, y, 0);
      await this.#browser.press();
      this.#steps.push({ do: "click", ...found });
    } else if (scroll) {
      await this.#browser.send("Input.dispatchMouseEvent", { type: "mouseWheel", ...this.#browser.pointer, deltaX: 0, deltaY: Number(scroll) });
      return; // a played step scrolls to its target by itself
    } else if (typeof text === "string") {
      await this.#browser.send("Input.insertText", { text });
      await this.#typed();
    } else if (Object.hasOwn(KEYS, key)) {
      await this.#browser.key(key);
      if (key === "Backspace") await this.#typed();
      else if (key !== "Tab") this.#steps.push({ do: "press", key });
    } else {
      throw new Error("nobody can do that by hand");
    }
    await this.#browser.settle();
  }

  // Typing is one step, however many keys it took: this field, holding what it holds now.
  async #typed() {
    const field = await this.#browser.run(`((e) => e && (e.matches("input, textarea") || e.isContentEditable) ? { at: (${NAME})(e), text: e.value ?? e.innerText } : null)(document.activeElement)`);
    if (!field) return;
    if (this.#steps.at(-1)?.at === field.at) this.#steps.pop();
    this.#steps.push({ do: "type", ...field });
  }
}
