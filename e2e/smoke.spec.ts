import { expect, test, type Engine } from "./fixtures/actors";

for (const engine of ["chromium", "firefox", "webkit"] as Engine[]) {
  test(`home page loads in ${engine}`, async ({ spawnActor }) => {
    const { page } = await spawnActor({ name: engine, engine, device: "Desktop Chrome" });
    await page.goto("/");
    await expect(page.getByRole("heading", { name: "Group Maker" })).toBeVisible();
    await expect(page.getByRole("link", { name: /Host a session/ })).toBeVisible();
  });
}
