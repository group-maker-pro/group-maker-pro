import { expect, type Locator, type Page } from "@playwright/test";
import type { AttributeKey } from "../../lib/domain/participant";
import { LIVE_TIMEOUT } from "../env";

export class HostPage {
  constructor(readonly page: Page) {}

  /** Creates a session from /host and returns its code. */
  async create({ groupSize, balanceBy }: { groupSize: number; balanceBy: AttributeKey[] }): Promise<string> {
    await this.page.goto("/host");
    await this.page.getByLabel("People per group").fill(String(groupSize));
    for (const box of await this.page.locator('input[name="balanceBy"]').all()) {
      const key = (await box.getAttribute("value")) as AttributeKey;
      await box.setChecked(balanceBy.includes(key));
    }
    await this.page.getByRole("button", { name: "Create session" }).click();
    await this.page.waitForURL(/\/host\/[A-Z2-9]{6}$/);
    return this.page.url().split("/").pop()!;
  }

  get qr(): Locator {
    return this.page.locator(".qr svg");
  }

  async joinUrl(): Promise<string> {
    return (await this.page.locator('a[href*="/join/"]').getAttribute("href"))!;
  }

  get liveCount(): Locator {
    return this.page.getByRole("status", { name: "Participants joined" }).locator(".big-number");
  }

  async expectCount(n: number): Promise<void> {
    await expect(this.liveCount).toHaveText(String(n), { timeout: LIVE_TIMEOUT });
  }

  get groupButton(): Locator {
    return this.page.getByRole("button", { name: /Create groups|Re-shuffle groups/ });
  }

  /**
   * Presses "Create groups" (or "Re-shuffle groups") and waits for the server action's
   * own response. Waiting for the confirmation text alone is not enough: after the first
   * run it is already on screen, so a re-shuffle would return before the server finished.
   */
  async createGroups(): Promise<number> {
    const actionDone = this.page.waitForResponse(
      (r) => r.request().method() === "POST" && new URL(r.url()).pathname.startsWith("/host/"),
    );
    await this.groupButton.click();
    await actionDone;
    const done = this.page.getByText(/^Created \d+ groups\.$/);
    await expect(done).toBeVisible({ timeout: LIVE_TIMEOUT });
    return Number((await done.textContent())!.match(/\d+/)![0]);
  }
}
