/**
 * One event, acted out by 13 browser instances that each do something different,
 * plus a crowd of 20 joining at the same moment. Actors in a phase run together
 * (Promise.all), so the server sees real overlapping traffic.
 *
 *   A1  host            Chromium desktop   creates, watches live count, groups, re-shuffles
 *   A2  full answerer   WebKit iPhone 15   answers every question
 *   A3  skipper         Firefox Pixel 7    answers nothing
 *   A4  fixer           Chromium Galaxy    invalid age: browser blocks it, then the server; fixes it;
 *                                          the other answers must survive the server's error
 *   A5  no-JS phone     Chromium, JS off   joins before hydration; sees group after reload
 *   A6  reloader        WebKit iPad Mini   reloads, reopens the QR link; counted once
 *   A7  flaky network   Firefox Pixel 7    offline while groups are made, then back
 *   A8  would-be host   Chromium desktop   opens the host page without the host cookie
 *   A9  typo            WebKit iPhone SE   mistyped / malformed codes
 *   A10 late joiner     Firefox desktop    arrives after grouping
 *   A11 second host     Firefox desktop    runs session B at the same time
 *   A12 session-B guest WebKit iPhone 15   joins B; must not leak into A
 *   A13 shuffle watcher Chromium Pixel 7   keeps the result open through a re-shuffle
 *   C1–C20 crowd        Chromium           join simultaneously
 */
import type { GroupingRecord } from "../lib/domain/grouping-record";
import { expect, test, type Actor } from "./fixtures/actors";
import { groupOf, readSession } from "./fixtures/session-files";
import { HostPage } from "./pages/host";
import { JoinPage, type Answers } from "./pages/join";
import { ResultPage } from "./pages/result";

const CROWD_SIZE = 20;

/** Joins with `answers` and waits to land on the result page. */
async function joinAs(actor: Actor, code: string, answers: Answers): Promise<void> {
  const join = new JoinPage(actor.page);
  await join.goto(code);
  await join.answer(answers);
  await join.submit();
  await new ResultPage(actor.page).expectOnResult(code);
}

const spread = (xs: number[]) => Math.max(...xs) - Math.min(...xs);

/** Every phone shows the group the stored grouping says it is in. */
async function expectPhonesMatch(phones: Actor[], code: string, record: GroupingRecord, reloadFirst: Set<Actor>) {
  await Promise.all(
    phones.map(async (phone) => {
      const id = await phone.participantId(code);
      expect(id, `${phone.name} has no participant cookie`).toBeTruthy();
      const expected = groupOf(record, id!);
      expect(expected, `${phone.name} is not in the stored grouping`).toBeDefined();
      if (reloadFirst.has(phone)) await phone.page.reload();
      await new ResultPage(phone.page).expectGroup(expected!);
    }),
  );
}

