// Joins the scenes into one video without encoding them again, and counts what came out.
import { execFile } from "node:child_process";
import { unlink, writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";
import { FPS } from "../stage/recorder.mjs";

const run = promisify(execFile);

// When each decoded frame is shown, in ticks of 1/15360 s.
async function times(file) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-show_entries", "frame=pts", "-of", "csv=p=0", file], { maxBuffer: 2 ** 26 });
  return stdout.trim().split(/\s+/).map((line) => Number.parseInt(line, 10));
}

export async function join(cut, file) {
  const list = `${file}.txt`;
  await writeFile(list, cut.scenes.map(({ take }) => `file '${resolve(take.file).replaceAll("\\", "/").replaceAll("'", "'\\''")}'\n`).join(""));
  try {
    await run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", file]);
  } finally {
    await unlink(list).catch(() => {});
  }

  // Decoding all of it has to go without one complaint, and find every frame that was filmed.
  const { stderr } = await run("ffmpeg", ["-v", "warning", "-xerror", "-i", file, "-f", "null", "-"]);
  if (stderr.trim()) throw new Error(`the joined video does not play cleanly: ${stderr.trim()}`);
  const expected = cut.scenes.reduce((sum, { take }) => sum + take.frames, 0);
  const shown = await times(file);
  if (shown.length !== expected) throw new Error(`the scenes have ${expected} frames and the joined video has ${shown.length}`);
  const gap = shown.findIndex((at, i) => i > 0 && at - shown[i - 1] !== 15360 / FPS);
  if (gap !== -1) throw new Error(`the joined video skips at frame ${gap}`);
  return { file, frames: shown.length };
}

// How alike two pictures are around a join, in dB: the last frame of one scene and the first of the next. Infinity is the same.
export async function likeness(before, after) {
  const { stderr } = await run("ffmpeg", ["-v", "info", "-sseof", "-0.2", "-i", before, "-i", after,
    "-filter_complex", "[0:v]reverse,trim=end_frame=1,setpts=0[a];[1:v]trim=end_frame=1,setpts=0[b];[a][b]psnr", "-frames:v", "1", "-f", "null", "-"]);
  const average = /average:(\S+)/.exec(stderr)?.[1];
  if (!average) throw new Error("the two frames could not be compared");
  return average === "inf" ? Infinity : Number(average);
}
