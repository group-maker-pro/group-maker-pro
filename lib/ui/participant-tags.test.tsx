import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";

import type { JoinedParticipant } from "@/lib/types";
import { GroupTally, ParticipantTags } from "./participant-tags";

const person = (name: string, attributes: JoinedParticipant["attributes"]): JoinedParticipant => ({
  id: name.toLowerCase(),
  name,
  attributes,
});

const tags = (p: JoinedParticipant) => renderToStaticMarkup(<ParticipantTags person={p} />);
const tally = (members: JoinedParticipant[]) => renderToStaticMarkup(<GroupTally members={members} />);

describe("ParticipantTags", () => {
  it("shows the gender letter", () => {
    expect(tags(person("Ana", { gender: "F" }))).toContain("tag-gender-F");
    expect(tags(person("Ben", { gender: "M" }))).toContain("tag-gender-M");
    expect(tags(person("Eve", { gender: "Other" }))).toContain("tag-gender-Other");
  });

  it("fills the meter to the extroversion level", () => {
    const on = (level: 1 | 2 | 3 | 4 | 5) =>
      (tags(person("X", { extroversion: level })).match(/class="on"/g) ?? []).length;

    expect(on(1)).toBe(1);
    expect(on(3)).toBe(3);
    expect(on(5)).toBe(5);
  });

  it("labels the meter for screen readers", () => {
    expect(tags(person("X", { extroversion: 4 }))).toContain('aria-label="Extroversion 4 of 5"');
  });

  // The subtle case: every attribute is optional, so a skipped question must
  // produce visible text. A blank would look identical to a rendering bug, and
  // the host needs to know the answer is genuinely missing.
  it("says so when an answer is missing rather than rendering blank", () => {
    const noGender = tags(person("Gia", { extroversion: 2 }));
    expect(noGender).toContain("no gender");

    const noExtroversion = tags(person("Finn", { gender: "M" }));
    expect(noExtroversion).toContain("no answer");

    const nothing = tags(person("Hal", {}));
    expect(nothing).toContain("no gender");
    expect(nothing).toContain("no answer");
    expect(nothing).not.toContain("class=\"on\"");
  });
});

describe("GroupTally", () => {
  it("counts people and genders", () => {
    const html = tally([
      person("Ana", { gender: "F" }),
      person("Cara", { gender: "F" }),
      person("Ben", { gender: "M" }),
    ]);
    expect(html).toContain("3 people");
    expect(html).toContain("2F");
    expect(html).toContain("1M");
  });

  it("uses the singular for one person", () => {
    expect(tally([person("Ana", { gender: "F" })])).toContain("1 person");
  });

  it("averages extroversion over only those who answered", () => {
    // 1 and 4 answered -> 2.5; the third must not count as a zero.
    const html = tally([
      person("Ana", { extroversion: 1 }),
      person("Ben", { extroversion: 4 }),
      person("Hal", {}),
    ]);
    expect(html).toContain("extroversion avg 2.5");
  });

  it("omits the average when nobody answered", () => {
    expect(tally([person("Hal", {}), person("Gia", {})])).not.toContain("extroversion avg");
  });

  it("reports how many skipped the gender question", () => {
    const html = tally([person("Ana", { gender: "F" }), person("Hal", {})]);
    expect(html).toContain("1 not said");
  });
});
