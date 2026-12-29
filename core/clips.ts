import type { Sentence, Transcript } from "./transcript.ts";

/** Sentences `from` to `to` of a transcript, both included. */
export interface Clip {
  from: number;
  to: number;
}
export interface Suggestion extends Clip {
  score: number;
  /** Why it was picked, in words. Never a bare number. */
  reasons: string[];
}
export interface Lengths {
  min: number;
  max: number;
}
export const DEFAULT_LENGTHS: Lengths = { min: 15_000, max: 60_000 };

interface Signal {
  points: number;
  reason: string;
  test: (opening: string, all: string, last: string) => boolean;
}

/** What makes a stretch of talk stand on its own. Plain rules, so every suggestion can be explained. */
const SIGNALS: Signal[] = [
  { points: 3, reason: "Opens with a question", test: (o) => /\?["'”’)]*$/.test(o) },
  {
    points: 3,
    reason: "Opens with a figure",
    test: (o) =>
      /^(?:\S+\s+){0,8}?\S*\d/.test(o) ||
      /\b(?:half|twice|double|dozen|hundred|thousand|million|percent)\b/i.test(o),
  },
  {
    points: 3,
    reason: "Opens with something surprising",
    test: (o) =>
      /\b(?:wrong|mistake|never|nobody|no one|worst|secret|stop|myth|lied?|lost|failed|surpris\w+|hardest|biggest)\b/i.test(
        o,
      ),
  },
  { points: 1, reason: "Talks to the viewer", test: (_o, all) => /\byou(?:r|'re|’re)?\b/i.test(all) },
  {
    points: 2,
    reason: "Has a turn in it",
    test: (_o, all) => /\b(?:but|instead|until|turns? out|actually|however|except|then one day)\b/i.test(all),
  },
  {
    points: 2,
    reason: "Gives a reason or a step",
    test: (_o, all) =>
      /\b(?:because|so that|here's how|here’s how|the trick|which means|the reason|first|step)\b/i.test(all),
  },
  { points: 1, reason: "Ends on a short line", test: (_o, _all, last) => last.split(" ").length <= 9 },
  {
    points: -4,
    reason: "Starts in the middle of a thought",
    test: (o) =>
      /^(?:and|but|so|or|because|which|that's|that’s|it|it's|it’s|they|he|she|this|these|those|then|also)\b/i.test(
        o,
      ),
  },
  {
    points: -3,
    reason: "Ends as a new thought starts",
    test: (_o, all, last) => last !== all && /^(?:but|and|so|now|here|first|second|third|then)\b/i.test(last),
  },
  {
    points: -3,
    reason: "Stops before the thought ends",
    test: (_o, _all, last) => !/[.!?…]["'”’)]*$/.test(last),
  },
];

export function rate(sentences: Sentence[], clip: Clip): Omit<Suggestion, keyof Clip> {
  const part = sentences.slice(clip.from, clip.to + 1);
  const opening = part[0]?.text ?? "";
  const last = part.at(-1)?.text ?? "";
  const all = part.map((s) => s.text).join(" ");
  const hits = SIGNALS.filter((s) => s.test(opening, all, last));
  return { score: hits.reduce((n, s) => n + s.points, 0), reasons: hits.map((s) => s.reason) };
}

/** The best stretches that fit the length and don't overlap, in the order they were said. */
export function suggest({ sentences }: Transcript, count = 5, lengths = DEFAULT_LENGTHS): Suggestion[] {
  const all: Suggestion[] = [];
  for (let from = 0; from < sentences.length; from++) {
    for (let to = from; to < sentences.length; to++) {
      const clip = { from, to };
      const length = duration(sentences, clip);
      if (length > lengths.max) break;
      if (length >= lengths.min) all.push({ ...clip, ...rate(sentences, clip) });
    }
  }
  // Between equals, the shorter clip is the tighter one, and then the earlier one.
  all.sort((a, b) => b.score - a.score || duration(sentences, a) - duration(sentences, b) || a.from - b.from);
  const chosen: Suggestion[] = [];
  for (const clip of all) {
    if (chosen.length === count) break;
    if (clip.score > 0 && chosen.every((c) => clip.to < c.from || clip.from > c.to)) chosen.push(clip);
  }
  return chosen.sort((a, b) => a.from - b.from);
}

export const startOf = (sentences: Sentence[], clip: Clip) => sentences[clip.from]?.start ?? 0;
export const endOf = (sentences: Sentence[], clip: Clip) => sentences[clip.to]?.end ?? 0;
export const duration = (sentences: Sentence[], clip: Clip) =>
  endOf(sentences, clip) - startOf(sentences, clip);
export const textOf = (sentences: Sentence[], clip: Clip) =>
  sentences
    .slice(clip.from, clip.to + 1)
    .map((s) => s.text)
    .join(" ");
