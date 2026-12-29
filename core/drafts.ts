import { z } from "zod";
import type { Clip } from "./clips.ts";
import { fit, PLATFORMS, type Platform } from "./platforms.ts";
import type { Sentence } from "./transcript.ts";

/** Who wrote a draft. It travels with the text everywhere, so a screen can't forget to show it. */
export type Origin = { by: "rules" } | { by: "ai"; model: string } | { by: "you" };
export interface Draft {
  text: string;
  origin: Origin;
  /** Figures and names that are nowhere in the clip. Only an AI can add these. */
  invented: string[];
}
export interface Drafts {
  hooks: Draft[];
  posts: Record<Platform, Draft>;
}

const PLATFORM_IDS = Object.keys(PLATFORMS) as Platform[];

/** Drafts made only of sentences that were said. Nothing is written, so nothing can be made up. */
export function rulesDrafts(sentences: Sentence[], clip: Clip): Drafts {
  const said = sentences.slice(clip.from, clip.to + 1).map((s) => s.text);
  const own = (text: string): Draft => ({ text, origin: { by: "rules" }, invented: [] });
  const ranked = said
    .map((text, i) => ({ text, i, points: hookPoints(text) }))
    .filter((s) => s.points > 0)
    .sort((a, b) => b.points - a.points || a.i - b.i);
  const hooks = (ranked.length > 0 ? ranked : said.map((text) => ({ text })))
    .slice(0, 3)
    .map((s) => own(s.text));
  const best = hooks[0]?.text ?? "";
  const from = said.slice(Math.max(0, said.indexOf(best)));
  return {
    hooks,
    posts: {
      x: own(fit(from, "x")),
      linkedin: own(fit(paragraphs(said), "linkedin")),
      instagram: own(fit(said, "instagram")),
      youtube: own(fit([best], "youtube")),
    },
  };
}

/** A line works as a hook when it is short and makes you want the next one. */
function hookPoints(text: string): number {
  const words = text.split(" ").length;
  if (words < 4 || words > 24) return 0;
  return (
    (text.endsWith("?") ? 3 : 0) +
    (/\d/.test(text) ? 2 : 0) +
    (/\b(?:wrong|mistake|never|nobody|worst|stop|lost|failed|hardest|biggest|secret)\b/i.test(text) ? 3 : 0) +
    (/\byou(?:r)?\b/i.test(text) ? 1 : 0) +
    (words <= 12 ? 1 : 0) -
    (/^(?:and|but|so|because|it|that|they|this)\b/i.test(text) ? 3 : 0)
  );
}

/** Two sentences to a paragraph, which is how posts are read on LinkedIn. */
function paragraphs(said: string[]): string[] {
  return said.map((s, i) => (i > 0 && i % 2 === 0 ? `\n\n${s}` : s));
}

/** What the server accepts, and what a model has to answer with. */
export const DraftRequest = z.object({
  text: z.string().trim().min(20).max(12_000),
  audience: z.string().trim().max(200).default(""),
});
export const ModelReply = z.object({
  hooks: z.array(z.string().trim().min(1).max(300)).min(1).max(5),
  posts: z.object(
    Object.fromEntries(PLATFORM_IDS.map((p) => [p, z.string().trim().min(1).max(5_000)])) as Record<
      Platform,
      z.ZodString
    >,
  ),
});
export type ModelReply = z.infer<typeof ModelReply>;
export type DraftResponse = ModelReply & { model: string };

export function aiDrafts(reply: DraftResponse, clipText: string, audience = ""): Drafts {
  const draft = (text: string): Draft => ({
    text,
    origin: { by: "ai", model: reply.model },
    invented: inventions(text, `${clipText} ${audience}`),
  });
  return {
    hooks: reply.hooks.map(draft),
    posts: Object.fromEntries(PLATFORM_IDS.map((p) => [p, draft(reply.posts[p])])) as Drafts["posts"],
  };
}

const UNITS =
  "zero one two three four five six seven eight nine ten eleven twelve thirteen fourteen fifteen sixteen seventeen eighteen nineteen".split(
    " ",
  );
const TENS = "twenty thirty forty fifty sixty seventy eighty ninety".split(" ");

/** "twenty six pounds" is 26 to anyone who writes it down, so £26 is not made up. */
function spokenNumbers(source: string): string[] {
  const words = source.toLowerCase().split(/[^a-z]+/);
  return words.flatMap((word, i) => {
    const tens = (TENS.indexOf(word) + 2) * 10;
    const unit = (w = "") => UNITS.indexOf(w);
    if (tens < 20) return unit(word) >= 0 ? [String(unit(word))] : [];
    const next = unit(words[i + 1]);
    return next > 0 && next < 10 ? [String(tens), String(tens + next)] : [String(tens)];
  });
}

/**
 * Figures and names in a draft that the speaker never said. A model that turns "a lot of orders" into
 * "300 orders" sounds better and is wrong, and that is hard to notice when you read quickly.
 */
export function inventions(draft: string, source: string): string[] {
  const known = new Set([...tokens(source), ...spokenNumbers(source)]);
  const found = new Set<string>();
  const body = draft.replace(/#\w+/g, " ");
  for (const [figure] of body.matchAll(/\d+(?:[.,]\d+)*/g)) {
    if (!known.has(figure.replaceAll(",", ""))) found.add(figure);
  }
  // A capital that doesn't start a sentence is probably a name.
  for (const match of body.matchAll(/(?<=[a-z,;:]\s)\p{Lu}[\p{L}\d'’-]+/gu)) {
    const name = match[0].replace(/['’]s$/, "");
    if (!known.has(name.toLowerCase()) && !/^I['’]/.test(name)) found.add(name);
  }
  return [...found];
}

const tokens = (text: string) =>
  [...text.toLowerCase().matchAll(/\d+(?:[.,]\d+)*|[\p{L}\d'’-]+/gu)].flatMap(([t]) => [
    t.replaceAll(",", ""),
    t.replace(/['’]s$/, ""),
  ]);
