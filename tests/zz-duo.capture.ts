import { test } from "@playwright/test";
import { workspace } from "./mock";
const out = (n: string) => "/private/tmp/claude-501/s/012391291525/scratchpad/duo/" + n;
test("capture", async ({ page }) => {
  page.on("console", (m) => m.type() === "error" && console.log("console:", m.text()));
  page.on("pageerror", (e) => console.log("pageerror:", e.message));
  await page.setViewportSize({ width: 1440, height: 900 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Companion", exact: true }).click();
  await page.screenshot({ path: out("1-welcome.png") });
  await page.getByRole("radio", { name: "ember" }).click();
  await page.getByRole("button", { name: /^Start with/ }).click();
  await page.waitForTimeout(1500);
  await page.screenshot({ path: out("2-feed.png") });
  await page.evaluate(() => {
    (window as any).duoReply = (last: string) =>
      last.startsWith("[approved]")
        ? "Sent."
        : 'I can draft that reply to Ada now.\n<duo-ask action="email" app="Gmail" to="ada@example.com" title="Reply to Ada">Hi Ada, Friday works. See you then.</duo-ask>\n<duo-task title="Prepare Friday agenda">Three bullet points for the sync.</duo-task>';
  });
  await page.getByRole("textbox", { name: /Message/ }).fill("Reply to Ada about Friday");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out("3-approval.png") });
  await page.getByRole("button", { name: /^Tasks/ }).click();
  await page.waitForTimeout(300);
  await page.locator(".duo-task").first().click();
  await page.screenshot({ path: out("4-tasks.png") });
  await page.getByRole("button", { name: "Profile" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("5-profile.png") });
  await page.getByRole("button", { name: "Activity" }).click();
  await page.waitForTimeout(400);
  await page.screenshot({ path: out("6-activity.png") });
  await page.getByRole("button", { name: /^Call / }).click();
  await page.waitForTimeout(600);
  await page.screenshot({ path: out("7-call.png") });
});
test("capture light and narrow", async ({ page }) => {
  await page.emulateMedia({ colorScheme: "light" });
  await page.setViewportSize({ width: 1280, height: 820 });
  await workspace(page);
  await page.getByRole("button", { name: "Chat", exact: true }).click();
  await page.getByRole("button", { name: "Companion", exact: true }).click();
  await page.getByRole("radio", { name: "Off" }).click();
  await page.getByRole("button", { name: /^Start with/ }).click();
  await page.evaluate(() => {
    (window as any).duoReply = () =>
      '## Today\n\n- **Ship the Windows build**: CI is green.\n- Reply to Ada before 3 pm.\n<duo-task title="Draft release notes" important="yes">v0.2 goes out Friday.</duo-task>';
  });
  await page.getByRole("textbox", { name: /Message/ }).fill("What should I focus on?");
  await page.keyboard.press("Enter");
  await page.waitForTimeout(1200);
  await page.screenshot({ path: out("8-light.png") });
  await page.setViewportSize({ width: 760, height: 820 });
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("9-narrow.png") });
  await page.getByRole("combobox", { name: "Show" }).selectOption("tasks");
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("10-narrow-tasks.png") });
  await page.getByRole("button", { name: "Profile" }).click();
  await page.waitForTimeout(300);
  await page.screenshot({ path: out("11-narrow-profile.png") });
});
