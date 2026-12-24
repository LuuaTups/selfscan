// A small, dependency-free PDF 1.4 writer: Helvetica / Helvetica-Bold (the standard fonts every reader has), word-wrapped
// paragraphs, automatic page breaks, a footer with page numbers and a valid xref table. Text is WinAnsi (Latin-1 plus the
// usual typographic quotes and dashes); anything else is written as "?". No headless browser, no native binary.

export type Rgb = [number, number, number];

export type TextOpts = {
  size?: number;
  bold?: boolean;
  color?: Rgb;
  /** Left indent in points, from the margin. */
  indent?: number;
  /** Extra space above, in points. */
  before?: number;
  /** Extra space below, in points. */
  after?: number;
  /** Line height as a multiple of the font size. */
  leading?: number;
};

const PAGE_W = 595.28; // A4
const PAGE_H = 841.89;
const MARGIN = 56;
const FOOTER_H = 28;

// Helvetica and Helvetica-Bold advance widths (1/1000 em) for ASCII 32..126, from the standard Adobe AFM files.
// prettier-ignore
const W_REG = [278,278,355,556,556,889,667,191,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,278,278,584,584,584,556,1015,667,667,722,722,667,611,778,722,278,500,667,556,833,722,778,667,778,722,667,611,722,667,944,667,667,611,278,278,278,469,556,333,556,556,500,556,556,278,556,556,222,222,500,222,833,556,556,556,556,333,500,278,556,500,722,500,500,500,334,260,334,584];
// prettier-ignore
const W_BOLD = [278,333,474,556,556,889,722,238,333,333,389,584,278,333,278,278,556,556,556,556,556,556,556,556,556,556,333,333,584,584,584,611,975,722,722,722,722,667,611,778,722,278,556,722,611,833,722,778,667,778,722,667,611,722,667,944,667,667,611,333,278,333,584,556,333,556,611,556,611,556,333,611,611,278,278,556,278,889,611,611,611,611,389,556,333,611,556,778,556,556,500,389,280,389,584];

/** Unicode → WinAnsiEncoding byte. */
const WIN_ANSI: Record<string, number> = {
  '€': 0x80, '‚': 0x82, '„': 0x84, '…': 0x85, '†': 0x86, '‡': 0x87, '‰': 0x89, '‹': 0x8b, '‘': 0x91, '’': 0x92, '“': 0x93, '”': 0x94,
  '•': 0x95, '–': 0x96, '—': 0x97, '™': 0x99, '›': 0x9b,
};

/** One character as a WinAnsi byte ("?" when it has none). */
function ansi(ch: string): number {
  const c = ch.codePointAt(0)!;
  if (c === 9) return 32;
  if (c >= 32 && c <= 126) return c;
  if (c >= 0xa0 && c <= 0xff) return c;
  return WIN_ANSI[ch] ?? 63;
}

/** Text as it will be written: WinAnsi bytes as a latin1 string. */
export function toWinAnsi(s: string): string {
  let out = '';
  for (const ch of s.normalize('NFC')) out += String.fromCharCode(ansi(ch));
  return out;
}

function charWidth(code: number, bold: boolean): number {
  const t = bold ? W_BOLD : W_REG;
  if (code >= 32 && code <= 126) return t[code - 32];
  if (code === 0x95) return 350;
  if (code === 0x97) return 1000;
  return 556;
}

/** Width in points of WinAnsi text. */
export function textWidth(s: string, size: number, bold = false): number {
  let w = 0;
  for (let i = 0; i < s.length; i++) w += charWidth(s.charCodeAt(i), bold);
  return (w * size) / 1000;
}

/** Splits text into lines no wider than `max`. A word longer than a line (a URL) is broken by characters. */
export function wrap(text: string, max: number, size: number, bold = false): string[] {
  const out: string[] = [];
  for (const para of toWinAnsi(text).split(/\r?\n/)) {
    const words = para.split(/ +/);
    let line = '';
    for (let word of words) {
      const cand = line ? `${line} ${word}` : word;
      if (textWidth(cand, size, bold) <= max) {
        line = cand;
        continue;
      }
      if (line) out.push(line);
      line = '';
      while (textWidth(word, size, bold) > max) {
        let n = 1;
        while (n < word.length && textWidth(word.slice(0, n + 1), size, bold) <= max) n++;
        out.push(word.slice(0, n));
        word = word.slice(n);
      }
      line = word;
    }
    out.push(line);
  }
  return out;
}

const esc = (s: string) => s.replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');
const num = (n: number) => (Math.round(n * 100) / 100).toString();
const rgb = (c: Rgb) => c.map((v) => num(v)).join(' ');

export class PdfDoc {
  private pages: string[][] = [];
  private y = 0;
  readonly width = PAGE_W - 2 * MARGIN;

  private footer: string;

  constructor(footer = '') {
    this.footer = footer;
    this.newPage();
  }

  newPage() {
    this.pages.push([]);
    this.y = PAGE_H - MARGIN;
  }

  private ensure(h: number) {
    if (this.y - h < MARGIN + FOOTER_H) this.newPage();
  }

