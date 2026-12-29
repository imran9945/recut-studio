import { readFile } from "node:fs/promises";
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type Page } from "@playwright/test";

/** The browser tests run without the real server, so its two answers are stood in for here. */
async function withModel(page: Page, model: string | null) {
  await page.route("**/api/status", (route) => route.fulfill({ json: { ai: model !== null, model } }));
  await page.goto("/");
}
const openSample = async (page: Page) => {
  await page.getByRole("button", { name: "Try it with a sample talk" }).click();
  await expect(page.getByRole("heading", { name: "The plates that cost me money" })).toBeVisible();
};

test("without a model it shows only the speaker's words, and says so", async ({ page }) => {
  await withModel(page, null);
  await openSample(page);
  await expect(page.getByRole("heading", { name: /^Clip 2/ })).toBeVisible();
  await expect(page.getByText("No AI model is connected here")).toBeVisible();
  await expect(page.getByText("Speaker's words").first()).toBeVisible();
  await expect(page.getByText(/Written by/)).toBeHidden();
});

test("clips can be moved, added and removed", async ({ page }) => {
  await withModel(page, null);
  await openSample(page);
  const clips = page.getByRole("navigation", { name: "Clips on the timeline" }).getByRole("button");
  await expect(clips).toHaveCount(5);
  await page.getByRole("button", { name: "Start one sentence later" }).click();
  await expect(page.getByLabel("Transcript").getByText("Two kilos, once you wrap it")).toBeVisible();
  await expect(page.getByRole("heading", { name: /^Clip 2/ })).toContainText("0:25");
  await page.getByRole("button", { name: "Remove clip" }).click();
  await expect(clips).toHaveCount(4);
  await page.getByRole("button", { name: /Do you know what a box/ }).click();
  await expect(clips).toHaveCount(5);
});

test("captions download with times that start at zero", async ({ page }) => {
  await withModel(page, null);
  await openSample(page);
  const [file] = await Promise.all([
    page.waitForEvent("download"),
    page.getByRole("button", { name: "Captions for tall video" }).click(),
  ]);
  expect(file.suggestedFilename()).toBe("clip-2-tall.srt");
  expect(await readFile(await file.path(), "utf8")).toMatch(
    /^1\n00:00:00,000 --> .*\nDo you know what a box\n/,
  );
});

test("marks AI drafts, points out what was never said, and can go back", async ({ page }) => {
  await withModel(page, "test-model");
  const post = "I kept 83% more after reading Forbes.";
  await page.route("**/api/drafts", (route) =>
    route.fulfill({
      json: {
        model: "test-model",
        hooks: ["What does a box weigh?"],
        posts: { x: post, linkedin: post, instagram: post, youtube: post },
      },
    }),
  );
  await openSample(page);
  await page.getByRole("button", { name: "Write drafts" }).click();
  await expect(page.getByText("Written by test-model").first()).toBeVisible();
  await expect(page.getByText("Not in the clip: 83, Forbes.")).toBeVisible();
  await page.getByRole("textbox", { name: "X", exact: true }).fill("My own words");
  await expect(page.getByText("Edited by you")).toBeVisible();
  await page.getByRole("button", { name: "Back to the speaker's words" }).click();
  await expect(page.getByText(/Written by/)).toBeHidden();
});

test("keeps the drafts when the model fails", async ({ page }) => {
  await withModel(page, "test-model");
  await page.route("**/api/drafts", (route) =>
    route.fulfill({ status: 503, json: { error: "The model took too long" } }),
  );
  await openSample(page);
  await page.getByRole("button", { name: "Write drafts" }).click();
  await expect(page.getByRole("alert")).toHaveText("The model took too long. Your drafts were not changed.");
  await expect(page.getByText("Speaker's words").first()).toBeVisible();
});

test("explains a transcript it can't read, and warns when a post is too long", async ({ page }) => {
  await withModel(page, null);
  const box = page.getByLabel("Or paste a transcript");
  await box.fill("00:00:05,000 --> 00:00:02,000\nHi");
  await page.getByRole("button", { name: "Find clips" }).click();
  await expect(page.getByRole("alert")).toContainText("ends before it starts");
  await openSample(page);
  await page.getByRole("textbox", { name: "X", exact: true }).fill("a".repeat(283));
  await expect(page.getByText("3 too many")).toBeVisible();
});

test("is accessible and fits its window", async ({ page }) => {
  await withModel(page, "test-model");
  const check = async (name: string) => {
    const { violations } = await new AxeBuilder({ page }).analyze();
    expect(
      violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`),
      name,
    ).toEqual([]);
    expect(
      await page.evaluate(() => document.documentElement.scrollWidth - innerWidth),
      name,
    ).toBeLessThanOrEqual(0);
  };
  await check("start");
  await openSample(page);
  await check("studio");
});
