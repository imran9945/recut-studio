import { endOf, startOf, type Clip } from "./clips.ts";
import type { Sentence } from "./transcript.ts";

interface Caption {
  start: number;
  end: number;
  lines: string[];
}
export interface Style {
  /** Letters on one line. 42 suits wide video, about 24 suits a phone held upright. */
  line: number;
  lines: number;
}
export const WIDE: Style = { line: 42, lines: 2 };
export const TALL: Style = { line: 24, lines: 2 };

/** Captions for one clip, timed from the start of the clip. */
export function captions(sentences: Sentence[], clip: Clip, style: Style): Caption[] {
  const zero = startOf(sentences, clip);
  return sentences.slice(clip.from, clip.to + 1).flatMap((s) => {
    const rows = wrap(s.text, style.line);
    const blocks: string[][] = [];
    for (let i = 0; i < rows.length; i += style.lines) blocks.push(rows.slice(i, i + style.lines));
    const total = s.text.length || 1;
    let said = 0;
    return blocks.map((lines) => {
      const at = (n: number) => Math.round(s.start - zero + ((s.end - s.start) * Math.min(n, total)) / total);
      const start = at(said);
      said += lines.join(" ").length + 1;
      return { start, end: at(said), lines };
    });
  });
}

function wrap(text: string, width: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(" ")) {
    if (row && row.length + 1 + word.length > width) {
      rows.push(row);
      row = word;
    } else row = row ? `${row} ${word}` : word;
  }
  if (row) rows.push(row);
  return rows;
}

export function toSrt(list: Caption[]): string {
  return list
    .map((c, i) => `${i + 1}\n${stamp(c.start)} --> ${stamp(c.end)}\n${c.lines.join("\n")}\n`)
    .join("\n");
}

function stamp(t: number): string {
  const pad = (n: number, size = 2) => String(n).padStart(size, "0");
  const s = Math.floor(t / 1000);
  return `${pad(Math.floor(s / 3600))}:${pad(Math.floor(s / 60) % 60)}:${pad(s % 60)},${pad(t % 1000, 3)}`;
}

/** Cuts the clip out of the original video. The picture is encoded again, so that it starts on the exact frame. */
export function ffmpegCommand(sentences: Sentence[], clip: Clip, name: string): string {
  const at = (t: number) => (t / 1000).toFixed(3);
  return `ffmpeg -ss ${at(startOf(sentences, clip))} -to ${at(endOf(sentences, clip))} -i input.mp4 -c:v libx264 -crf 18 -c:a aac ${name}.mp4`;
}
