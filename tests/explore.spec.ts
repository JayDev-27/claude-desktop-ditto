import { expect, test } from "@playwright/test";
import { readFileSync } from "node:fs";
import { workspace } from "./mock";

const catalog: { projects: unknown[]; examples: Record<string, string[]>; awards: unknown[] } = JSON.parse(
  readFileSync(new URL("../src/explore/three-catalog.json", import.meta.url), "utf8"),
);

test("Explore leads with the published Three.js showcase and browses its full catalog", async ({ page }) => {
  await page.route("https://meticulai.com/games/lost-marbles/", (route) =>
    route.fulfill({ contentType: "text/html", body: "<main>Lost Marbles demo</main>" }),
  );
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.setViewportSize({ width: 740, height: 520 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: /^Explore/ }).click();
  await page.getByRole("button", { name: "Hide sidebar", exact: true }).click();
  const featured = page.getByRole("region", { name: "Featured projects" });
  const open = featured.getByRole("button", { name: "Open", exact: true });
  await expect(open).toBeInViewport({ ratio: 1 });
  await expect(featured.getByRole("heading")).toHaveText("Shopify BFCM 2026");
  await expect(featured.getByText("bfcm.shopify.com")).toHaveCount(0);
  await expect(featured.locator(".three-hero-image img")).toHaveAttribute("src", /share-CULONpUG\.jpg$/);
  await expect(page.getByRole("button", { name: "Starters", exact: true })).toHaveCount(0);
  // Like Claude's Explore, arrows beside Open step through the picks.
  await expect(featured.getByRole("button", { name: /^(Next|Previous) project$/ })).toHaveCount(2);
  await page.clock.fastForward(8050);
  await expect(featured.getByRole("heading")).toHaveText("Lost Marbles");
  await open.click();
  const preview = page.getByRole("dialog", { name: "Lost Marbles" });
  await expect(preview.frameLocator("iframe").getByText("Lost Marbles demo")).toBeVisible();
  await expect(preview.getByRole("button", { name: "Close dialog" })).toBeInViewport({ ratio: 1 });
  await preview.getByRole("button", { name: "Visit project" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).links.at(-1)?.url))
    .toBe("https://meticulai.com/games/lost-marbles/");
  await page.keyboard.press("Escape");
  await expect(preview).toHaveCount(0);
  await expect(open).toBeFocused();
  await page.getByRole("button", { name: "Expand library", exact: true }).click();
  await expect(featured).toHaveCount(0);
  const showcase = page.getByRole("region", { name: "Three.js showcase" });
  await expect(showcase.getByText(catalog.projects.length + " entries", { exact: true })).toBeVisible();
  await expect(showcase.locator(".three-card")).toHaveCount(24);
  await showcase.getByRole("button", { name: "Show more" }).click();
  await expect(showcase.locator(".three-card")).toHaveCount(48);
  await showcase.getByRole("searchbox").fill("mechanical pianist");
  await expect(showcase.locator(".three-card")).toHaveCount(1);
  await expect(showcase.getByRole("button", { name: "Mechanical Pianist", exact: true })).toBeVisible();
  await showcase.getByRole("searchbox").fill("Turkish Ice Cream 3D");
  await expect(showcase.getByText("No projects match these filters.")).toBeVisible();
});

