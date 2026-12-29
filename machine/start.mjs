// Starts the app the way its image says to, in its own system, and the browser that films it. If either ends, the machine does.
import { execFileSync, spawn } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const app = JSON.parse(readFileSync("/pickup/app.json", "utf8"));
for (const each of ["proc", "sys", "dev"]) execFileSync("mount", ["--rbind", "--mkdir", `/${each}`, `/app/${each}`]);
writeFileSync("/app/etc/hosts", "127.0.0.1 localhost\n");

// The user an image names is one of its own, by name or by number.
const listed = (file, name) => readFileSync(`/app/etc/${file}`, "utf8").split("\n").map((line) => line.split(":")).find((entry) => entry[0] === name || entry[2] === name);
const [user, group] = (app.User || "0").split(":");
const known = listed("passwd", user);
const gid = group ? (listed("group", group)?.[2] ?? group) : (known?.[3] ?? "0");

const command = [...(app.Entrypoint ?? []), ...(app.Cmd ?? [])];
if (!command.length) throw new Error("the app's image has no command to start it with");
const env = { HOME: known?.[5] ?? "/", ...Object.fromEntries((app.Env ?? []).map((pair) => [pair.slice(0, pair.indexOf("=")), pair.slice(pair.indexOf("=") + 1)])) };

const run = (file, args, options) => spawn(file, args, { stdio: "inherit", ...options }).once("exit", (code, signal) => {
  console.error(`${args.at(-1)} ended: ${signal ?? code}`);
  process.exit(1);
});
run("/usr/bin/unshare", ["--root=/app", `--wd=${app.WorkingDir || "/"}`, `--setgid=${gid}`, `--setuid=${known?.[2] ?? user}`, "--", ...command], { env });
run("chromium", ["--headless=new", "--no-sandbox", "--disable-gpu", "--disable-dev-shm-usage", "--hide-scrollbars", "--no-first-run",
  "--remote-debugging-port=9222", "--user-data-dir=/pickup/browser", "about:blank"]);
