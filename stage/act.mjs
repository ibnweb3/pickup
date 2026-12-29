// Plays a scene's steps. Given what an earlier take saw, it stops at the first step where the page is not the same any more.
import { setTimeout as sleep } from "node:timers/promises";
import { until } from "./browser.mjs";

export class Differs extends Error {}

// The dialog that is open, if there is one, in its own words but not its buttons'.
const DIALOG = `((dialog) => dialog ? " because of: " + [...dialog.querySelectorAll("button")].reduce((text, { innerText }) => text.replace(innerText, ""), dialog.innerText).trim().replace(/\\s+/g, " ") : "")(document.querySelector("dialog[open], [role=dialog], [role=alertdialog]"))`;

// What a viewer could tell about a step's target: is it there, can it be clicked, what is it called. An app may give its
// elements new ids each time. One that is not found by its selector is looked for by the kind and name it had `before`.
const look = (at, before, scroll) => `(() => {
  const called = (e) => e.localName + ": " + (e.labels?.[0]?.innerText ?? e.innerText).trim();
  let target = document.querySelector(${JSON.stringify(at)});
  if (!target && ${Boolean(before)}) {
    const same = [...document.querySelectorAll(${JSON.stringify(before?.split(":")[0] ?? "")})].filter((e) => e.checkVisibility() && called(e) === ${JSON.stringify(before ?? "")});
    if (same.length === 1) target = same[0];
  }
  if (!target?.checkVisibility()) return { problem: "is not on the page" };
  const box = target.getBoundingClientRect();
  const x = box.x + box.width / 2, y = box.y + box.height / 2;
  const top = document.elementFromPoint(x, y);
  if (target.disabled) return { problem: "cannot be used now" };
  if (top !== target && !target.contains(top)) { // out of sight, or under something such as a header that stays put
    if (${scroll} && !${DIALOG}) target.scrollIntoView({ block: "center", behavior: "smooth" });
    return { problem: "is covered" + ${DIALOG} };
  }
  return { x, y, label: called(target) };
})()`;

// The lines on the page, without those that hold a number: a balance may well change in a retake, a message may not.
const LINES = `document.body.innerText.split("\\n").map((line) => line.trim()).filter((line) => line && !/\\d/.test(line))`;

async function find(browser, at, before) {
  let seen, scrolled = false;
  await until(async () => {
    const last = seen;
    seen = await browser.run(look(at, before, !scrolled));
    scrolled ||= seen.problem?.startsWith("is covered");
    return !seen.problem && last?.x === seen.x && last.y === seen.y; // a target that still moves would be missed
  }, 3000, "").catch((error) => { if (!seen) throw error; });
  if (seen.problem) throw new Differs(`${at} ${seen.problem}`);
  return seen;
}

// How a scene ended: the lines it brought onto the page, and whether it left a dialog open. A person clicks without saying
// what should come of it, so a later take is held to what came of the first.
async function ending(browser, began, before) {
  const now = async () => ({ lines: (await browser.run(LINES)).filter((line) => !began.includes(line)), dialog: await browser.run(DIALOG) });
  let ended = await now();
  if (!before) return ended;
  const missing = () => before.lines.find((line) => !ended.lines.includes(line));
  await until(async () => { ended = await now(); return !missing() && Boolean(ended.dialog) === Boolean(before.dialog); }, 3000, "").catch(() => {
    throw new Differs(missing() ? `"${missing()}" did not appear${ended.dialog}` : ended.dialog ? `the page ended with a message:${ended.dialog.slice(" because of:".length)}` : "the message at the end did not come up");
  });
  return ended;
}

// pace 1 is a person's speed, 0 is as fast as the page allows. Answers what each step saw, and last how the scene ended.
export async function act(browser, steps, { pace = 1, expect } = {}) {
  const seen = [];
  const began = await browser.run(LINES);
  for (const [i, step] of steps.entries()) {
    try {
      seen.push(await play(browser, step, pace, expect?.[i]));
    } catch (error) {
      if (!(error instanceof Differs)) throw error;
      return { seen, stopped: { step: i + 1, why: error.message } };
    }
  }
  try {
    seen.push(await ending(browser, began, expect?.[steps.length]));
  } catch (error) {
    if (!(error instanceof Differs)) throw error;
    return { seen, stopped: { step: steps.length, why: error.message } };
  }
  await sleep(900 * pace);
  return { seen };
}

async function play(browser, step, pace, before) {
  if (step.do === "see") {
    const there = `document.body.innerText.includes(${JSON.stringify(step.text)})`;
    await until(() => browser.run(there), 3000, "").catch(async () => { throw new Differs(`"${step.text}" did not appear${await browser.run(DIALOG)}`); });
    return null;
  }
  if (step.do === "press") {
    await browser.key(step.key);
    await browser.settle();
    await sleep(250 * pace);
    return null;
  }
  const target = await find(browser, step.at, before);
  if (before && before !== target.label) throw new Differs(`${step.at} was "${before}" and is now "${target.label}"`);
  await browser.moveTo(target.x, target.y, 550 * pace);
  await browser.press();
  if (step.do === "type") {
    await browser.run(`((field) => field.select ? field.select() : getSelection().selectAllChildren(field))(document.activeElement)`); // the click gave it the focus
    const began = performance.now();
    for (const [i, letter] of [...step.text].entries()) {
      await browser.send("Input.insertText", { text: letter });
      await sleep(Math.max(0, began + (i + 1) * 70 * pace - performance.now()));
    }
  } else if (step.do !== "click") {
    throw new Error(`no step is called "${step.do}"`);
  }
  await browser.settle();
  await sleep(250 * pace);
  return target.label;
}