test("Three.js examples open a sandboxed live scene and Awwwards opens the credited original", async ({ page }) => {
  await page.route("https://threejs.org/examples/webgl_geometry_cube.html", (route) =>
    route.fulfill({
      contentType: "text/html",
      body: '<canvas aria-label="Example canvas"></canvas>',
    }),
  );
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "clipboard", {
      value: { writeText: async (text: string) => sessionStorage.setItem("copiedProjectUrl", text) },
    });
  });
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Chat").click();
  await page.getByRole("button", { name: /^Explore/ }).click();
  await button("Examples").click();
  const examples = page.getByRole("region", { name: "Three.js examples" });
  const total = Object.values(catalog.examples).flat().length;
  await expect(examples.getByText(total + " entries", { exact: true })).toBeVisible();
  await examples.getByRole("combobox", { name: "Example category" }).selectOption("webgl");
  await examples.getByRole("searchbox").fill("geometry cube");
  await examples.getByRole("button", { name: "Geometry Cube WebGL", exact: true }).click();
  const preview = page.getByRole("dialog", { name: "Geometry Cube" });
  await expect(preview.locator("iframe")).toHaveAttribute(
    "sandbox",
    "allow-scripts allow-same-origin allow-pointer-lock",
  );
  await expect(preview.frameLocator("iframe").getByLabel("Example canvas")).toBeVisible();
  await preview.getByRole("button", { name: "Copy link" }).click();
  await expect(preview.getByRole("status")).toHaveText("Link copied");
  expect(await page.evaluate(() => sessionStorage.getItem("copiedProjectUrl"))).toBe(
    "https://threejs.org/examples/webgl_geometry_cube.html",
  );
  await preview.getByRole("button", { name: "Stop preview" }).click();
  await expect(preview.locator("iframe")).toHaveCount(0);
  await preview.getByRole("button", { name: "Run live example" }).click();
  await expect(preview.frameLocator("iframe").getByLabel("Example canvas")).toBeVisible();
  await preview.getByRole("button", { name: "View source" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).links.at(-1)?.url))
    .toContain("/examples/webgl_geometry_cube.html");
  await preview.getByRole("button", { name: "Close dialog" }).click();
  await button("Awwwards").click();
  const awards = page.getByRole("region", { name: "Awwwards collection" });
  await expect(awards.getByText(catalog.awards.length + " entries", { exact: true })).toBeVisible();
  await expect(page.locator(".explore video")).toHaveCount(0);
  await awards.getByRole("searchbox").fill("Globe Switch");
  const globe = awards.getByRole("button", { name: /Globe Switch/ });
  await expect(globe.locator("img")).toHaveAttribute("src", /67a67c10171cc136339978_static\.jpeg$/);
  await globe.click();
  const awarded = page.getByRole("dialog", { name: "Globe Switch" });
  await expect(awarded.getByText("The Blackpepper Studio", { exact: true })).toBeVisible();
  await expect(awarded.locator("iframe")).toHaveCount(0);
  await expect(awarded.locator("video")).toHaveAttribute("controls", "");
  await expect(awarded.locator("video")).toHaveAttribute("preload", "none");
  await expect(awarded.locator("video")).toHaveAttribute("poster", /67a67c10171cc136339978_static\.jpeg$/);
  await awarded.getByRole("button", { name: "Open on Awwwards" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as any).links.at(-1)?.url))
    .toBe("https://www.awwwards.com/inspiration/globe-switch-mark-clennon");
  await awarded.getByRole("button", { name: "Try in chat" }).click();
  await expect(awarded).toHaveCount(0);
  await expect(page.getByRole("textbox", { name: "Message" })).toContainText("Globe Switch is a Three.js reference");
});

