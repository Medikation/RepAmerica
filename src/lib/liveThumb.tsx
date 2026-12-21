// Renders the thumbnail for Medi's open-topic lives at its original size (3840×2160). Two styles (show_settings.live_thumb_style):
//   "medi" (default since 2026-12-13) — his own master with LIVE WITH [MEDI] already on it (src/assets/stream-thumbs/live-medi.png,
//     YouTube_Thumbnail 2026-12-20T195319, red hat, smiling); only the date is drawn: Montserrat Black, navy on a white block under the MEDI block.
//   "words" — the earlier look, drawn on the blank photo:
//   REP AMERICA [LIVE]   ← small branding line, LIVE in a red block
//   POLITICS.            ← the words: 1–4 lines, all the same size, fitted to the navy column
//   [LAUGHS.]            ← a line written *LIKE THIS* sits on a red block (the one accent)
//   LIFE.
//   [NOV 20]             ← today's date (Pacific), navy on a white block
// Base image = his own high-res photo with nothing on it (src/assets/stream-thumbs/live-blank.png, YouTube_Thumbnail_77,
// 2026-11-20). Every piece of lettering is drawn here with next/og (Anton, white; red blocks for emphasis), trimmed to its
// ink and composited with sharp — so new words are a one-line change (show_settings.live_thumb_words, lines split on "|"),
// and a new photo is a replacement of that one PNG. Output is a lossless PNG. Server-only — used by /admin/today/live-thumb.
import { readFile } from "node:fs/promises";
import path from "node:path";
import sharp, { type OverlayOptions, type Sharp } from "sharp";
import { ImageResponse } from "next/og";

const COL_CENTER_X = 2999; // centre of the navy text column on the 3840-wide photo
const COL_MAX_W = 1340; // widest a line of the words may run
const RED = { r: 200, g: 16, b: 46, alpha: 1 }; // brand red #C8102E (was #DD0505 until 2026-12-03)
const CAP = 0.879; // Anton cap height ÷ font size

const BRAND_TOP = 200, BRAND_SIZE = 116, BRAND_GAP = 26, BRAND_PAD_X = 20, BRAND_PAD_Y = 15;
const WORDS_TOP = 440, WORDS_BOTTOM = 1616; // the band the words sit in (centred in it when they are shorter)
const WORDS_PROBE_SIZE = 396; // size of the three-line default ("POLITICS." fills the column at this size)
const WORDS_MAX_SIZE = 540; // shorter or fewer lines grow up to this
const WORDS_LEAD = 0.25; // gap between lines ÷ cap height
const WORDS_PAD_X = 0.13, WORDS_PAD_Y = 0.085; // red block around an accented line, ÷ cap height
const DATE_TOP = 1790, DATE_SIZE = 150, DATE_PAD_X = 34, DATE_PAD_Y = 24;
const NAVY = "#01214b"; // the navy of the photo's right-hand panel
const WHITE = { r: 255, g: 255, b: 255, alpha: 1 };

export const LIVE_THUMB_WORDS_DEFAULT = "POLITICS.|*LAUGHS.*|LIFE.";

const assets = (f: string) => path.join(process.cwd(), "src", "assets", f);
const fontFiles: Record<string, Promise<ArrayBuffer>> = {};
const fontData = (file: string) => (fontFiles[file] ??= readFile(assets(`fonts/${file}`)).then((b) => b.buffer.slice(b.byteOffset, b.byteOffset + b.byteLength) as ArrayBuffer));
const ANTON = { name: "Anton", file: "Anton.ttf", weight: 400 as const };
const MONTSERRAT_BLACK = { name: "Montserrat", file: "Montserrat-Black.ttf", weight: 900 as const };
type Face = typeof ANTON | typeof MONTSERRAT_BLACK;

