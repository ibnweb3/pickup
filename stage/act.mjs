// Plays a scene's steps. Given what an earlier take saw, it stops at the first step where the page is not the same any more.
import { setTimeout as sleep } from "node:timers/promises";
import { until } from "./browser.mjs";

const PATIENCE = 8000; // how long something may take to come, on a busy computer

export class Differs extends Error {}

// The dialog that is open, if there is one, in its own words but not its buttons'.
const DIALOG = `((dialog) => dialog ? " because of: " + [...dialog.querySelectorAll("button")].reduce((text, { innerText }) => text.replace(innerText, ""), dialog.innerText).trim().replace(/\\s+/g, " ") : "")(document.querySelector("dialog[open], [role=dialog], [role=alertdialog]"))`;

// Nobody wants to watch a wait: the camera stops once one gets long, and goes on when it is over.
async function waiting(camera, work) {
  let paused = false;
  const timer = camera && setTimeout(() => { camera.pause(); paused = true; }, 1500);
  try { return await work; } finally { clearTimeout(timer); if (paused) camera.resume(); }
}

// What a viewer could tell about a step's target: is it there, can it be clicked, what is it called. An app may give its
// elements new ids each time. One that is not found by its selector is looked for by the kind and name it had `before`.
const look = ({ at, where = [0.5, 0.5] }, before, scroll) => `(async () => {
  await new Promise((drawn) => requestAnimationFrame(() => requestAnimationFrame(drawn))); // two looks are never at the same picture
  const called = (e) => e.localName + ": " + (e.labels?.[0]?.innerText ?? e.innerText).trim();
  let target = document.querySelector(${JSON.stringify(at)});
  if (!target && ${Boolean(before)}) {
    const same = [...document.querySelectorAll(${JSON.stringify(before?.split(":")[0] ?? "")})].filter((e) => e.checkVisibility() && called(e) === ${JSON.stringify(before ?? "")});
    if (same.length === 1) target = same[0];
  }
  if (!target?.checkVisibility()) return { problem: "is not on the page" };
  const box = target.getBoundingClientRect();
  const x = box.x + box.width * ${Number(where[0])}, y = box.y + box.height * ${Number(where[1])};
  const top = document.elementFromPoint(x, y);
  if (target.disabled) return { problem: "cannot be used now" };
  if (top !== target && !target.contains(top)) { // out of sight, or under something such as a header that stays put
    if (${scroll} && !${DIALOG}) target.scrollIntoView({ block: "center", behavior: "smooth" });
    return { problem: "is covered" + ${DIALOG} };
  }
  return { x, y, label: called(target), focused: target === document.activeElement };
})()`;

// The lines on the page, without those that hold a number: a balance may well change in a retake, a message may not.
const LINES = `document.body.innerText.split("\\n").map((line) => line.trim()).filter((line) => line && !/\\d/.test(line))`;

// A name may count something, as in "Basket (3)", and a retake may change the count.
export const sameName = (before, now) => before.replace(/\d[\d.,]*/g, "0") === now.replace(/\d[\d.,]*/g, "0");

async function find(browser, step, before) {
  let seen, scrolled = false;
  await until(async () => {
    const last = seen;
    seen = await browser.run(look(step, before, !scrolled));
    scrolled ||= seen.problem?.startsWith("is covered");
    return !seen.problem && last?.x === seen.x && last.y === seen.y; // a target that still moves would be missed
  }, PATIENCE, "").catch((error) => { if (!seen) throw error; });
  if (seen.problem) throw new Differs(`${step.at} ${seen.problem}`);
  return seen;
}

// How a scene ended: the lines it brought onto the page, and whether it left a dialog open. A person clicks without saying
// what should come of it, so a later take is held to what came of the first.
async function ending(browser, began, before) {
  const now = async () => ({ lines: (await browser.run(LINES)).filter((line) => !began.includes(line)), dialog: await browser.run(DIALOG) });
  let ended = await now();
  if (!before) return ended;
  const missing = () => before.lines.find((line) => !ended.lines.includes(line));
  await until(async () => { ended = await now(); return !missing() && Boolean(ended.dialog) === Boolean(before.dialog); }, PATIENCE, "").catch(() => {
    throw new Differs(missing() ? `"${missing()}" did not appear${ended.dialog}` : ended.dialog ? `the page ended with a message:${ended.dialog.slice(" because of:".length)}` : "the message at the end did not come up");
  });
  return ended;
}

// pace 1 is a person's speed, 0 is as fast as the page allows. Answers what each step saw, and last how the scene ended.
export async function act(browser, steps, { pace = 1, expect, camera } = {}) {
  const seen = [];
  const began = await browser.run(LINES);
  for (const [i, step] of steps.entries()) {
    try {
      seen.push(await play(browser, step, pace, expect?.[i], camera));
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

async function play(browser, step, pace, before, camera) {
  if (step.do === "see") {
    const there = `document.body.innerText.includes(${JSON.stringify(step.text)})`;
    await waiting(camera, until(() => browser.run(there), (step.within ?? PATIENCE / 1000) * 1000, "")).catch(async () => { throw new Differs(`"${step.text}" did not appear${await browser.run(DIALOG)}`); });
    return null;
  }
  if (step.do === "ready") { // no viewer sees this, so it can be anything a selector can say
    const ready = `Boolean(document.querySelector(${JSON.stringify(step.at)}))`;
    await waiting(camera, until(() => browser.run(ready), (step.within ?? PATIENCE / 1000) * 1000, "")).catch(() => { throw new Differs(`${step.at} did not come`); });
    return null;
  }
  if (step.do === "rest") { await sleep(step.seconds * 1000 * pace); return null; }
  if (step.do === "press") {
    await browser.key(step.key);
    await waiting(camera, browser.settle());
    await sleep(250 * pace);
    return null;
  }
  let target = await waiting(camera, find(browser, step, before));
  if (before && !sameName(before, target.label)) throw new Differs(`${step.at} was "${before}" and is now "${target.label}"`);
  if (step.do !== "type" || !target.focused) {
    await browser.moveTo(target.x, target.y, 550 * pace);
    for (let tries = 0; tries < 5; tries++) { // the page may have moved it while the pointer was on its way
      const now = await find(browser, step, before);
      if (now.x === target.x && now.y === target.y) break;
      camera?.told.push({ moved: step.at, from: [target.x, target.y], to: [now.x, now.y] });
      target = now;
      await browser.moveTo(target.x, target.y, 150 * pace);
    }
    await browser.press();
  }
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
  await waiting(camera, browser.settle());
  await sleep(250 * pace);
  return target.label;
}
