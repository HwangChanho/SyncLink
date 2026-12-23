/**
 * 글꼴의 «빈 글자» 연결 끊기 — 나눔스퀘어라운드(R·B·EB).
 *
 * 왜: 이 글꼴은 한글 11,172자가 모두 있다고 적어 두었지만 8,693자는 그림이 비어 있다(«뿅» 같은 글자가 투명하게 나온다).
 *     글꼴에 «있다»고 돼 있으면 iOS·Android 가 시스템 글꼴로 대신 그리지 않는다.
 *     → 글자표(cmap)에서 빈 글자만 빼면 그 글자는 시스템 글꼴로 보인다. 글자 그림은 건드리지 않는다.
 *
 * 쓰는 법: node scripts/fix-font-blanks.mjs          고쳐서 덮어쓴다(여러 번 돌려도 같다)
 *          node scripts/fix-font-blanks.mjs --check  빈 글자가 남았으면 실패(시험이 부른다)
 */
import { readFileSync, writeFileSync } from 'node:fs';

const FILES = ['R', 'B', 'EB'].map((w) => `assets/fonts/NanumSquareRound${w}.ttf`);
const CHECK = process.argv.includes('--check');

/** 원래 그림이 없는 것이 맞는 글자(공백·제어·폭 없는 글자)인가 */
const isInvisible = (cp) => /[\s\p{C}\p{Z}\u115F\u1160\u3164\uFFA0]/u.test(String.fromCodePoint(cp));

/** sfnt 표 목록 — 이름 → 내용 */
function readTables(buf) {
  const tables = new Map();
  for (let i = 0; i < buf.readUInt16BE(4); i++) {
    const at = 12 + i * 16;
    const offset = buf.readUInt32BE(at + 8);
    tables.set(buf.toString('latin1', at, at + 4), Buffer.from(buf.subarray(offset, offset + buf.readUInt32BE(at + 12))));
  }
  return tables;
}

/** 유니코드 글자표(format 4·12)를 읽는다 — 글자 번호 → 그림 번호 */
function readCmap(cmap) {
  const map = new Map();
  for (let i = 0; i < cmap.readUInt16BE(2); i++) {
    const platform = cmap.readUInt16BE(4 + i * 8);
    const encoding = cmap.readUInt16BE(6 + i * 8);
    if (!(platform === 0 || (platform === 3 && (encoding === 1 || encoding === 10)))) continue;
    const t = cmap.subarray(cmap.readUInt32BE(8 + i * 8));
    const format = t.readUInt16BE(0);
    if (format === 12) {
      for (let g = 0; g < t.readUInt32BE(12); g++) {
        const [from, to, gid] = [0, 4, 8].map((o) => t.readUInt32BE(16 + g * 12 + o));
        for (let cp = from; cp <= to; cp++) map.set(cp, gid + cp - from);
      }
    } else if (format === 4) {
      const n = t.readUInt16BE(6);  // 구간 수 × 2
      for (let s = 0; s < n; s += 2) {
        const to = t.readUInt16BE(14 + s);
        const from = t.readUInt16BE(16 + n + s);
        const delta = t.readUInt16BE(16 + n * 2 + s);
        const rangeAt = 16 + n * 3 + s;
        const range = t.readUInt16BE(rangeAt);
        for (let cp = from; cp <= to && cp < 0xffff; cp++) {
          const raw = range === 0 ? cp : t.readUInt16BE(rangeAt + range + (cp - from) * 2);
          const gid = range !== 0 && raw === 0 ? 0 : (raw + delta) & 0xffff;
          if (gid !== 0) map.set(cp, gid);
        }
      }
    } else if (format !== 14) throw new Error(`모르는 글자표 형식 ${format}`);
  }
  return map;
}

