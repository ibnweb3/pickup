// Films the tab into one finished MP4 per scene, at a steady rate: the page only sends a picture when something changes,
// so each tick writes the newest one.
import { spawn } from "node:child_process";
import { once } from "node:events";
import { readFileSync } from "node:fs";

// For finding out why an ending is slow: where the processors' time went, in ms since they started, and the encoder's own.
function spent(pid) {
  try {
    const [user, , system, idle, wait, , , steal] = readFileSync("/proc/stat", "utf8").split("\n")[0].split(/ +/).slice(1).map((n) => n * 10);
    const own = readFileSync(`/proc/${pid}/stat`, "utf8").split(") ")[1].split(" ");
    return { user, system, idle, wait, steal, own: own[11] * 10, ownSystem: own[12] * 10, state: own[0], faults: Number(own[7]) };
  } catch { return undefined; }
}

export const FPS = 30;

// A JPEG's colours are stored another way than players expect a video's to be, and look washed out unless converted.
const COLOURS = ["-vf", "scale=in_range=pc:in_color_matrix=bt601:out_range=tv:out_color_matrix=bt709,format=yuv420p",
  "-color_range", "tv", "-colorspace", "bt709", "-color_primaries", "bt709", "-color_trc", "bt709"];

export class Recorder {
  #browser; #encoder; #ended; #timer; #start; #problem = ""; #paused;
  frames = 0;
  repeated = 0; // ticks that came late and were filled with the picture there was

  static async start(browser, file) {
    const recorder = new Recorder();
    recorder.#browser = browser;
    recorder.file = file;
    await browser.picture();
    // Each picture is encoded as it comes. Left to look ahead, the encoder does most of its work, and takes most of its
    // memory, when the film ends, which is when virtax waits for it.
    recorder.#encoder = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-threads", "1", "-c:v", "mjpeg", "-framerate", `${FPS}`, "-i", "-",
      "-c:v", "libx264", "-preset", "veryfast", "-tune", "zerolatency", "-crf", "20", ...COLOURS, "-video_track_timescale", "15360", "-movie_timescale", "15360", file], { stdio: ["pipe", "ignore", "pipe"] });
    recorder.#encoder.stderr.on("data", (text) => { recorder.#problem += text; });
    recorder.#encoder.stdin.on("error", () => {}); // its exit code says what went wrong
    recorder.#ended = once(recorder.#encoder, "close");
    recorder.#start = performance.now();
    recorder.told = [{ at: 0, ...spent(recorder.#encoder.pid) }];
    recorder.#tick();
    recorder.#roll();
    return recorder;
  }

  #roll() { this.#timer = setInterval(() => this.#tick(), 1000 / FPS); }

  // Leaves a wait out of the film.
  pause() { clearInterval(this.#timer); this.#paused = performance.now(); }
  resume() { this.#start += performance.now() - this.#paused; this.#paused = undefined; this.#roll(); }

  #tick() {
    const due = Math.floor(((performance.now() - this.#start) * FPS) / 1000) + 1;
    this.repeated += Math.max(0, due - this.frames - 1);
    for (; this.frames < due; this.frames++) this.#encoder.stdin.write(this.#browser.newest.jpeg);
  }

  // Ends the file on exactly what is on screen now, so the next scene begins on the same picture.
  async finish(mark = () => {}) {
    clearInterval(this.#timer);
    const tell = () => this.told.push({ at: Math.round(performance.now() - this.#start), left: this.#encoder.stdin.writableLength, ...spent(this.#encoder.pid) });
    tell();
    const telling = setInterval(tell, 1000);
    const last = await this.#browser.picture();
    mark("picture");
    this.#encoder.stdin.end(last);
    this.frames++;
    const [code] = await this.#ended;
    clearInterval(telling);
    if (code !== 0) throw new Error(`ffmpeg could not finish ${this.file}: ${this.#problem.trim()}`);
  }
}
