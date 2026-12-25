// The popup before any fix, with its three known bugs.
export default async function baselineBugs({ startHarness, clip, extensionAt }) {
  const harness = await startHarness({ extensionPath: extensionAt('bf223e7') });
  const { page, sites } = harness;

  await harness.visit('docs', `/help?from=${sites.host('shop')}`, { title: 'Docs help page' });
  await clip(page, { caption: 'Setup 1 of 3: visit a page on docs.localhost. Its query mentions shop.localhost.' });

  await harness.visit('shop', '/markup', { title: '<b>Bold</b> & <i>italic</i> guide' });
  await clip(page, { caption: 'Setup 2 of 3: visit a shop.localhost page whose title contains HTML characters.' });

  await harness.visit('shop', '/cart', { title: 'Shopping cart' });
  await clip(page, { caption: 'Setup 3 of 3: visit the shop.localhost cart. Note the local time on the page.' });

  const popup = await harness.openPopup();
  await harness.waitForRows(popup, (rows) => rows.length === 3);
  const outline = (selector, text) => popup.evaluate((css, part) => {
    for (const row of document.querySelectorAll('#historyTable tr')) row.style.outline = '';
    const row = [...document.querySelectorAll('#historyTable tr')].find((r) => r.innerText.includes(part));
    row.style.outline = css;
    row.style.outlineOffset = '-3px';
  }, selector, text);
  const red = '3px solid #dc2626';

  await clip([page, popup], { caption: 'The real toolbar popup, unmodified, opened on shop.localhost.' });
  await clip([page, popup], { caption: 'Bug 1: the popup does not show the time the page was opened (red outline added by the recorder).' }, () => outline(red, 'Shopping cart'));
  await clip([page, popup], { caption: 'Bug 2: HTML in the title is rendered. The tags are gone and the text is bold and italic.' }, () => outline(red, 'guide'));
  await clip([page, popup], { caption: 'Bug 3: the docs.localhost page is listed under shop.localhost because its query mentions it.' }, () => outline(red, 'Docs help page'));
}