/** 글자표를 다시 만든다 — format 4(BMP) + format 12(전체) */
function buildCmap(map) {
  // 글자 번호와 그림 번호가 함께 1씩 느는 구간으로 묶는다
  const runs = [];
  for (const [cp, gid] of [...map].sort((a, b) => a[0] - b[0])) {
    const last = runs.at(-1);
    if (last && cp === last.to + 1 && gid === last.gid + cp - last.from) last.to = cp;
    else runs.push({ from: cp, to: cp, gid });
  }
  const f12 = Buffer.alloc(16 + runs.length * 12);
  f12.writeUInt16BE(12, 0); f12.writeUInt32BE(f12.length, 4); f12.writeUInt32BE(runs.length, 12);
  runs.forEach((r, i) => [r.from, r.to, r.gid].forEach((v, k) => f12.writeUInt32BE(v, 16 + i * 12 + k * 4)));

  const bmp = [...runs.filter((r) => r.to < 0xffff), { from: 0xffff, to: 0xffff, gid: 0 }];
  const n = bmp.length;
  const size = 16 + n * 8;
  if (size > 0xffff) throw new Error('format 4 에 담기에는 구간이 너무 많습니다');
  const f4 = Buffer.alloc(size);
  const pow = Math.floor(Math.log2(n));
  [4, size, 0, n * 2, 2 ** pow * 2, pow, n * 2 - 2 ** pow * 2].forEach((v, i) => f4.writeUInt16BE(v, i * 2));
  bmp.forEach((r, i) => {
    f4.writeUInt16BE(r.to, 14 + i * 2);
    f4.writeUInt16BE(r.from, 16 + n * 2 + i * 2);
    f4.writeUInt16BE((r.gid - r.from) & 0xffff, 16 + n * 4 + i * 2);
  });

  const head = Buffer.alloc(4 + 3 * 8);
  head.writeUInt16BE(3, 2);
  [[0, 3, 28], [3, 1, 28], [3, 10, 28 + f4.length]].forEach(([p, e, o], i) => {
    head.writeUInt16BE(p, 4 + i * 8); head.writeUInt16BE(e, 6 + i * 8); head.writeUInt32BE(o, 8 + i * 8);
  });
  return Buffer.concat([head, f4, f12]);
}

/** 4바이트씩 더한 값(sfnt 검사합) */
function checksum(buf) {
  const padded = Buffer.concat([buf, Buffer.alloc((4 - (buf.length % 4)) % 4)]);
  let sum = 0;
  for (let i = 0; i < padded.length; i += 4) sum = (sum + padded.readUInt32BE(i)) >>> 0;
  return sum;
}

/** 표들을 글꼴 파일로 묶는다 */
function writeFont(version, tables) {
  const names = [...tables.keys()].sort();
  tables.get('head').writeUInt32BE(0, 8);
  const pow = Math.floor(Math.log2(names.length));
  const dir = Buffer.alloc(12 + names.length * 16);
  dir.writeUInt32BE(version, 0);
  [names.length, 2 ** pow * 16, pow, names.length * 16 - 2 ** pow * 16].forEach((v, i) => dir.writeUInt16BE(v, 4 + i * 2));
  let offset = dir.length;
  const parts = [dir];
  names.forEach((name, i) => {
    const data = tables.get(name);
    dir.write(name, 12 + i * 16, 'latin1');
    [checksum(data), offset, data.length].forEach((v, k) => dir.writeUInt32BE(v, 16 + i * 16 + k * 4));
    const pad = Buffer.alloc((4 - (data.length % 4)) % 4);
    parts.push(data, pad);
    offset += data.length + pad.length;
  });
  const out = Buffer.concat(parts);
  // 파일 전체 검사합은 head 표 안(8바이트째)에 적는다
  out.writeUInt32BE((0xb1b0afba - checksum(out)) >>> 0, dir.readUInt32BE(12 + names.indexOf('head') * 16 + 8) + 8);
  return out;
}

let left = 0;
for (const file of FILES) {
  const buf = readFileSync(file);
  const tables = readTables(buf);
  const map = readCmap(tables.get('cmap'));
  const loca = tables.get('loca');
  const long = tables.get('head').readInt16BE(50) === 1;
  const at = (gid) => (long ? loca.readUInt32BE(gid * 4) : loca.readUInt16BE(gid * 2) * 2);
  const blanks = [...map].filter(([cp, gid]) => at(gid) === at(gid + 1) && !isInvisible(cp)).map(([cp]) => cp);
  const hangul = blanks.filter((cp) => cp >= 0xac00 && cp <= 0xd7a3).length;
  console.log(`${file}: 글자 ${map.size}개 · 빈 글자 ${blanks.length}개(한글 ${hangul})`);
  left += blanks.length;
  if (CHECK || blanks.length === 0) continue;
  for (const cp of blanks) map.delete(cp);
  tables.set('cmap', buildCmap(map));
  tables.delete('DSIG'); // 내용이 바뀌어 옛 서명은 맞지 않는다
  writeFileSync(file, writeFont(buf.readUInt32BE(0), tables));
}
if (CHECK && left > 0) process.exit(1);
