import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';
import path from 'node:path';
import test from 'node:test';
import { temporaryDirectory } from './harness/extension.mjs';
import { fixtureExtension } from './harness/fixture-extension.mjs';
import { isRecordable, startRecorder } from './harness/recorder.mjs';

const noFfmpeg = spawnSync('ffmpeg', ['-version']).error && 'ffmpeg is not installed';

async function useRecorder(t) {
  const recorder = await startRecorder();
  t.after(() => recorder.close());
  return recorder;
}

test('only the harness popup and its local sites are recordable', () => {
  const harness = { popupUrl: 'chrome-extension://abc/popup.html', sites: { port: 5000 } };
  for (const url of ['chrome-extension://abc/popup.html', 'chrome-extension://abc/popup.html#x', 'http://shop.localhost:5000/a?b', 'http://localhost:5000/']) {
    assert.ok(isRecordable(url, harness), url);
  }
  for (const url of [
    'about:blank', '', 'chrome://extensions', 'chrome://history', 'file:///etc/hosts', 'https://example.com/',
    'chrome-extension://other/popup.html', 'chrome-extension://abc/other.html', 'http://shop.localhost:5001/', 'http://shop.localhost/',
    'http://localhost.example.com:5000/', 'http://notlocalhost:5000/', 'http://localhost:5000@example.com/', 'https://shop.localhost:5000/',
  ]) {
    assert.ok(!isRecordable(url, harness), url);
  }
});

test('the recorder refuses other targets and then saves nothing', async (t) => {
  const recorder = await useRecorder(t);
  const harness = await recorder.startHarness();
  const other = await recorder.startHarness();
  const base = path.join(temporaryDirectory(), 'refused');

  await assert.rejects(recorder.clip(harness.page, { caption: 'blank' }), /Refused to record about:blank/);
  await harness.visit('shop', '/');
  await assert.rejects(recorder.clip(harness.page, { caption: 'after a refusal' }), /Refused/);
  assert.throws(() => recorder.save(base), /Refused/);
  assert.ok(!existsSync(`${base}.gif`));

  const second = await useRecorder(t);
  await harness.page.goto(other.sites.page('shop', '/'));
  await assert.rejects(second.clip(harness.page, { caption: 'another port' }), /Refused to record http:\/\/shop\.localhost/);
});

test('the recorder refuses a page that leaves the local sites during a clip', async (t) => {
  const recorder = await useRecorder(t);
  const harness = await recorder.startHarness();
  await harness.visit('shop', '/');
  await assert.rejects(recorder.clip(harness.page, { caption: 'leaves and returns', hold: 0 }, async () => {
    await harness.page.goto('about:blank');
    await harness.visit('shop', '/');
  }), /Refused to record about:blank/);
  assert.throws(() => recorder.save(path.join(temporaryDirectory(), 'left')), /Refused/);
});

test('a clip that is too wide is refused before its action runs', async (t) => {
  const recorder = await useRecorder(t);
  const harness = await recorder.startHarness({ extensionPath: fixtureExtension({ body: '<div style="width:700px">wide</div>' }) });
  await harness.visit('shop', '/');
  const popup = await harness.openPopup();
  let ran = false;
  await assert.rejects(recorder.clip([harness.page, popup], { caption: 'Wide' }, () => { ran = true; }), /px wide, the limit is 1040px/);
  assert.ok(!ran);
});

test('a popup that grows during a clip is recorded in full', { skip: noFfmpeg }, async (t) => {
  const recorder = await useRecorder(t);
  const harness = await recorder.startHarness({
    extensionPath: fixtureExtension({ body: '<div id="box" style="width:360px;height:100px;background:#f00"></div>' }),
  });
  await harness.visit('shop', '/');
  const popup = await harness.openPopup();
  await recorder.clip([harness.page, popup], { caption: 'Grows', hold: 1 }, async () => {
    await new Promise((resolve) => setTimeout(resolve, 500));
    await popup.evaluate(() => { document.getElementById('box').style.height = '400px'; });
  });
  const { webm, gif } = recorder.save(path.join(temporaryDirectory(), 'grows'));

  for (const file of [webm, gif]) {
    // One pixel per frame, inside the popup only after it has grown.
    const pixels = execFileSync('ffmpeg', ['-loglevel', 'error', '-i', file, '-vf', 'format=rgb24,crop=1:1:840:400', '-f', 'rawvideo', '-']);
    const isRed = (at) => pixels[at] > 200 && pixels[at + 1] < 60 && pixels[at + 2] < 60;
    assert.ok(!isRed(0), `${file} starts small`);
    assert.ok(isRed(pixels.length - 3), `${file} ends grown`);
  }
});

test('a popup that closes itself during a clip is still recorded', { skip: noFfmpeg }, async (t) => {
  const recorder = await useRecorder(t);
  const harness = await recorder.startHarness();
  await harness.visit('shop', '/');
  const popup = await harness.openPopup();
  await recorder.clip([harness.page, popup], { caption: 'Closes', hold: 0.5 }, () => harness.closePopup());
  assert.ok(existsSync(recorder.save(path.join(temporaryDirectory(), 'closes')).gif));
});
