import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { captions, ffmpegCommand, TALL, toSrt, WIDE } from "../core/captions.ts";
import { duration, rate, suggest } from "../core/clips.ts";
import { parseTranscript, type Sentence } from "../core/transcript.ts";

const talk = (...texts: string[]): Sentence[] =>
  texts.map((text, i) => ({ text, start: i * 10_000, end: (i + 1) * 10_000 }));
const reasons = (...texts: string[]) => rate(talk(...texts), { from: 0, to: texts.length - 1 }).reasons;

describe("suggestions", () => {
  it("say why, and mark down a clip that starts in the middle of a thought", () => {
    expect(reasons("Do you know what it weighs?", "Two kilos.")).toEqual([
      "Opens with a question",
      "Talks to the viewer",
      "Ends on a short line",
    ]);
    expect(reasons("And that is why we left.")).toContain("Starts in the middle of a thought");
    expect(reasons("We left.", "But then")).toEqual(
      expect.arrayContaining(["Ends as a new thought starts", "Stops before the thought ends"]),
    );
  });

  it("prefer the part that opens with a question", () => {
    const sentences = talk(
      "We had some tea.",
      "It was fine.",
      "Why do most shops fail in their first year?",
      "Because nobody checks what a sale costs.",
      "It rained.",
    );
    const [best] = suggest({ sentences, timed: true }, 1, { min: 15_000, max: 25_000 });
    expect(best).toMatchObject({ from: 2, to: 3 });
  });

  it("fit the length, never overlap and keep the order, for any talk", () => {
    const sentence = fc.record({
      text: fc.constantFrom(
        "Why do you ask?",
        "But I was wrong.",
        "It cost 40 pounds.",
        "Fine.",
        "and then we",
      ),
      length: fc.integer({ min: 500, max: 20_000 }),
    });
    fc.assert(
      fc.property(fc.array(sentence, { maxLength: 40 }), (parts) => {
        let at = 0;
        const sentences = parts.map((p) => ({ text: p.text, start: at, end: (at += p.length) }));
        const clips = suggest({ sentences, timed: true });
        expect(clips.length).toBeLessThanOrEqual(5);
        clips.forEach((c, i) => {
          expect(duration(sentences, c)).toBeGreaterThanOrEqual(15_000);
          expect(duration(sentences, c)).toBeLessThanOrEqual(60_000);
          expect(c.from).toBeGreaterThan(clips[i - 1]?.to ?? -1);
        });
      }),
    );
  });

  it("are empty when the talk is too short", () => {
    expect(suggest({ sentences: [{ text: "Hi.", start: 0, end: 900 }], timed: true })).toEqual([]);
  });
});

describe("captions", () => {
  const { sentences } = parseTranscript(
    readFileSync(new URL("../web/public/sample.srt", import.meta.url), "utf8"),
  );
  const clip = { from: 8, to: 20 };

  it.each([
    ["tall", TALL],
    ["wide", WIDE],
  ])("%s ones start at zero, fit their lines, and can be read back", (_, style) => {
    const list = captions(sentences, clip, style);
    expect(list[0]?.start).toBe(0);
    for (const [i, c] of list.entries()) {
      expect(c.lines.length).toBeLessThanOrEqual(style.lines);
      for (const line of c.lines) expect(line.length).toBeLessThanOrEqual(style.line);
      expect(c.end).toBeGreaterThan(c.start);
      expect(c.start).toBeGreaterThanOrEqual(list[i - 1]?.end ?? 0);
    }
    const back = parseTranscript(toSrt(list))
      .sentences.map((s) => s.text)
      .join(" ");
    expect(back).toBe(
      sentences
        .slice(clip.from, clip.to + 1)
        .map((s) => s.text)
        .join(" "),
    );
  });

  it("writes standard SRT", () => {
    const srt = toSrt(
      captions([{ text: "Hello there.", start: 61_000, end: 62_500 }], { from: 0, to: 0 }, WIDE),
    );
    expect(srt).toBe("1\n00:00:00,000 --> 00:00:01,500\nHello there.\n");
  });

  it("gives the cut in seconds", () => {
    expect(ffmpegCommand(talk("A.", "B."), { from: 1, to: 1 }, "clip-1")).toContain(
      "-ss 10.000 -to 20.000 -i input.mp4",
    );
  });
});