// "medi" style: where the date sits on live-medi.png — centred under the red MEDI block, same gap as his Canva example (2026-12-13).
// Master replaced 2026-12-20 (evening) with his smiling red-hat version (MEDI block x 55–1472, bottom 1495, 42 px lower than before, so the
// date block moved down by the same 42 px). Earlier masters are kept as UNUSED_live-medi-2026-12-13.png and UNUSED_live-medi-2026-12-20-redhat-talking.png.
const MEDI_DATE_CENTER_X = 764, MEDI_DATE_BLOCK_TOP = 1646, MEDI_DATE_BLOCK_H = 270, MEDI_DATE_SIZE = 226, MEDI_DATE_PAD_X = 70;
export type LiveThumbStyle = "medi" | "words";
export const liveThumbStyle = (v: string | null | undefined): LiveThumbStyle => ((v || "").trim().toLowerCase() === "words" ? "words" : "medi");
/** What the thumbnail says, for the caption next to it on the Today tab. */
export const liveThumbLabel = (style: string | null | undefined, words: string | null | undefined) => (liveThumbStyle(style) === "medi" ? "LIVE WITH MEDI" : thumbLines(words).join(" "));

const MONTHS = ["JAN", "FEB", "MAR", "APR", "MAY", "JUN", "JUL", "AUG", "SEP", "OCT", "NOV", "DEC"];
/** "NOV 20" from a day key (YYYY-MM-DD) — the way the date is written on the thumbnail (month abbreviation + day, no year). */
/** A "2026-11-25" from the go-live date picker → that same key if it is a real calendar day, otherwise null (→ today). */
export const liveDateKey = (v: string | null | undefined) => {
  if (!v || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return null;
  const d = new Date(`${v}T12:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === v ? v : null;
};
export const thumbDate = (key: string) => { const [, m, d] = key.split("-").map(Number); return `${MONTHS[m - 1]} ${d}`; };

type Line = { text: string; accent: boolean };
const parseLines = (words: string | null | undefined): Line[] =>
  (words || "").split(/[|\n]/).map((l) => l.trim().toUpperCase()).filter(Boolean).slice(0, 4)
    .map((l) => { const m = /^\*(.+)\*$/.exec(l); return { text: (m ? m[1] : l).trim(), accent: !!m }; }).filter((l) => l.text);
/** The words as plain lines (accent marks removed): split on "|" or line breaks, upper-cased, at most four. */
export const thumbLines = (words: string | null | undefined) => {
  const lines = parseLines(words);
  return (lines.length ? lines : parseLines(LIVE_THUMB_WORDS_DEFAULT)).map((l) => l.text);
};

type Ink = { png: Buffer; width: number; height: number };
/** One line of text at `size` (Anton unless `face` is given; white unless `color` is given), trimmed to its ink. */
async function ink(text: string, size: number, color = "#fff", face: Face = ANTON): Promise<Ink> {
  const W = Math.min(8000, Math.ceil(text.length * size * (face === ANTON ? 0.75 : 1.1)) + 400), H = Math.ceil(size * 1.6);
  const res = new ImageResponse(
    <div style={{ width: W, height: H, display: "flex", alignItems: "center", justifyContent: "center", fontFamily: face.name, fontSize: size, fontWeight: face.weight, color, whiteSpace: "nowrap" }}>{text}</div>,
    { width: W, height: H, fonts: [{ name: face.name, data: await fontData(face.file), weight: face.weight, style: "normal" }] },
  );
  const { data, info } = await sharp(Buffer.from(await res.arrayBuffer())).trim().png().toBuffer({ resolveWithObject: true });
  return { png: data, width: info.width, height: info.height };
}
const block = (width: number, height: number, background = RED) => sharp({ create: { width, height, channels: 4, background } }).png().toBuffer();
const redBlock = (width: number, height: number) => block(width, height);

/** Full-size PNG (lossless) by default; `previewWidth` gives a small JPEG for the admin page. */
export async function renderLiveThumb(dayKey: string, opts: { words?: string | null; style?: string | null; previewWidth?: number } = {}): Promise<{ body: Buffer; type: "image/png" | "image/jpeg" }> {
  if (liveThumbStyle(opts.style) === "medi") {
    // His master already carries LIVE WITH [MEDI]; draw the date block under it.
    const [template, date] = await Promise.all([readFile(assets("stream-thumbs/live-medi.png")), ink(thumbDate(dayKey), MEDI_DATE_SIZE, NAVY, MONTSERRAT_BLACK)]);
    const dateX = Math.round(MEDI_DATE_CENTER_X - date.width / 2);
    return finish(sharp(template).composite([
      { input: await block(date.width + 2 * MEDI_DATE_PAD_X, MEDI_DATE_BLOCK_H, WHITE), top: MEDI_DATE_BLOCK_TOP, left: dateX - MEDI_DATE_PAD_X },
      { input: date.png, top: MEDI_DATE_BLOCK_TOP + Math.round((MEDI_DATE_BLOCK_H - date.height) / 2), left: dateX },
    ]), opts.previewWidth);
  }
  const parsed = parseLines(opts.words);
  const meta = parsed.length ? parsed : parseLines(LIVE_THUMB_WORDS_DEFAULT);
  const lines = meta.map((l) => l.text);
  const colW = meta.some((l) => l.accent) ? COL_MAX_W / (1 + 2 * WORDS_PAD_X * CAP * 0.5) : COL_MAX_W; // leave room for the block's side padding
  // Size the words: measure at the default size, then scale so the widest line fits the column and the stack fits the band.
  const probe = await Promise.all(lines.map((l) => ink(l, WORDS_PROBE_SIZE)));
  const widest = Math.max(...probe.map((p) => p.width));
  const stackAt = (size: number) => { const cap = size * CAP; return lines.length * cap + (lines.length - 1) * cap * WORDS_LEAD; };
  const size = Math.floor(Math.min(WORDS_MAX_SIZE, WORDS_PROBE_SIZE * (colW / widest), WORDS_PROBE_SIZE * ((WORDS_BOTTOM - WORDS_TOP) / stackAt(WORDS_PROBE_SIZE))));
  const [template, brand, live, date, wordInks] = await Promise.all([
    readFile(assets("stream-thumbs/live-blank.png")),
    ink("REP AMERICA", BRAND_SIZE),
    ink("LIVE", BRAND_SIZE),
    ink(thumbDate(dayKey), DATE_SIZE, NAVY),
    size === WORDS_PROBE_SIZE ? Promise.resolve(probe) : Promise.all(lines.map((l) => ink(l, size))),
  ]);
  const layers: OverlayOptions[] = [];
  // Branding line: REP AMERICA + LIVE in a red block, centred as one unit.
  const brandW = brand.width + BRAND_GAP + live.width + 2 * BRAND_PAD_X;
  const brandX = Math.round(COL_CENTER_X - brandW / 2);
  const liveX = brandX + brand.width + BRAND_GAP;
  layers.push({ input: brand.png, top: BRAND_TOP, left: brandX });
  layers.push({ input: await redBlock(live.width + 2 * BRAND_PAD_X, live.height + 2 * BRAND_PAD_Y), top: BRAND_TOP - BRAND_PAD_Y, left: liveX });
  layers.push({ input: live.png, top: BRAND_TOP, left: liveX + BRAND_PAD_X });
  // The words, stacked and centred in their band.
  const cap = size * CAP;
  let y = WORDS_TOP + ((WORDS_BOTTOM - WORDS_TOP) - stackAt(size)) / 2;
  for (let i = 0; i < wordInks.length; i++) {
    const w = wordInks[i], left = Math.round(COL_CENTER_X - w.width / 2);
    if (meta[i].accent) {
      const px = Math.round(cap * WORDS_PAD_X), py = Math.round(cap * WORDS_PAD_Y);
      layers.push({ input: await redBlock(w.width + 2 * px, Math.round(cap) + 2 * py), top: Math.round(y) - py, left: left - px });
    }
    layers.push({ input: w.png, top: Math.round(y), left });
    y += cap * (1 + WORDS_LEAD);
  }
  // Date: navy on a white block.
  const dateX = Math.round(COL_CENTER_X - date.width / 2);
  layers.push({ input: await block(date.width + 2 * DATE_PAD_X, date.height + 2 * DATE_PAD_Y, WHITE), top: DATE_TOP - DATE_PAD_Y, left: dateX - DATE_PAD_X });
  layers.push({ input: date.png, top: DATE_TOP, left: dateX });
  return finish(sharp(template).composite(layers), opts.previewWidth);
}

async function finish(full: Sharp, previewWidth?: number): Promise<{ body: Buffer; type: "image/png" | "image/jpeg" }> {
  if (previewWidth) return { body: await sharp(await full.png({ compressionLevel: 1 }).toBuffer()).resize({ width: previewWidth }).jpeg({ quality: 85 }).toBuffer(), type: "image/jpeg" };
  return { body: await full.png({ compressionLevel: 6 }).toBuffer(), type: "image/png" };
}
