/** Single-actor checks. Fast and independent, so they run in parallel. */
import { expect, test } from "./fixtures/actors";
import { HostPage } from "./pages/host";
import { JoinPage } from "./pages/join";
import { ResultPage } from "./pages/result";

test.describe("host setup form", () => {
  test("the browser blocks an out-of-range or empty group size", async ({ spawnActor }) => {
    const { page } = await spawnActor({ name: "host", engine: "chromium", device: "Desktop Chrome" });
    await page.goto("/host");
    const size = page.getByLabel("People per group");
    for (const value of ["0", "51", ""]) {
      await size.fill(value);
      await page.getByRole("button", { name: "Create session" }).click();
      await expect(page).toHaveURL(/\/host$/);
      expect(await size.evaluate((el: HTMLInputElement) => el.validity.valid)).toBe(false);
    }
  });

  test("the server rejects a bad group size even when browser checks are bypassed", async ({ spawnActor }) => {
    const { page } = await spawnActor({ name: "host", engine: "firefox", device: "Desktop Firefox" });
    await page.goto("/host");
    const size = page.getByLabel("People per group");
    await size.evaluate((el) => ["min", "max", "required"].forEach((a) => el.removeAttribute(a)));
    await size.fill("51");
    await page.getByRole("button", { name: "Create session" }).click();
    await expect(page.getByText("Group size must be a whole number from 2 to 50")).toBeVisible();
    await expect(page).toHaveURL(/\/host$/);
  });
});

test("joining without JavaScript: an invalid answer comes back with an error, not a hang", async ({ spawnActor }) => {
  const host = await spawnActor({ name: "host", engine: "chromium", device: "Desktop Chrome" });
  const code = await new HostPage(host.page).create({ groupSize: 3, balanceBy: ["gender"] });

  const phone = await spawnActor({ name: "no-js", engine: "chromium", device: "Pixel 7", javaScriptEnabled: false });
  const join = new JoinPage(phone.page);
  await join.goto(code);
  await join.answer({ age: "5" });
  expect(await join.browserAccepts("age")).toBe(false); // first line of defence: the browser
  await join.bypassBrowserValidation();
  await join.submit();
  await expect(join.fieldError("age")).toHaveText(/whole number from 10 to 120/, { timeout: 5_000 });
});

test("'Create groups' is disabled until someone joins", async ({ spawnActor }) => {
  const host = await spawnActor({ name: "host", engine: "webkit", device: "Desktop Safari" });
  const hostPage = new HostPage(host.page);
  await hostPage.create({ groupSize: 3, balanceBy: [] });
  await hostPage.expectCount(0);
  await expect(hostPage.groupButton).toBeDisabled();
});

test("the result page without a participant cookie sends you to join", async ({ spawnActor }) => {
  const host = await spawnActor({ name: "host", engine: "chromium", device: "Desktop Chrome" });
  const code = await new HostPage(host.page).create({ groupSize: 3, balanceBy: [] });

  const stranger = await spawnActor({ name: "stranger", engine: "webkit", device: "iPhone 15" });
  await stranger.page.goto(`/result/${code}`);
  await expect(stranger.page).toHaveURL(new RegExp(`/join/${code}$`));
});

test("dark mode screenshots of host and result (for manual review)", async ({ spawnActor }, testInfo) => {
  const host = await spawnActor({ name: "host", engine: "chromium", device: "Desktop Chrome", colorScheme: "dark" });
  const hostPage = new HostPage(host.page);
  const code = await hostPage.create({ groupSize: 2, balanceBy: [] });

  const phone = await spawnActor({ name: "phone", engine: "webkit", device: "iPhone 15", colorScheme: "dark" });
  const join = new JoinPage(phone.page);
  await join.goto(code);
  await join.submit();
  await hostPage.expectCount(1);
  await hostPage.createGroups();
  await new ResultPage(phone.page).groupNumber();

  await testInfo.attach("host-dark.png", { body: await host.page.screenshot({ fullPage: true }), contentType: "image/png" });
  await testInfo.attach("result-dark.png", { body: await phone.page.screenshot(), contentType: "image/png" });
});
