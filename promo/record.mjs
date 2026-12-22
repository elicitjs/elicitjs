#!/usr/bin/env node
/**
 * Records one promo video: the folder's page, played and filmed.
 *
 *   node promo/record.mjs linkedin-grid              # linkedin-grid/out/linkedin-grid.mp4, 30 fps, 2x supersampled
 *   node promo/record.mjs linkedin-grid --quick      # 15 fps, 1x: a fast draft
 *   node promo/record.mjs linkedin-grid --still=40   # one PNG of frame 40, nothing else
 *   node promo/record.mjs linkedin-grid --gif        # also writes a GIF
 *
 * The frame size comes from the page's <meta name="promo:size" content="WxH">.
 * The page runs on Vite (it imports the library's source as `elicitjs`). The
 * browser's clock is fake: each frame moves the mouse, advances time by one
 * frame and takes a screenshot, so the motion is smooth and every run matches.
 * Three browsers share the filming (--jobs=N to change it).
 * ffmpeg (on PATH) joins the frames.
 */
import { createServer } from 'vite';
import { chromium } from 'playwright';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, rmSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const video = process.argv[2];
if (!video || video.startsWith('--')) {
  console.error('usage: node promo/record.mjs <folder> [--quick] [--still=N] [--debug] [--gif] [--fps=N] [--scale=N] [--jobs=N]');
  process.exit(1);
}
const args = Object.fromEntries(
  process.argv.slice(3).map((a) => {
    const [k, v] = a.replace(/^--/, '').split('=');
    return [k, v ?? true];
  }),
);
const quick = !!args.quick;
const fps = Number(args.fps ?? (quick ? 15 : 30));
const scale = Number(args.scale ?? (quick ? 1 : 2));
const jobs = Number(args.jobs ?? 3); // browsers filming at once
const name = args.name ?? video;
const out = join(here, video, 'out');
const frames = join(out, 'frames');
const html = readFileSync(join(here, video, 'index.html'), 'utf8');
const [W, H] = (html.match(/name="promo:size" content="(\d+)x(\d+)"/) ?? []).slice(1).map(Number);
if (!W || !H) throw new Error(`${video}/index.html needs <meta name="promo:size" content="WxH">`);

const server = await createServer({
  root: here,
  configFile: false,
  logLevel: 'warn',
  server: { port: 0 },
});
await server.listen();
const url = server.resolvedUrls.local[0];

const browsers = []; // one for each page, so they run on separate cores
try {
  console.log(`${fps} fps, ${W * scale}×${H * scale} → ${W}×${H}`);

  if (args.still != null) {
    const page = await open();
    const n = await run(page, fps, Number(args.still));
    mkdirSync(out, { recursive: true });
    const file = join(out, `still-${n}.png`);
    await page.screenshot({ path: file, scale: 'css' });
    console.log(file);
  } else {
    rmSync(frames, { recursive: true, force: true });
    mkdirSync(frames, { recursive: true });
    const t = Date.now();
    // Every page plays the whole video, and films its share of it in runs of 30 frames.
    const counts = await Promise.all(Array.from({ length: jobs }, async (_, job) => {
      const page = await open();
      return run(page, fps, Infinity, async (i) => {
        if (Math.floor(i / 30) % jobs !== job) return;
        await page.screenshot({ path: join(frames, `${String(i).padStart(5, '0')}.png`) });
        if (i % 30 === 0) process.stdout.write(`\r  frame ${i}`);
      });
    }));
    const n = counts[0];
    if (counts.some((c) => c !== n)) throw new Error(`the pages played different lengths: ${counts.join(', ')} frames`);
    console.log(`\r  ${n} frames, ${(n / fps).toFixed(1)} s, captured in ${((Date.now() - t) / 1000).toFixed(0)} s`);

    const mp4 = join(out, `${name}.mp4`);
    const scaleTo = `scale=${W}:${H}:flags=lanczos`;
    ffmpeg(['-framerate', String(fps), '-i', join(frames, '%05d.png'),
      '-vf', `${scaleTo},format=yuv420p`, '-c:v', 'libx264', '-preset', 'slow', '-crf', '16',
      '-movflags', '+faststart', mp4]);
    console.log(mp4);
    if (args.gif) {
      const gif = join(out, `${name}.gif`);
      ffmpeg(['-i', mp4, '-vf', `fps=15,scale=540:-1:flags=lanczos,split[a][b];[a]palettegen=stats_mode=diff[p];[b][p]paletteuse=dither=sierra2_4a`, gif]);
      console.log(gif);
    }
    if (!args.keep) rmSync(frames, { recursive: true, force: true });
  }
} finally {
  await Promise.all(browsers.map((b) => b.close()));
  await server.close();
}

/** Opens the video's page with its clock stopped. */
async function open() {
  const browser = await chromium.launch();
  browsers.push(browser);
  const page = await browser.newPage({ viewport: { width: W, height: H }, deviceScaleFactor: scale });
  page.on('pageerror', (e) => console.error('page error:', e.message));
  page.on('console', (m) => m.type() === 'error' && console.error('console:', m.text()));
  await page.clock.install({ time: new Date('2026-01-01T00:00:00Z') });
  await page.goto(`${url}${video}/${args.debug ? '?debug' : ''}`);
  await page.waitForFunction(() => window.promo?.ready, null, { timeout: 30_000 });
  // From here on, time moves only when a frame asks it to.
  await page.clock.pauseAt(new Date('2026-01-01T00:01:00Z'));
  return page;
}

/** Plays the page's plan: per frame, the pointer moves (and presses or lets go), keys
 *  are typed, then time steps. Stops after frame `last`; returns the frame count. */
async function run(page, fps, last, shoot = async () => {}) {
  await page.evaluate((f) => window.promo.play(f), fps);
  let down = false;
  let i = 0;
  for (; i <= last; i++) {
    const f = await page.evaluate(() => window.promo.frame());
    if (!f) break;
    await page.mouse.move(f.x, f.y);
    if (f.down !== down) {
      down = f.down;
      await (down ? page.mouse.down() : page.mouse.up());
    }
    for (const k of f.keys) await (k.length === 1 ? page.keyboard.type(k) : page.keyboard.press(k));
    await page.clock.runFor(1000 / fps);
    await shoot(i);
  }
  return i;
}

function ffmpeg(a) {
  execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...a], { stdio: 'inherit' });
}