test("event day: 13 actors and a crowd of 20, all at once", async ({ spawnActor }) => {
  test.setTimeout(120_000);

  // ---- The cast -----------------------------------------------------------------
  const [host, full, skipper, fixer, noJs, reloader, flaky, wouldBeHost, typo, late, hostB, guestB, watcher] =
    await Promise.all([
      spawnActor({ name: "A1 host", engine: "chromium", device: "Desktop Chrome" }),
      spawnActor({ name: "A2 full answerer", engine: "webkit", device: "iPhone 15" }),
      spawnActor({ name: "A3 skipper", engine: "firefox", device: "Pixel 7" }),
      spawnActor({ name: "A4 fixer", engine: "chromium", device: "Galaxy S9+" }),
      spawnActor({ name: "A5 no-js", engine: "chromium", device: "Pixel 7", javaScriptEnabled: false }),
      spawnActor({ name: "A6 reloader", engine: "webkit", device: "iPad Mini" }),
      spawnActor({ name: "A7 flaky network", engine: "firefox", device: "Pixel 7" }),
      spawnActor({ name: "A8 would-be host", engine: "chromium", device: "Desktop Chrome" }),
      spawnActor({ name: "A9 typo", engine: "webkit", device: "iPhone SE" }),
      spawnActor({ name: "A10 late joiner", engine: "firefox", device: "Desktop Firefox" }),
      spawnActor({ name: "A11 second host", engine: "firefox", device: "Desktop Firefox" }),
      spawnActor({ name: "A12 session-B guest", engine: "webkit", device: "iPhone 15" }),
      spawnActor({ name: "A13 shuffle watcher", engine: "chromium", device: "Pixel 7" }),
    ]);
  const crowd = await Promise.all(
    Array.from({ length: CROWD_SIZE }, (_, i) =>
      spawnActor({ name: `C${i + 1}`, engine: "chromium", device: "Pixel 7", trace: false }),
    ),
  );
  const hostPage = new HostPage(host.page);
  const hostBPage = new HostPage(hostB.page);

  // ---- Phase 1: two hosts open two sessions ---------------------------------------
  const [code, codeB] = await Promise.all([
    hostPage.create({ groupSize: 3, balanceBy: ["gender"] }),
    hostBPage.create({ groupSize: 2, balanceBy: ["gender"] }),
  ]);
  expect(code).not.toBe(codeB);
  await expect(hostPage.qr).toBeVisible();
  expect(await hostPage.joinUrl()).toMatch(new RegExp(`/join/${code}$`));
  await hostPage.expectCount(0);

  // ---- Phase 2: everyone arrives at once ------------------------------------------
  const crowdAnswers = (i: number): Answers =>
    i % 5 === 4 ? { major: "Undeclared" } : { gender: i % 2 ? "M" : "F", age: String(18 + (i % 6)) };

  await Promise.all([
    ...crowd.map((c, i) => joinAs(c, code, crowdAnswers(i))),

    // A2: every question.
    joinAs(full, code, { gender: "F", extroversion: "4", yearLevel: "2", age: "21", major: "Computer Science" }),

    // A3: nothing at all.
    joinAs(skipper, code, {}),

    // A4: invalid age, then fixes it. The other answers must still be there after the error.
    (async () => {
      const join = new JoinPage(fixer.page);
      await join.goto(code);
      await join.answer({ gender: "F", extroversion: "3", major: "Physics", age: "200" });
      await join.submit();
      await expect(fixer.page).toHaveURL(new RegExp(`/join/${code}$`)); // the browser blocked it
      expect(await join.browserAccepts("age")).toBe(false);
      await join.bypassBrowserValidation(); // now let the server judge it
      await join.submit();
      await expect(join.fieldError("age")).toBeVisible();
      await expect(join.input("gender", "F")).toBeChecked();
      await expect(join.input("extroversion", "3")).toBeChecked();
      await expect(join.input("major")).toHaveValue("Physics");
      await join.input("age").fill("20");
      await join.submit();
      await new ResultPage(fixer.page).expectOnResult(code);
    })(),

    // A5: no JavaScript. Invalid submit must come back (no hang), then a valid one redirects.
    (async () => {
      const join = new JoinPage(noJs.page);
      await join.goto(code);
      await join.answer({ age: "5" });
      await join.bypassBrowserValidation();
      await join.submit();
      await expect(join.fieldError("age")).toBeVisible({ timeout: 5_000 });
      await join.answer({ gender: "M", age: "22" });
      await join.submit();
      await new ResultPage(noJs.page).expectOnResult(code);
    })(),

    // A6: reloads, then scans the QR again. Must stay one participant.
    (async () => {
      await joinAs(reloader, code, { gender: "M" });
      await reloader.page.reload();
      await new ResultPage(reloader.page).expectWaiting();
      await reloader.page.goto(`/join/${code}`);
      await new ResultPage(reloader.page).expectOnResult(code);
    })(),

    joinAs(flaky, code, { gender: "Other", yearLevel: "5" }),
    joinAs(watcher, code, { gender: "F", extroversion: "1" }),

    // A12 joins session B, then tries A's result page without having joined A.
    (async () => {
      await joinAs(guestB, codeB, { gender: "M" });
      await guestB.page.goto(`/result/${code}`);
      await expect(guestB.page).toHaveURL(new RegExp(`/join/${code}$`));
      await guestB.page.goto(`/result/${codeB}`);
    })(),

    // A8: no host cookie → no host controls.
    (async () => {
      await wouldBeHost.page.goto(`/host/${code}`);
      await expect(wouldBeHost.page.getByRole("heading", { name: "Not the host" })).toBeVisible();
      await expect(wouldBeHost.page.getByRole("button", { name: /Create groups/ })).toHaveCount(0);
    })(),

    // A9: a code that doesn't exist, and one that isn't a code at all.
    (async () => {
      for (const bad of ["ZZZZZZ", "abc123"]) {
        const response = await typo.page.goto(`/join/${bad}`);
        expect(response?.status(), `/join/${bad}`).toBe(404);
      }
    })(),
  ]);

  const phonesA = [full, skipper, fixer, noJs, reloader, flaky, watcher, ...crowd];
  const total = phonesA.length; // 27

  // The host screen caught up on its own (no reload since phase 1); B stayed separate.
  await hostPage.expectCount(total);
  await hostBPage.expectCount(1);

  // ---- Phase 3: groups are made while A7 is offline --------------------------------
  await flaky.context.setOffline(true);
  const [groupCount] = await Promise.all([hostPage.createGroups(), hostBPage.createGroups()]);
  expect(groupCount).toBe(Math.ceil(total / 3));

  const first = (await readSession(code)).grouping!;
  expect(first).not.toBeNull();

  await flaky.context.setOffline(false);
  await new ResultPage(flaky.page).groupNumber(4 * 500 + 2_000); // within a couple of polls of reconnecting

  // Every phone shows exactly what was stored. A5 has no JS, so it must reload to see it.
  await expectPhonesMatch(phonesA, code, first, new Set([noJs]));

  // Session B: its guest is grouped there and nowhere else.
  const guestBId = (await guestB.participantId(codeB))!;
  await new ResultPage(guestB.page).expectGroup(1);
  expect(groupOf(first, guestBId)).toBeUndefined();

  // ---- Phase 4: a late arrival is turned away ---------------------------------------
  await late.page.goto(`/join/${code}`);
  await expect(late.page.getByRole("heading", { name: "Too late" })).toBeVisible();

  // ---- Phase 5: the host re-shuffles; open pages follow ----------------------------
  await expect(hostPage.groupButton).toHaveText("Re-shuffle groups");
  await hostPage.createGroups();
  const second = (await readSession(code)).grouping!;
  expect(second.seed).not.toBe(first.seed);

  const watcherId = (await watcher.participantId(code))!;
  await new ResultPage(watcher.page).expectGroup(groupOf(second, watcherId)!);
  await expectPhonesMatch(phonesA, code, second, new Set([noJs]));

  // ---- What actually got stored ---------------------------------------------------
  const stored = await readSession(code);
  expect(stored.session.status).toBe("grouped");
  expect(stored.participantLines).toHaveLength(total); // A6 once, A8/A9/A10/A12 never
  const ids = await Promise.all(phonesA.map((p) => p.participantId(code)));
  expect(new Set(stored.participants.map((p) => p.id))).toEqual(new Set(ids));

  const placed = second.groups.flatMap((g) => g.memberIds);
  expect(placed.sort()).toEqual([...ids].sort()); // everyone exactly once

  expect(spread(second.groups.map((g) => g.memberIds.length))).toBeLessThanOrEqual(1);
  const genderOf = new Map(stored.participants.map((p) => [p.id, p.attributes.gender ?? "unanswered"]));
  for (const gender of new Set(genderOf.values())) {
    const perGroup = second.groups.map((g) => g.memberIds.filter((id) => genderOf.get(id) === gender).length);
    expect(spread(perGroup), `gender ${gender} per group: ${perGroup}`).toBeLessThanOrEqual(1);
  }

  const byId = new Map(stored.participants.map((p) => [p.id, p.attributes]));
  expect(byId.get((await full.participantId(code))!)).toEqual({
    gender: "F",
    extroversion: 4,
    yearLevel: 2,
    age: 21,
    major: "Computer Science",
  });
  expect(byId.get((await skipper.participantId(code))!)).toEqual({});
  expect(byId.get((await fixer.participantId(code))!)).toEqual({
    gender: "F",
    extroversion: 3,
    age: 20,
    major: "Physics",
  });
});