  /** Vertical space; never starts a page with it. */
  space(h: number) {
    if (this.y - h < MARGIN + FOOTER_H) this.newPage();
    else this.y -= h;
  }

  private line(x: number, y: number, s: string, size: number, bold: boolean, color: Rgb) {
    this.pages[this.pages.length - 1].push(`BT /${bold ? 'F2' : 'F1'} ${num(size)} Tf ${rgb(color)} rg 1 0 0 1 ${num(x)} ${num(y)} Tm (${esc(s)}) Tj ET`);
  }

  /** A word-wrapped paragraph. */
  text(t: string, o: TextOpts = {}) {
    const size = o.size ?? 10;
    const bold = !!o.bold;
    const lead = size * (o.leading ?? 1.4);
    const indent = o.indent ?? 0;
    if (o.before) this.space(o.before);
    for (const l of wrap(t, this.width - indent, size, bold)) {
      this.ensure(lead);
      this.y -= lead;
      this.line(MARGIN + indent, this.y + (lead - size) / 2, l, size, bold, o.color ?? [0.1, 0.1, 0.12]);
    }
    if (o.after) this.space(o.after);
  }

  /** A paragraph with a marker ("•", "1.", "[ ]") hanging in front of it. */
  item(marker: string, t: string, o: TextOpts = {}) {
    const size = o.size ?? 10;
    const indent = o.indent ?? 0;
    const gap = Math.max(textWidth(toWinAnsi(marker), size, o.bold) + 5, 14);
    const lead = size * (o.leading ?? 1.4);
    if (o.before) this.space(o.before);
    this.ensure(lead);
    const markY = this.y - lead + (lead - size) / 2;
    const page = this.pages.length;
    this.text(t, { ...o, before: 0, after: 0, indent: indent + gap });
    // ensure() above keeps the first line on this page, so the marker goes there even when the paragraph runs on.
    this.pages[page - 1].push(`BT /F1 ${num(size)} Tf ${rgb(o.color ?? [0.1, 0.1, 0.12])} rg 1 0 0 1 ${num(MARGIN + indent)} ${num(markY)} Tm (${esc(toWinAnsi(marker))}) Tj ET`);
    if (o.after) this.space(o.after);
  }

  /** A thin horizontal rule. */
  rule(color: Rgb = [0.82, 0.83, 0.86]) {
    this.space(6);
    this.pages[this.pages.length - 1].push(`${rgb(color)} RG 0.6 w ${num(MARGIN)} ${num(this.y)} m ${num(PAGE_W - MARGIN)} ${num(this.y)} l S`);
    this.space(8);
  }

  /** Keeps the next `h` points together on one page. */
  keep(h: number) {
    this.ensure(h);
  }

  get pageCount() {
    return this.pages.length;
  }

  /** The finished file. */
  toBytes(): Uint8Array {
    const total = this.pages.length;
    const streams = this.pages.map((ops, i) => {
      const foot = toWinAnsi(`${this.footer ? `${this.footer}  ·  ` : ''}Page ${i + 1} of ${total}`);
      const fw = textWidth(foot, 8);
      return [...ops, `BT /F1 8 Tf 0.45 0.47 0.52 rg 1 0 0 1 ${num((PAGE_W - fw) / 2)} ${num(MARGIN - 20)} Tm (${esc(foot)}) Tj ET`].join('\n');
    });

    // 1 catalog, 2 pages, 3 Helvetica, 4 Helvetica-Bold, then a page + its content stream for each page.
    const objs: string[] = [];
    const pageIds = streams.map((_, i) => 5 + i * 2);
    objs[1] = '<< /Type /Catalog /Pages 2 0 R >>';
    objs[2] = `<< /Type /Pages /Kids [${pageIds.map((p) => `${p} 0 R`).join(' ')}] /Count ${total} >>`;
    objs[3] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>';
    objs[4] = '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>';
    streams.forEach((s, i) => {
      const pid = pageIds[i];
      objs[pid] = `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(PAGE_W)} ${num(PAGE_H)}] /Resources << /Font << /F1 3 0 R /F2 4 0 R >> >> /Contents ${pid + 1} 0 R >>`;
      // Every byte is latin1, so the string length is the byte length.
      objs[pid + 1] = `<< /Length ${s.length} >>\nstream\n${s}\nendstream`;
    });

    let out = '%PDF-1.4\n%\u00e2\u00e3\u00cf\u00d3\n';
    const offsets: number[] = [];
    for (let i = 1; i < objs.length; i++) {
      offsets[i] = out.length;
      out += `${i} 0 obj\n${objs[i]}\nendobj\n`;
    }
    const xref = out.length;
    out += `xref\n0 ${objs.length}\n0000000000 65535 f \n`;
    for (let i = 1; i < objs.length; i++) out += `${String(offsets[i]).padStart(10, '0')} 00000 n \n`;
    out += `trailer\n<< /Size ${objs.length} /Root 1 0 R >>\nstartxref\n${xref}\n%%EOF\n`;

    const bytes = new Uint8Array(out.length);
    for (let i = 0; i < out.length; i++) bytes[i] = out.charCodeAt(i) & 0xff;
    return bytes;
  }
}
