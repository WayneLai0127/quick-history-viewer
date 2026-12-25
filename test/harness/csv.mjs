// Parses CSV strictly: every cell is quoted and every line ends with CRLF. Returns an array of rows.
export function parseCsv(text) {
  const rows = [];
  let row = [];
  let at = 0;
  while (at < text.length) {
    const [match, value, end] = /^"((?:[^"]|"")*)"(,|\r\n)/.exec(text.slice(at)) ?? [];
    if (match === undefined) throw new Error(`Not a quoted cell at ${at}: ${JSON.stringify(text.slice(at, at + 40))}`);
    row.push(value.replaceAll('""', '"'));
    if (end !== ',') {
      rows.push(row);
      row = [];
    }
    at += match.length;
  }
  if (row.length) throw new Error('The last line does not end');
  return rows;
}
