import type { Locator, Page } from "@playwright/test";
import type { AttributeKey } from "../../lib/domain/participant";

/** Answers as a person would type/tap them. Choice values use the option's value (e.g. "F", "3"). */
export type Answers = Partial<Record<AttributeKey, string>>;

const CHOICE_KEYS: ReadonlySet<AttributeKey> = new Set(["gender", "extroversion", "yearLevel"]);

export class JoinPage {
  constructor(readonly page: Page) {}

  async goto(code: string): Promise<void> {
    await this.page.goto(`/join/${code}`);
  }

  async answer(answers: Answers): Promise<void> {
    for (const [key, value] of Object.entries(answers) as [AttributeKey, string][]) {
      if (CHOICE_KEYS.has(key)) await this.input(key, value).check();
      else await this.input(key).fill(value);
    }
  }

  input(key: AttributeKey, value?: string): Locator {
    return this.page.locator(value === undefined ? `input[name="${key}"]` : `input[name="${key}"][value="${value}"]`);
  }

  async submit(): Promise<void> {
    await this.page.getByRole("button", { name: "Join" }).click();
  }

  /** Whether the browser's own constraint validation accepts this field (min/max/required). */
  async browserAccepts(key: AttributeKey): Promise<boolean> {
    return this.input(key).first().evaluate((el: HTMLInputElement) => el.validity.valid);
  }

  /**
   * Turns off the browser's constraint validation so the submit reaches the server,
   * which is how server-side validation gets exercised (old browsers, tampered requests).
   */
  async bypassBrowserValidation(): Promise<void> {
    await this.page.locator("form").evaluate((form: HTMLFormElement) => {
      form.noValidate = true;
    });
  }

  /** The inline error shown next to one question. */
  fieldError(key: AttributeKey): Locator {
    return this.page.locator(`fieldset:has(input[name="${key}"]) .error, label:has(input[name="${key}"]) .error`);
  }

  get formMessage(): Locator {
    return this.page.locator("form > p.error");
  }
}
