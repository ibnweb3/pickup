// The table of many runs: node test/runs.mjs FOLDER COUNT > docs/runs.md     FOLDER holds films-repeat-1/run.json and so on
import { readFile } from "node:fs/promises";

const [folder, count] = process.argv.slice(2);
const runs = await Promise.all(Array.from({ length: Number(count) }, async (_, i) => {
  const file = `${folder}/films-repeat-${i + 1}/run.json`;
  return readFile(file, "utf8").then(JSON.parse, () => ({ ms: {}, passed: false, why: "it ended before the test began" }));
}));
const passed = runs.filter((run) => run.passed);
const columns = { "Go back": (run) => run.ms["go back"] / 1000, "Film scene 2 again": (run) => run.ms["film scene 2 again"] / 1000, "Scene 3 replays": (run) => run.ms["scene 3 replays"] / 1000, "Slowest film to close": (run) => run.closed / 1000, "First machine, MiB": (run) => run.first, "A copy, MiB": (run) => run.copy };
const shown = (value, name) => (Number.isFinite(value) ? (name.endsWith("MiB") ? String(Math.round(value)) : `${value.toFixed(1)} s`) : "");
const row = (cells) => `| ${cells.join(" | ")} |`;
const middle = (pick) => { const all = passed.map(pick).sort((a, b) => a - b); return (all[Math.floor((all.length - 1) / 2)] + all[Math.ceil((all.length - 1) / 2)]) / 2; };
const summary = (name, of) => row([name, "", ...Object.entries(columns).map(([title, pick]) => shown(of(pick), title))]);

console.log([
  `${passed.length} of ${runs.length} runs passed.`, "",
  row(["Run", "Result", ...Object.keys(columns)]), row(Array(2 + Object.keys(columns).length).fill("-")),
  ...runs.map((run, i) => row([i + 1, run.passed ? "passed" : `failed at "${run.step ?? "setting up"}": ${run.why.replace(/[|\n]/g, " ")}`, ...Object.entries(columns).map(([title, pick]) => shown(pick(run), title))])),
  summary("Lowest", (pick) => Math.min(...passed.map(pick))), summary("Middle", middle), summary("Highest", (pick) => Math.max(...passed.map(pick))),
].join("\n"));
