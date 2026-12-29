/** Times are whole milliseconds from the start of the recording. */
export interface Sentence {
  text: string;
  start: number;
  end: number;
}
export interface Transcript {
  sentences: Sentence[];
  /** False when the text had no times, so they were estimated from its length. */
  timed: boolean;
}
interface Cue {
  start: number;
  end: number;
  text: string;
}

export class TranscriptError extends Error {
  override name = "TranscriptError";
}

/** About 150 spoken words a minute, used only when a transcript has no times. */
const MS_PER_WORD = 400;
const TIME = /(?:(\d{1,3}):)?(\d{1,2}):(\d{2})(?:[.,](\d{1,3}))?/;
const ARROW = new RegExp(`^\\s*${TIME.source}\\s*-->\\s*${TIME.source}`);
const STAMP = new RegExp(`^\\s*[[(]?${TIME.source}[\\])]?(?:\\s*[-:]\\s*|\\s+|$)`);

/** Reads SRT, WebVTT, lines that start with a time (as YouTube shows them), or plain text. */
export function parseTranscript(input: string): Transcript {
  const text = input.replace(/^\uFEFF/, "").replace(/\r\n?/g, "\n");
  if (!text.trim()) throw new TranscriptError("The transcript is empty");
  const lines = text.split("\n");
  const cues = lines.some((l) => ARROW.test(l)) ? readCues(lines) : readStamped(lines);
  if (cues) {
    const sentences = toSentences(cues);
    if (sentences.length === 0) throw new TranscriptError("There are times in this file, but no words");
    return { sentences, timed: true };
  }
  const words = text.replace(/\s+/g, " ").trim();
  const length = words.split(" ").length * MS_PER_WORD;
  return { sentences: toSentences([{ start: 0, end: length, text: words }]), timed: false };
}

function readCues(lines: string[]): Cue[] {
  const cues: Cue[] = [];
  let current: Cue | null = null;
  for (const line of lines) {
    const match = ARROW.exec(line);
    if (match) {
      current = { start: ms(match.slice(1, 5)), end: ms(match.slice(5, 9)), text: "" };
      if (current.end < current.start)
        throw new TranscriptError(`This caption ends before it starts: ${line.trim()}`);
      cues.push(current);
    } else if (!line.trim()) current = null;
    // Lines outside a caption are numbers, notes, styles or the WEBVTT header.
    else if (current) current.text += ` ${clean(line)}`;
  }
  return unroll(cues.map((c) => ({ ...c, text: c.text.replace(/\s+/g, " ").trim() })).filter((c) => c.text));
}

/** Automatic captions scroll: each one repeats the line before it. Keep only what is new. */
function unroll(cues: Cue[]): Cue[] {
  const out: Cue[] = [];
  let previous = "";
  for (const cue of cues) {
    const rest =
      previous && cue.text.startsWith(previous) ? cue.text.slice(previous.length).trim() : cue.text;
    if (rest && !(previous.endsWith(cue.text) && cue.text.includes(" "))) out.push({ ...cue, text: rest });
    previous = cue.text;
  }
  return out;
}

function readStamped(lines: string[]): Cue[] | null {
  const starts: Cue[] = [];
  let stamped = 0;
  for (const line of lines) {
    const match = STAMP.exec(line);
    if (match) {
      stamped++;
      const start = ms(match.slice(1, 5));
      starts.push({ start, end: start, text: clean(line.slice(match[0].length)) });
    } else if (line.trim()) {
      const last = starts.at(-1);
      if (last) last.text = `${last.text} ${clean(line)}`.trim();
    }
  }
  // One time in a long text is more likely part of a sentence than a transcript format.
  if (stamped < 2) return null;
  starts.sort((a, b) => a.start - b.start);
  return starts
    .map((cue, i) => ({
      ...cue,
      end: starts[i + 1]?.start ?? cue.start + cue.text.split(" ").length * MS_PER_WORD,
    }))
    .filter((c) => c.text);
}

const clean = (line: string) =>
  line
    .replace(/<[^>]*>/g, "")
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&nbsp;/g, " ")
    // Last, so that "&amp;lt;" becomes the "&lt;" that was written, not "<".
    .replace(/&amp;/g, "&")
    // Sound descriptions such as [Music] are not something anyone said.
    .replace(/\[[^\]]*\]|♪/g, "")
    .replace(/^\s*(?:>>|-)\s*/, "")
    .trim();

function ms([h, m, s, fraction]: (string | undefined)[]): number {
  return (
    ((Number(h ?? 0) * 60 + Number(m)) * 60 + Number(s)) * 1000 + Number((fraction ?? "0").padEnd(3, "0"))
  );
}

const ABBREVIATION = /\b(?:Mr|Mrs|Ms|Dr|Prof|St|vs|etc|e\.g|i\.e|No|Inc|Ltd|U\.S|U\.K)\.$/;
/** Automatic captions have no full stops. Without this limit a whole talk would be one sentence. */
const MAX_WORDS = 32;

/**
 * Joins captions and cuts them again at sentence ends. A caption often holds the end of one sentence and the
 * start of the next, so the time of each cut is worked out from how far into the caption it falls.
 */
function toSentences(cues: Cue[]): Sentence[] {
  const words = cues.flatMap((cue) => {
    const list = cue.text.split(/\s+/).filter(Boolean);
    const total = list.reduce((n, w) => n + w.length + 1, 0);
    let before = 0;
    return list.map((word) => {
      const at = (n: number) => Math.round(cue.start + ((cue.end - cue.start) * n) / total);
      const start = at(before);
      before += word.length + 1;
      return { word, start, end: at(before) };
    });
  });
  const sentences: Sentence[] = [];
  let open: typeof words = [];
  const close = () => {
    const [first, last] = [open[0], open.at(-1)];
    if (first && last)
      sentences.push({ text: open.map((w) => w.word).join(" "), start: first.start, end: last.end });
    open = [];
  };
  for (const [i, w] of words.entries()) {
    open.push(w);
    const next = words[i + 1];
    const ends =
      /[.!?…]["'”’)]*$/.test(w.word) && !ABBREVIATION.test(w.word) && (!next || !/^[a-z]/.test(next.word));
    // A long pause ends a thought even without a full stop.
    if (ends || open.length >= MAX_WORDS || (next && next.start - w.end > 1_500)) close();
  }
  close();
  return sentences;
}

export const clock = (t: number) => {
  const s = Math.floor(t / 1000);
  const parts = [Math.floor(s / 60) % 60, s % 60].map((n) => String(n).padStart(2, "0"));
  const hours = Math.floor(s / 3600);
  return hours ? `${hours}:${parts.join(":")}` : `${Number(parts[0])}:${parts[1]}`;
};
