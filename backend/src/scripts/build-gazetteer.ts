/**
 * Rebuilds src/services/knowledge/gazetteerData.ts, the built-in place index behind the Knowledge Hub's
 * location search. Only needed to refresh the data (once every few years is plenty):
 *
 *   1. Into one folder, download and unzip
 *      https://download.geonames.org/export/dump/cities15000.zip, admin1CodesASCII.txt and countryInfo.txt
 *      (GeoNames, CC BY 4.0), and Natural Earth's (public domain) 10m "Admin 0 – Countries" and
 *      "Admin 1 – States, provinces".
 *   2. npx tsx src/scripts/build-gazetteer.ts <that folder>
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { gzipSync } from 'node:zlib';

const dir = process.argv[2];
if (!dir) throw new Error('Pass the folder with the downloaded files');
const lines = (file: string) => readFileSync(join(dir, file), 'utf8').split(/\r?\n/).filter((l) => l && !l.startsWith('#'));
const round = (n: number) => Math.round(n * 1e4) / 1e4;
const clean = (s: string) => s.replace(/[\t\n]/g, ' ').trim();
/** "Rājkot" → "Rajkot": length marks are for scholars, and hardly anyone types them. */
const unmarked = (s: string) => s.normalize('NFD').replace(/\u0304/g, '').normalize('NFC');
const names = (list: string[]) => [...new Set(list.map((n) => n.replace(/\|/g, ' ').trim()))].join('|');

/** The rows of a dBASE table (the attributes of a shapefile). */
function dbf(file: string): Array<Record<string, string>> {
  const b = readFileSync(join(dir, file));
  const fields: Array<{ name: string; length: number }> = [];
  for (let o = 32; b[o] !== 0x0d; o += 32) fields.push({ name: b.toString('latin1', o, o + 11).replace(/\0.*$/, ''), length: b[o + 16] });
  const size = b.readUInt16LE(10);
  return Array.from({ length: b.readUInt32LE(4) }, (_, i) => {
    let o = b.readUInt16LE(8) + i * size + 1;
    return Object.fromEntries(fields.map((f) => [f.name.toUpperCase(), b.toString('utf8', o, (o += f.length)).replace(/\0/g, '').trim()]));
  });
}

/** The extent of each shape's main parts: distant small islands and overseas areas don't stretch it. */
function extents(file: string): number[][] {
  const b = readFileSync(join(dir, file));
  const out: number[][] = [];
  for (let o = 100; o < b.length; ) {
    const length = b.readInt32BE(o + 4) * 2;
    const s = o + 8;
    o = s + length;
    if (b.readInt32LE(s) === 0) {
      out.push([]);
      continue;
    }
    const parts = b.readInt32LE(s + 36);
    const points = b.readInt32LE(s + 40);
    const at = s + 44 + parts * 4;
    const boxes = Array.from({ length: parts }, (_, i) => {
      const from = b.readInt32LE(s + 44 + i * 4);
      const to = i + 1 < parts ? b.readInt32LE(s + 44 + (i + 1) * 4) : points;
      const box = [180, 90, -180, -90];
      for (let p = from; p < to; p++) {
        const x = b.readDoubleLE(at + p * 16);
        const y = b.readDoubleLE(at + p * 16 + 8);
        box[0] = Math.min(box[0], x);
        box[1] = Math.min(box[1], y);
        box[2] = Math.max(box[2], x);
        box[3] = Math.max(box[3], y);
      }
      return { box, area: (box[2] - box[0]) * (box[3] - box[1]) };
    });
    const largest = Math.max(...boxes.map((x) => x.area));
    const main = boxes.filter((x) => x.area >= largest * 0.1).map((x) => x.box);
    out.push([Math.min(...main.map((x) => x[0])), Math.min(...main.map((x) => x[1])), Math.max(...main.map((x) => x[2])), Math.max(...main.map((x) => x[3]))].map(round));
  }
  return out;
}

// One line per place: kind, name, region, country code, latitude, longitude, population, other names, bounds.
const rows: string[] = [];
const row = (...cells: Array<string | number>) => rows.push(cells.map((c) => unmarked(clean(String(c)))).join('\t'));

const countryName = new Map(lines('countryInfo.txt').map((l) => l.split('\t')).map((c) => [c[0], c[4]]));
const countryBoxes = extents('ne_10m_admin_0_countries.shp');
dbf('ne_10m_admin_0_countries.dbf').forEach((c, i) => {
  const code = [c.ISO_A2_EH, c.ISO_A2].find((x) => /^[A-Z]{2}$/.test(x ?? ''));
  const name = code && countryName.get(code);
  // A country's uninhabited rocks come as rows of their own under its code.
  if (!name || !Number(c.POP_EST)) return;
  const others = [c.NAME_LONG, c.NAME_EN, c.FORMAL_EN].filter((n) => n && n !== name);
  row('c', name, '', code, round(Number(c.LABEL_Y)), round(Number(c.LABEL_X)), Math.round(Number(c.POP_EST)) || 0, names(others), countryBoxes[i].join(','));
});
const stateBoxes = extents('ne_10m_admin_1_states_provinces.shp');
dbf('ne_10m_admin_1_states_provinces.dbf').forEach((s, i) => {
  const name = s.NAME_EN || s.NAME;
  if (!name || !countryName.has(s.ISO_A2) || !Number(s.LATITUDE)) return;
  const others = [s.NAME, ...s.NAME_ALT.split('|')].filter((n) => n && n.replace(/[^\p{L}]/gu, '').length > 3 && n !== name);
  row('s', name, '', s.ISO_A2, round(Number(s.LATITUDE)), round(Number(s.LONGITUDE)), 0, names(others.slice(0, 6)), stateBoxes[i].join(','));
});
const regionName = new Map(lines('admin1CodesASCII.txt').map((l) => l.split('\t')).map((c) => [c[0], c[1]]));
const plain = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
for (const line of lines('cities15000.txt')) {
  const c = line.split('\t');
  const population = Number(c[14]) || 0;
  // Sections of a larger city are not places of their own here.
  if (c[7] === 'PPLX') continue;
  // Former and other names in Latin letters ("Constantinople", "Bombay"), not mere spellings of the same one.
  const others = population < 100_000 ? [] : c[3].split(',').filter((n) => /^[A-Za-z][A-Za-z' .-]{3,}$/.test(n) && plain(n).slice(0, 5) !== plain(c[1]).slice(0, 5));
  row('t', c[1], regionName.get(`${c[8]}.${c[10]}`) ?? '', c[8], round(Number(c[4])), round(Number(c[5])), population, names(others), '');
}
for (const [code, name] of countryName) row('n', name, '', code, 0, 0, 0, '', '');

const data = gzipSync(rows.join('\n'), { level: 9 }).toString('base64');
writeFileSync(
  join(__dirname, '../services/knowledge/gazetteerData.ts'),
  `// Generated by src/scripts/build-gazetteer.ts — do not edit. Countries, states and cities of 15,000+ people.\n// Data: GeoNames (geonames.org, CC BY 4.0) and Natural Earth (public domain). Tab-separated lines, gzipped, base64.\nexport const GAZETTEER =\n  '${data}';\n`,
);
console.log(`${rows.length} rows, ${Math.round(data.length / 1024)} KB`);
