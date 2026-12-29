import { describe, expect, it } from "vitest";
import { aiDrafts, inventions, rulesDrafts } from "../core/drafts.ts";
import { countForX, fit, PLATFORMS } from "../core/platforms.ts";
import type { Sentence } from "../core/transcript.ts";

const talk = (...texts: string[]): Sentence[] => texts.map((text, i) => ({ text, start: i, end: i + 1 }));

describe("counting for X", () => {
  it.each([
    ["hello", 5],
    ["héllo", 5],
    ["see https://example.com/a/very/long/address?x=1 ok", 4 + 23 + 3],
    ["日本", 4],
    ["👍", 2],
    ["👩‍👩‍👧‍👦", 2],
    ["🇵🇰", 2],
    ["“quoted” – yes", 14],
    ["…", 2],
  ])("%s is %i", (text, expected) => expect(countForX(text)).toBe(expected));
});

describe("fit", () => {
  it("keeps whole sentences and stays within the limit", () => {
    const s = "This sentence has forty letters in it ok.";
    const text = fit(Array(10).fill(s), "x");
    expect(text.endsWith("ok.")).toBe(true);
    expect(countForX(text)).toBeLessThanOrEqual(280);
    expect(countForX(`${text} ${s}`)).toBeGreaterThan(280);
  });

  it("shortens one sentence that is too long by itself", () => {
    const text = fit([`${"word ".repeat(60)}end.`], "youtube");
    expect(PLATFORMS.youtube.count(text)).toBeLessThanOrEqual(100);
    expect(text.endsWith("word…")).toBe(true);
  });
});

describe("drafts without an AI", () => {
  const said = ["We sell plates.", "Do you know what a box weighs?", "Two kilos.", "It cost me 6 pounds."];
  const { hooks, posts } = rulesDrafts(talk(...said), { from: 0, to: 3 });

  it("contain only sentences that were said, and say so", () => {
    for (const draft of [...hooks, ...Object.values(posts)]) {
      expect(draft).toMatchObject({ origin: { by: "rules" }, invented: [] });
      let rest = draft.text.replace(/\s+/g, " ");
      for (const s of said) rest = rest.replace(s, "");
      expect(rest.trim()).toBe("");
    }
  });

  it("open with the question", () => expect(hooks[0]?.text).toBe("Do you know what a box weighs?"));
  it("break LinkedIn posts into paragraphs", () => {
    expect(posts.linkedin.text).toBe(
      "We sell plates. Do you know what a box weighs?\n\nTwo kilos. It cost me 6 pounds.",
    );
  });
});

describe("inventions", () => {
  const source =
    "I sold plates for twenty six pounds, about a third fewer. My sister Sana helped. Orders: 1,200.";

  it.each([
    ["Plates for £26, and 1200 orders.", []],
    ["Sales grew 300% after that.", ["300"]],
    ["My sister Sana's idea worked, says Forbes.", ["Forbes"]],
    ["I'm glad. We sold it. Then I'd stop.", []],
    ["Read this #shop #Top10", []],
    ["It took 20 days", []],
  ])("%s", (draft, expected) => expect(inventions(draft, source)).toEqual(expected));

  it("are attached to AI drafts together with the model's name", () => {
    const post = "Sold for £26.";
    const reply = {
      model: "test-1",
      hooks: ["90% of sellers guess."],
      posts: { x: post, linkedin: post, instagram: post, youtube: post },
    };
    const { hooks, posts } = aiDrafts(reply, source);
    expect(hooks[0]).toEqual({
      text: "90% of sellers guess.",
      origin: { by: "ai", model: "test-1" },
      invented: ["90"],
    });
    expect(posts.x.invented).toEqual([]);
  });

  it("don't count a name you gave as the audience", () => {
    const reply = {
      model: "m",
      hooks: ["Advice for Etsy sellers"],
      posts: { x: "a", linkedin: "a", instagram: "a", youtube: "a" },
    };
    expect(aiDrafts(reply, source, "Etsy sellers").hooks[0]?.invented).toEqual([]);
  });
});
