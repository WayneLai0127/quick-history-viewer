// Contrast by the WCAG formula.
const luminance = (rgb) => rgb
  .map((value) => value / 255)
  .map((value) => (value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4))
  .reduce((sum, value, i) => sum + value * [0.2126, 0.7152, 0.0722][i], 0);

export function contrast(first, second) {
  const [low, high] = [luminance(first), luminance(second)].sort((a, b) => a - b);
  return (high + 0.05) / (low + 0.05);
}

// Every visible element with text of its own, without text for screen readers only, with its computed colour, the background behind it and their contrast.
// Throws on what it cannot judge: partly transparent colours, opacity and background images.
export async function textContrasts(page) {
  const found = await page.evaluate(() => {
    const parse = (color) => {
      const [, numbers] = /^rgba?\(([\d., ]+)\)$/.exec(color) ?? [];
      if (!numbers) throw new Error(`Cannot judge the colour ${color}`);
      const [r, g, b, alpha = 1] = numbers.split(',').map(Number);
      if (alpha !== 0 && alpha !== 1) throw new Error(`Cannot judge the colour ${color}`);
      return { rgb: [r, g, b], alpha };
    };
    const backgroundOf = (element) => {
      let background;
      for (let node = element; node; node = node.parentElement) {
        const style = getComputedStyle(node);
        if (style.opacity !== '1' || style.backgroundImage !== 'none') throw new Error(`Cannot judge the background of <${node.localName}>`);
        const { rgb, alpha } = parse(style.backgroundColor);
        if (alpha && !background) background = rgb;
      }
      if (!background) throw new Error('No background is set');
      return background;
    };
    return [...document.body.querySelectorAll('*')]
      .filter((element) => element.checkVisibility() && getComputedStyle(element).clipPath === 'none' && [...element.childNodes].some((node) => node.nodeType === Node.TEXT_NODE && node.data.trim()))
      .map((element) => {
        const { rgb, alpha } = parse(getComputedStyle(element).color);
        if (!alpha) throw new Error('Transparent text');
        return { text: element.textContent.trim(), color: rgb, background: backgroundOf(element) };
      });
  });
  return found.map((entry) => ({ ...entry, ratio: contrast(entry.color, entry.background) }));
}