test("Explore rotates without visible playback buttons and pauses during interaction", async ({ page }) => {
  await page.clock.install();
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Chat").click();
  await page.getByRole("button", { name: /^Explore/ }).click();
  const featured = page.getByRole("region", { name: "Featured projects" });
  await expect(page.locator(".explore-window-bar")).toHaveAttribute("data-tauri-drag-region", "true");
  for (const [collection, first, second] of [
    ["Discover", "Shopify BFCM 2026", "Lost Marbles"],
    ["Examples", "Geometry Terrain", "Shaders Ocean"],
    ["Awwwards", "Globe Switch", "3D Planet Slider"],
  ]) {
    await button(collection).click();
    await expect(featured.getByRole("heading")).toHaveText(first);
    await expect(featured.getByRole("button", { name: /pause|resume/i })).toHaveCount(0);
    if (collection === "Examples") {
      const poster = featured.locator(".three-hero-image img");
      await expect(poster).toHaveAttribute("src", /example-terrain\.webp$/);
      await expect.poll(() => poster.evaluate((image: HTMLImageElement) => image.naturalWidth)).toBe(2048);
    }
    await featured.getByRole("button", { name: "Open", exact: true }).hover();
    await page.clock.fastForward(17_000);
    await expect(featured.getByRole("heading")).toHaveText(first);
    await button(collection).hover();
    await page.clock.fastForward(8050);
    await expect(featured.getByRole("heading")).toHaveText(second);
    await featured.getByRole("button", { name: "Open", exact: true }).click();
    await page.clock.fastForward(17_000);
    await expect(page.getByRole("dialog", { name: second })).toBeVisible();
    await expect(page.locator(".three-feature h2")).toHaveText(second);
    await button("Close dialog").click();
  }
  // The arrows step through the picks by hand, both ways.
  await button("Discover").click();
  await featured.getByRole("button", { name: "Next project" }).click();
  await expect(featured.getByRole("heading")).toHaveText("Lost Marbles");
  await featured.getByRole("button", { name: "Previous project" }).click();
  await expect(featured.getByRole("heading")).toHaveText("Shopify BFCM 2026");
  // "Make yours next" starts a chat from a pick's prompt, and you can switch the pick.
  const make = page.getByRole("region", { name: "Make yours next" });
  await expect(make.getByRole("textbox", { name: "Starting prompt" })).toHaveValue(
    /^Shopify BFCM 2026 is a Three\.js reference/,
  );
  await make.getByRole("button", { name: "Start from Lost Marbles" }).click();
  await expect(make.getByRole("textbox", { name: "Starting prompt" })).toHaveValue(
    /^Lost Marbles is a Three\.js reference/,
  );
  await page.emulateMedia({ reducedMotion: "reduce" });
  await button("Discover").click();
  await page.clock.fastForward(17_000);
  await expect(featured.getByRole("heading")).toHaveText("Shopify BFCM 2026");
  await make.getByRole("textbox", { name: "Starting prompt" }).fill("Make a tiny marble run");
  await make.getByRole("button", { name: "Try in chat" }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toContainText("Make a tiny marble run");
});

test("Explore follows Claude's layout: a peeking carousel, a collection mosaic, then a featured panel", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: /^Explore/ }).click();
  // Like the top of Claude's Explore, the slides before and after peek in at the sides, and the
  // next titles fade out beside the current one.
  const hero = await page.locator(".three-feature .three-hero-image").boundingBox();
  const peeks = page.locator(".three-peeks > .three-media");
  await expect(peeks).toHaveCount(2);
  expect((await peeks.first().boundingBox())!.x + (await peeks.first().boundingBox())!.width).toBeLessThan(hero!.x);
  expect((await peeks.last().boundingBox())!.x).toBeGreaterThan(hero!.x + hero!.width);
  await expect(page.locator(".three-feature .three-upcoming")).toContainText("Lost Marbles");
  // Then "Make yours next", then the "Things to play with" shelf: its name and arrows on top, a picture
  // with a caption and Open, and the next one peeking in at the right edge.
  const make = await page.getByRole("region", { name: "Make yours next" }).boundingBox();
  expect(make!.y).toBeGreaterThan(hero!.y + hero!.height);
  const shelf = page.getByRole("region", { name: "Things to play with" });
  expect((await shelf.boundingBox())!.y).toBeGreaterThan(make!.y);
  await shelf.scrollIntoViewIfNeeded();
  const [first, next] = [
    await shelf.locator(".three-shelf-item").first().boundingBox(),
    await shelf.locator(".three-shelf-next").boundingBox(),
  ];
  expect(next!.x).toBeGreaterThan(first!.x + first!.width);
  const nextTitle = await shelf.locator(".three-shelf-next h3").innerText();
  await shelf.getByRole("button", { name: "Scroll shelf on" }).click();
  await expect(shelf.locator(".three-shelf-item").first().locator("h3")).toHaveText(nextTitle);
  const mosaic = page.getByRole("region", { name: "Places you can step into" });
  await expect(mosaic.getByText("Collection", { exact: true })).toBeVisible();
  await expect(mosaic.locator(".three-mosaic-tile")).toHaveCount(5);
  // A side tile moves to the middle; Open previews the middle one.
  const side = mosaic.getByRole("button", { name: /^Show / }).first();
  const title = (await side.getAttribute("aria-label"))!.replace(/^Show /, "");
  await side.click();
  await expect(mosaic.locator(".three-mosaic-caption strong")).toHaveText(title);
  await mosaic.getByRole("button", { name: "Open", exact: true }).click();
  await expect(page.getByRole("dialog", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  // Further down, Claude's featured panel: the words and buttons beside the picture.
  const spotlight = page.getByRole("region", { name: "Featured project", exact: true });
  await spotlight.scrollIntoViewIfNeeded();
  const words = await spotlight.locator(".three-spotlight-words").boundingBox();
  const picture = await spotlight.locator(".three-spotlight-image").boundingBox();
  expect(words!.x + words!.width).toBeLessThanOrEqual(picture!.x);
  // "Make your own" starts a chat from that project.
  await spotlight.getByRole("button", { name: "Make your own" }).click();
  await expect(page.getByRole("textbox", { name: "Message" })).toContainText("is a Three.js reference");
});

