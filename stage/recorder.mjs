// Films the tab into one finished MP4 per scene, at a steady rate: the page only sends a picture when something changes,
// so each tick writes the newest one.
import { spawn } from "node:child_process";
import { once } from "node:events";

export const FPS = 30;

export class Recorder {
  #browser; #encoder; #ended; #timer; #start; #newest; #problem = "";
  frames = 0;
  repeated = 0; // ticks that came late and were filled with the picture there was

  static async start(browser, file) {
    const recorder = new Recorder();
    recorder.#browser = browser;
    recorder.file = file;
    recorder.#newest = await browser.picture();
    recorder.#encoder = spawn("ffmpeg", ["-v", "error", "-y", "-f", "image2pipe", "-c:v", "mjpeg", "-framerate", `${FPS}`, "-i", "-",
      "-c:v", "libx264", "-preset", "veryfast", "-crf", "20", "-pix_fmt", "yuv420p", "-video_track_timescale", "15360", file], { stdio: ["pipe", "ignore", "pipe"] });
    recorder.#encoder.stderr.on("data", (text) => { recorder.#problem += text; });
    recorder.#encoder.stdin.on("error", () => {}); // its exit code says what went wrong
    recorder.#ended = once(recorder.#encoder, "close");
    browser.on("Page.screencastFrame", ({ data, sessionId }) => {
      recorder.#newest = Buffer.from(data, "base64");
      browser.send("Page.screencastFrameAck", { sessionId }).catch(() => {});
    });
    await browser.send("Page.startScreencast", { format: "jpeg", quality: 92, maxWidth: browser.size.width, maxHeight: browser.size.height });
    recorder.#start = performance.now();
    recorder.#tick();
    recorder.#timer = setInterval(() => recorder.#tick(), 1000 / FPS);
    return recorder;
  }

  #tick() {
    const due = Math.floor(((performance.now() - this.#start) * FPS) / 1000) + 1;
    this.repeated += Math.max(0, due - this.frames - 1);
    for (; this.frames < due; this.frames++) this.#encoder.stdin.write(this.#newest);
  }

  // Ends the file on exactly what is on screen now, so the next scene begins on the same picture.
  async finish() {
    clearInterval(this.#timer);
    await this.#browser.send("Page.stopScreencast");
    this.#encoder.stdin.end(await this.#browser.picture());
    this.frames++;
    const [code] = await this.#ended;
    if (code !== 0) throw new Error(`ffmpeg could not finish ${this.file}: ${this.#problem.trim()}`);
  }
}
