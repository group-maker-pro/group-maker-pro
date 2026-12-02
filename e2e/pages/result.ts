import { expect, type Locator, type Page } from "@playwright/test";
import { LIVE_TIMEOUT } from "../env";

export class ResultPage {
  constructor(readonly page: Page) {}

  async expectOnResult(code: string): Promise<void> {
    await expect(this.page).toHaveURL(new RegExp(`/result/${code}$`));
  }

  async expectWaiting(): Promise<void> {
    await expect(this.page.getByRole("heading", { name: "You're in!" })).toBeVisible();
  }

  get group(): Locator {
    return this.page.getByRole("status").getByText(/^Group \d+$/);
  }

  /** Waits for a group to be shown and returns its number. */
  async groupNumber(timeout = LIVE_TIMEOUT): Promise<number> {
    await expect(this.group).toBeVisible({ timeout });
    return Number((await this.group.textContent())!.replace("Group ", ""));
  }

  /** Waits until the page shows exactly `n`. */
  async expectGroup(n: number, timeout = LIVE_TIMEOUT): Promise<void> {
    await expect(this.group).toHaveText(`Group ${n}`, { timeout });
  }
}