test("existing versions and old drafts stay editable and export from Artifacts", async ({ page }) => {
  await page.addInitScript(() => {
    if (localStorage.getItem("workspace")) return;
    localStorage.setItem(
      "workspace",
      JSON.stringify({
        version: 1,
        mode: "chat",
        settings: {},
        exploreVersions: [
          {
            id: "personal-notes",
            starterId: "field-notes",
            title: "River walk",
            content: "# Field Notes\n\n## Observations\n\n- Reeds near the bridge",
            updated: 10,
          },
        ],
        exploreDrafts: { "weekly-reset": "# Weekly Reset\n\n- [ ] Check my notes." },
      }),
    );
  });
  await workspace(page);
  const button = (name: string) => page.getByRole("button", { name, exact: true });
  await button("Your library").click();
  const library = page.getByRole("region", { name: "My Explore versions" });
  await library.getByRole("button", { name: "Open River walk", exact: true }).click();
  const reader = page.getByRole("article", { name: "River walk" });
  await reader.getByRole("textbox", { name: "New observation" }).fill("White lilies near the old bridge");
  await button("Add observation").click();
  await button("Save file").click();
  await expect.poll(() => page.evaluate(() => (window as any).saveDialogs)).toContain("River walk.md");
  expect(await page.evaluate(() => (window as any).exportedText)).toContain("White lilies near the old bridge");
  await button("Back to artifacts").click();
  await expect(library.getByRole("button", { name: "Open River walk", exact: true })).toBeFocused();

  await library.getByRole("button", { name: "Open Weekly Reset", exact: true }).click();
  await page.getByRole("checkbox", { name: "Check my notes." }).check();
  await button("Duplicate").click();
  await expect(page.getByRole("article", { name: "Weekly Reset copy" })).toBeVisible();
  await button("Rename").click();
  await page.getByRole("textbox", { name: "Version name" }).fill("Friday Reset");
  await button("Save name").click();
  await button("Back to artifacts").click();
  await expect(library.getByRole("button", { name: "Open Friday Reset", exact: true })).toBeVisible();

  await page.reload();
  await button("Your library").click();
  await expect(library.getByRole("button", { name: "Open Weekly Reset", exact: true })).toHaveCount(1);
  await library.getByRole("button", { name: "Open Friday Reset", exact: true }).click();
  await expect(page.getByRole("checkbox", { name: "Check my notes." })).toBeChecked();
  await button("Remove").click();
  await button("Remove version").click();
  await expect(library.getByRole("button", { name: "Open Friday Reset", exact: true })).toHaveCount(0);
  await expect(library.getByRole("button", { name: "Open Weekly Reset", exact: true })).toBeVisible();
});

test("Explore has Claude's three-card collection row and an \"I'm in the mood for\" grid", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: /^Explore/ }).click();
  // A row of three cards, the middle one wider, each with its maker under the words.
  const row = page.getByRole("region", { name: "Learning about the world around us" });
  await row.scrollIntoViewIfNeeded();
  await expect(row.getByText("Collection", { exact: true })).toBeVisible();
  const cards = row.locator(".three-row-card");
  await expect(cards).toHaveCount(3);
  const [left, middle, right] = [
    await cards.nth(0).boundingBox(),
    await cards.nth(1).boundingBox(),
    await cards.nth(2).boundingBox(),
  ];
  expect(middle!.width).toBeGreaterThan(left!.width * 1.3);
  expect(left!.y).toBe(right!.y);
  await expect(cards.nth(0).locator(".three-row-by")).toBeVisible();
  const title = (await cards.nth(0).getAttribute("aria-label"))!.replace(/^Preview /, "");
  await cards.nth(0).click();
  await expect(page.getByRole("dialog", { name: title })).toBeVisible();
  await page.getByRole("button", { name: "Close dialog" }).click();
  // The mood grid: a tall card beside two short ones; choosing a mood changes them.
  const mood = page.getByRole("region", { name: "I'm in the mood for" });
  await mood.scrollIntoViewIfNeeded();
  await expect(mood.getByRole("combobox", { name: "Mood" })).toHaveValue("anything");
  await expect(mood.locator(".three-mood-card")).toHaveCount(3);
  const tall = await mood.locator(".three-mood-card.tall").boundingBox();
  const short = await mood.locator(".three-mood-card:not(.tall)").first().boundingBox();
  expect(tall!.height).toBeGreaterThan(short!.height * 1.8);
  await expect(mood.locator(".three-mood-pick")).toHaveCSS("color", "rgb(217, 119, 87)");
  await mood.getByRole("combobox", { name: "Mood" }).selectOption("playing");
  await expect(mood.getByRole("heading", { name: "Games" })).toBeVisible();
});
