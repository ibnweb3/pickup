// Joins the scenes into one video without encoding them again, and counts what came out.
import { execFile } from "node:child_process";
import { writeFile } from "node:fs/promises";
import { resolve } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);

export async function countFrames(file) {
  const { stdout } = await run("ffprobe", ["-v", "error", "-select_streams", "v:0", "-count_frames", "-show_entries", "stream=nb_read_frames", "-of", "csv=p=0", file]);
  return Number.parseInt(stdout, 10);
}

export async function join(cut, file) {
  const list = `${file}.txt`;
  await writeFile(list, cut.scenes.map(({ take }) => `file '${resolve(take.file).replaceAll("\\", "/").replaceAll("'", "'\\''")}'\n`).join(""));
  await run("ffmpeg", ["-v", "error", "-y", "-f", "concat", "-safe", "0", "-i", list, "-c", "copy", "-movflags", "+faststart", file]);

  // Decoding all of it has to go without one complaint, and find every frame that was filmed.
  const { stderr } = await run("ffmpeg", ["-v", "warning", "-xerror", "-i", file, "-f", "null", "-"]);
  if (stderr.trim()) throw new Error(`the joined video does not play cleanly: ${stderr.trim()}`);
  const expected = cut.scenes.reduce((sum, { take }) => sum + take.frames, 0);
  const frames = await countFrames(file);
  if (frames !== expected) throw new Error(`the scenes have ${expected} frames and the joined video has ${frames}`);
  return { file, frames };
}

// How alike two pictures are around a join, in dB: the last frame of one scene and the first of the next. Infinity is the same.
export async function likeness(before, after) {
  const { stderr } = await run("ffmpeg", ["-v", "info", "-sseof", "-0.2", "-i", before, "-i", after,
    "-filter_complex", "[0:v]reverse,trim=end_frame=1,setpts=0[a];[1:v]trim=end_frame=1,setpts=0[b];[a][b]psnr", "-frames:v", "1", "-f", "null", "-"]);
  const average = /average:(\S+)/.exec(stderr)?.[1];
  if (!average) throw new Error("the two frames could not be compared");
  return average === "inf" ? Infinity : Number(average);
}
