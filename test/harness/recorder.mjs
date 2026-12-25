import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { setTimeout as wait } from 'node:timers/promises';
import { temporaryDirectory } from './extension.mjs';
import { closeChrome, harnessOf, launchChrome, startHarness } from './index.mjs';

const FPS = 10;
const WIDTH = 1040; // fits the 600px site tab beside a 360px popup
const GAP = 20;
const BACKGROUND = '0xD5D9E0';

// Only the harness's own popup and its own local sites may be recorded.
export function isRecordable(url, { popupUrl, sites }) {
  if (!URL.canParse(url)) return false;
  const { protocol, hostname, port } = new URL(url);
  if (url.split(/[?#]/)[0] === popupUrl) return true;
  return protocol === 'http:' && port === String(sites.port) && /^(.+\.)?localhost$/.test(hostname);
}

// Width and height from the PNG header.
const largest = (frames) => ({
  width: Math.max(...frames.map(({ png }) => png.readUInt32BE(16))),
  height: Math.max(...frames.map(({ png }) => png.readUInt32BE(20))),
});

function totalWidth(sizes) {
  const width = sizes.reduce((sum, size) => sum + size.width + GAP, GAP);
  if (width > WIDTH) throw new Error(`The clip is ${width}px wide, the limit is ${WIDTH}px`);
  return width;
}

const ffmpeg = (...args) => execFileSync('ffmpeg', ['-y', '-loglevel', 'error', ...args]);

// Page.startScreencast instead of page.screencast(), which crops a popup that grows while recording.
async function capture(page) {
  const session = await page.createCDPSession();
  const frames = [];
  const first = Promise.withResolvers();
  session.on('Page.screencastFrame', ({ data, sessionId }) => {
    frames.push({ at: Date.now(), png: Buffer.from(data, 'base64') });
    first.resolve();
    session.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await session.send('Page.startScreencast', { format: 'png' });
  await Promise.race([first.promise, wait(10_000, undefined, { ref: false }).then(() => {
    throw new Error(`No frame from ${page.url()}. Only the front tab of a browser can be recorded`);
  })]);
  return {
    frames,
    // The page may have closed itself during the clip.
    stop: () => session.send('Page.stopScreencast').catch(() => {}),
  };
}

export async function startRecorder() {
  const work = temporaryDirectory();
  const captions = await launchChrome();
  const captionPage = await captions.newPage();
  await captionPage.setViewport({ width: WIDTH, height: 400 });
  const harnesses = [];
  const clips = [];
  let refused;

  const refuse = (url) => {
    refused ??= new Error(`Refused to record ${url}`);
    return refused;
  };

  async function drawCaption(text, file) {
    await captionPage.setContent(`<style>
      body { margin: 0; }
      div { font: 600 20px/1.4 system-ui, sans-serif; padding: 14px 20px; background: #1f2937; color: #fff; white-space: pre-line; }
    </style><div></div>`);
    const box = await captionPage.$('div');
    await box.evaluate((node, value) => { node.textContent = value; }, text);
    const { height } = await box.boundingBox();
    await box.screenshot({ path: file });
    return Math.ceil(height);
  }

  return {
    // Recordings are public, so they do not show this machine's time zone unless a scenario picks one.
    async startHarness(options) {
      const harness = await startHarness({ timezone: 'America/New_York', ...options });
      harnesses.push(harness);
      return harness;
    },

    // Records one page, or several side by side, while `action` runs. `hold` is the time in seconds kept after it.
    async clip(target, { caption, hold = 3 }, action = () => {}) {
      if (refused) throw refused;
      const pages = [target].flat();
      const check = (page) => {
        const harness = harnessOf(page);
        if (!harness || !isRecordable(page.url(), harness)) throw refuse(page.url());
      };
      pages.forEach(check);

      const directory = path.join(work, `clip${clips.length}`);
      mkdirSync(directory);
      const captionFile = path.join(directory, 'caption.png');
      const watchers = pages.map((page) => (frame) => {
        if (frame === page.mainFrame() && !isRecordable(frame.url(), harnessOf(page))) refuse(frame.url());
      });
      pages.forEach((page, i) => page.on('framenavigated', watchers[i]));
      const captures = [];
      let captionHeight;
      let start;
      let end;
      try {
        captionHeight = await drawCaption(caption, captionFile);
        for (const page of pages) captures.push(await capture(page));
        totalWidth(captures.map(({ frames }) => largest(frames)));
        start = Date.now();
        await action();
        await wait(hold * 1000);
        end = Date.now();
      } finally {
        await Promise.all(captures.map(({ stop }) => stop()));
        pages.forEach((page, i) => page.off('framenavigated', watchers[i]));
      }
      pages.filter((page) => !page.isClosed()).forEach(check);
      if (refused) throw refused;

      const count = Math.max(1, Math.ceil(((end - start) / 1000) * FPS));
      const streams = captures.map(({ frames }, i) => {
        const folder = path.join(directory, String(i));
        mkdirSync(folder);
        let current = 0;
        for (let n = 0; n < count; n++) {
          while (frames[current + 1]?.at <= start + (n * 1000) / FPS) current++;
          writeFileSync(path.join(folder, `${String(n).padStart(5, '0')}.png`), frames[current].png);
        }
        const { width, height } = largest(frames);
        const file = path.join(directory, `${i}.mkv`);
        ffmpeg('-framerate', String(FPS), '-i', path.join(folder, '%05d.png'),
          '-vf', `pad=${width}:${height}:0:0:color=${BACKGROUND}:eval=frame,format=bgr0`, '-c:v', 'ffv1', file);
        return { file, width, height };
      });
      clips.push({ streams, width: totalWidth(streams), captionFile, captionHeight, seconds: count / FPS });
    },

    // Writes <base>.webm and <base>.gif.
    save(base) {
      if (refused) throw refused;
      if (!clips.length) throw new Error('Nothing was recorded');
      const tallest = Math.max(...clips.map((c) => c.captionHeight + Math.max(...c.streams.map((s) => s.height))));
      const height = 2 * Math.ceil((tallest + 2 * GAP) / 2);
      const inputs = [];
      const filters = [];
      const input = (file) => {
        inputs.push(file);
        return inputs.length - 1;
      };
      clips.forEach((clip, n) => {
        filters.push(`color=c=${BACKGROUND}:s=${WIDTH}x${height}:r=${FPS}:d=${clip.seconds},format=bgr0[c${n}s0]`);
        let x = Math.floor((WIDTH - clip.width) / 2) + GAP;
        clip.streams.forEach((stream, i) => {
          filters.push(`[c${n}s${i}][${input(stream.file)}:v]overlay=${x}:${clip.captionHeight + GAP}:format=rgb[c${n}s${i + 1}]`);
          x += stream.width + GAP;
        });
        filters.push(`[c${n}s${clip.streams.length}][${input(clip.captionFile)}:v]overlay=0:0:format=rgb[clip${n}]`);
      });
      filters.push(`${clips.map((_, n) => `[clip${n}]`).join('')}concat=n=${clips.length}:v=1[out]`);

      const whole = path.join(work, 'whole.mkv');
      ffmpeg(...inputs.flatMap((file) => ['-i', file]), '-filter_complex', filters.join(';'), '-map', '[out]', '-c:v', 'ffv1', whole);
      mkdirSync(path.dirname(base), { recursive: true });
      ffmpeg('-i', whole, '-c:v', 'libvpx-vp9', '-crf', '24', '-b:v', '0', '-pix_fmt', 'yuv420p', `${base}.webm`);
      ffmpeg('-i', whole, '-vf', 'split[a][b];[a]palettegen[p];[b][p]paletteuse=dither=none:diff_mode=rectangle', `${base}.gif`);
      return { webm: `${base}.webm`, gif: `${base}.gif` };
    },

    async close() {
      await Promise.allSettled([closeChrome(captions), ...harnesses.map((harness) => harness.close())]);
      rmSync(work, { recursive: true, force: true });
    },
  };
}
