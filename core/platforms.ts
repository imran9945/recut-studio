export type Platform = "x" | "linkedin" | "instagram" | "youtube";

export interface Rules {
  name: string;
  limit: number;
  /** How many characters show before "more". Null when everything shows. */
  fold: number | null;
  count: (text: string) => number;
}

const letters = (text: string) => [...text].length;

export const PLATFORMS: Record<Platform, Rules> = {
  x: { name: "X", limit: 280, fold: null, count: countForX },
  linkedin: { name: "LinkedIn", limit: 3_000, fold: 210, count: letters },
  instagram: { name: "Instagram", limit: 2_200, fold: 125, count: letters },
  youtube: { name: "YouTube Shorts title", limit: 100, fold: null, count: letters },
};

/**
 * X doesn't count letters one by one. A link is always 23, an emoji is always 2, and so is a letter outside
 * the ranges below, such as Chinese or Japanese. The ranges are from X's own open source text library.
 */
export function countForX(text: string): number {
  let total = 0;
  const rest = text.normalize("NFC").replace(/https?:\/\/\S+/g, () => {
    total += 23;
    return "";
  });
  for (const { segment } of new Intl.Segmenter("en", { granularity: "grapheme" }).segment(rest)) {
    if (/\p{Extended_Pictographic}|\p{Regional_Indicator}/u.test(segment)) total += 2;
    else for (const letter of segment) total += single(letter.codePointAt(0) ?? 0) ? 1 : 2;
  }
  return total;
}
const single = (code: number) =>
  code <= 4351 ||
  (code >= 8192 && code <= 8205) ||
  (code >= 8208 && code <= 8223) ||
  (code >= 8242 && code <= 8247);

/** Whole sentences up to the limit. Cuts inside one only when the first is too long on its own. */
export function fit(sentences: string[], platform: Platform): string {
  const { limit, count } = PLATFORMS[platform];
  let text = "";
  for (const s of sentences) {
    // A piece that brings its own line break doesn't need a space before it.
    const next = text && !s.startsWith("\n") ? `${text} ${s}` : text + s;
    if (count(next) > limit) break;
    text = next;
  }
  if (text || !sentences[0]) return text;
  const words = sentences[0].split(" ");
  while (words.length > 1 && count(`${words.join(" ")}…`) > limit) words.pop();
  return `${words.join(" ").replace(/[,;:.]$/, "")}…`;
}
