import { readFileSync } from "node:fs";
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { clock, parseTranscript } from "../core/transcript.ts";

const read = (text: string) => parseTranscript(text).sentences.map((s) => [s.start, s.end, s.text]);

describe("formats", () => {
  it("reads SRT and joins captions into sentences", () => {
    expect(
      read(
        "1\n00:00:01,000 --> 00:00:03,000\nThis is one\nsentence.\n\n2\n00:00:03,000 --> 00:00:05,500\nThis is two.\n",
      ),
    ).toEqual([
      [1_000, 3_000, "This is one sentence."],
      [3_000, 5_500, "This is two."],
    ]);
  });

  it("reads WebVTT with a header, notes, tags and short times", () => {
    const vtt =
      "WEBVTT\nKind: captions\n\nNOTE not said\n\n00:01.000 --> 00:03.000 align:start\n<v Ann><b>Tom &amp; Ann</b> went.\n";
    expect(read(vtt)).toEqual([[1_000, 3_000, "Tom & Ann went."]]);
  });

  it("decodes each symbol once", () => {
    const vtt = "WEBVTT\n\n00:01.000 --> 00:03.000\nType &amp;lt; to get &lt;.\n";
    expect(read(vtt).map((s) => s[2])).toEqual(["Type &lt; to get <."]);
  });

  it("removes the repeats in scrolling captions", () => {
    const vtt = [
      "WEBVTT",
      "00:00.000 --> 00:02.000\nso today we",
      "00:02.000 --> 00:02.010\nso today we",
      "00:02.010 --> 00:04.000\nso today we\nbake bread.",
    ].join("\n\n");
    expect(read(vtt).map((s) => s[2])).toEqual(["so today we bake bread."]);
  });

  it("reads lines that start with a time", () => {
    expect(read("0:00 First thing.\n[1:02:05] Second thing.")).toEqual([
      [0, 3_725_000, "First thing."],
      [3_725_000, 3_725_800, "Second thing."],
    ]);
  });

  it("estimates times for plain text, and says so", () => {
    const t = parseTranscript("Meet me at 10:30 tomorrow. Bring cake.");
    expect(t.timed).toBe(false);
    expect(t.sentences.map((s) => s.text)).toEqual(["Meet me at 10:30 tomorrow.", "Bring cake."]);
  });

  it("copes with Windows line ends and a byte order mark", () => {
    expect(read("\uFEFF1\r\n00:00:00,000 --> 00:00:01,000\r\nHi there.\r\n")).toEqual([
      [0, 1_000, "Hi there."],
    ]);
  });

  it.each([
    ["  ", /empty/],
    ["00:00:01,000 --> 00:00:02,000\n[Music]\n", /no words/],
    ["00:00:05,000 --> 00:00:02,000\nHi\n", /ends before it starts/],
  ])("explains %j", (text, message) => expect(() => parseTranscript(text)).toThrow(message));
});

describe("sentences", () => {
  const one = (text: string) => read(`00:00:00,000 --> 00:00:10,000\n${text}\n`).map((s) => s[2]);

  it("doesn't stop at an abbreviation, a decimal or a word like example.com", () => {
    expect(one("Dr. Lee paid 3.50 at example.com today. Good.")).toEqual([
      "Dr. Lee paid 3.50 at example.com today.",
      "Good.",
    ]);
  });

  it("times a cut inside a caption by how far into it the cut falls", () => {
    const [first, second] = read("00:00:00,000 --> 00:00:10,000\nAbcd efgh. Abcd efgh.\n");
    expect([first?.[1], second?.[0]]).toEqual([5_000, 5_000]);
  });

  it("cuts speech without punctuation, at long pauses and at 32 words", () => {
    const words = Array.from({ length: 70 }, (_, i) => `w${i}`).join(" ");
    expect(one(words).map((s) => String(s).split(" ").length)).toEqual([32, 32, 6]);
    expect(
      read("00:00:00,000 --> 00:00:01,000\nhello\n\n00:00:09,000 --> 00:00:10,000\nagain\n"),
    ).toHaveLength(2);
  });

  it("never loses a word or puts times out of order, whatever the captions say", () => {
    const word = fc.stringMatching(/^[A-Za-z]{1,8}[.!?,]?$/);
    fc.assert(
      fc.property(
        fc.array(fc.array(word, { minLength: 1, maxLength: 9 }), { minLength: 1, maxLength: 20 }),
        (cues) => {
          // Different words in every caption, so that nothing looks like a scrolling repeat.
          const lines = cues.map((c, i) => c.map((w, j) => `q${i}x${j}${w}`).join(" "));
          const at = (n: number) => `00:00:${String(n).padStart(2, "0")},000`;
          const srt = lines.map((l, i) => `${i + 1}\n${at(i * 2)} --> ${at(i * 2 + 2)}\n${l}\n`).join("\n");
          const { sentences } = parseTranscript(srt);
          expect(sentences.map((s) => s.text).join(" ")).toBe(lines.join(" "));
          for (const [i, s] of sentences.entries()) {
            expect(s.end).toBeGreaterThanOrEqual(s.start);
            expect(s.start).toBeGreaterThanOrEqual(sentences[i - 1]?.end ?? 0);
          }
        },
      ),
    );
  });
});

it("reads the sample that ships with the app", () => {
  const { sentences, timed } = parseTranscript(
    readFileSync(new URL("../web/public/sample.srt", import.meta.url), "utf8"),
  );
  expect([sentences.length, timed]).toEqual([48, true]);
});

it("writes times the way players do", () => {
  expect([5_000, 65_999, 3_725_000].map(clock)).toEqual(["0:05", "1:05", "1:02:05"]);
});
