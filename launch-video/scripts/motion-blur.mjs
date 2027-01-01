// Renders a film with the motion blur of a real camera (180° shutter): still frames are drawn once, moving frames
// at 4 to 16 moments inside half a frame, which scripts/motion-blur.py then averages.
// Usage: node scripts/motion-blur.mjs <composition> <sharp render.mp4> <empty work folder> [first-last]
import { bundle } from "@remotion/bundler";
import { renderFrames, selectComposition } from "@remotion/renderer";
import { spawnSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const [id, sharp, out, range] = process.argv.slice(2);
const W = 135, H = 240;
const { stdout } = spawnSync("ffmpeg", ["-nostdin", "-v", "error", "-i", sharp, "-vf", `scale=${W}:${H}`, "-pix_fmt", "gray", "-f", "rawvideo", "-"], { maxBuffer: 1e9 });
const total = stdout.length / (W * H);
const pixels = (f) => stdout.subarray(f * W * H, (f + 1) * W * H);
/** How strongly the most changed 2 % of the picture moves until the next frame. */
const motion = (f) => {
  if (f + 1 >= total) return 0;
  const a = pixels(f), c = pixels(f + 1);
  return a.map((v, i) => Math.abs(v - c[i])).sort()[Math.floor(W * H * 0.98)];
};
const [first, last] = range ? range.split("-").map(Number) : [0, total - 1];
const moments = [], groups = [];
for (let f = first; f <= last; f++) {
  const moved = motion(f);
  const samples = moved > 70 ? 16 : moved > 35 ? 8 : moved > 10 ? 4 : 1;
  groups.push(samples);
  for (let i = 0; i < samples; i++) moments.push(f + (i / samples) * 0.5);
}
mkdirSync(join(out, "frames"), { recursive: true });
writeFileSync(join(out, "groups.json"), JSON.stringify(groups));
console.log(`${groups.length} frames from ${moments.length} drawings`);

const inputProps = { moments };
const browserExecutable = process.env.BROWSER;
const serveUrl = await bundle({ entryPoint: join(dirname(fileURLToPath(import.meta.url)), "../src/index.ts") });
const composition = await selectComposition({ serveUrl, id, inputProps, browserExecutable });
let shown = 0;
await renderFrames({
  composition, serveUrl, inputProps, browserExecutable, outputDir: join(out, "frames"), imageFormat: "jpeg", jpegQuality: 96, muted: true, concurrency: 4,
  imageSequencePattern: "[frame].[ext]", onStart: () => undefined,
  onFrameUpdate: (n) => { if (n - shown >= 100) { shown = n; console.log(`${n}/${moments.length}`); } },
});
console.log("frames done");
