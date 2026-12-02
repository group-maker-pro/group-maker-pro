# Requirements

What the app must do when grouping. Not all of these are implemented yet. Each one will later be
checked against the app.

Status: **Proposed** = raised, not confirmed · **Confirmed** = agreed · **Met** = the app fulfils it
(with a test that shows it).

Open interpretation questions are in [list-of-edge-cases.md](list-of-edge-cases.md).

---

## REQ-1. Ranked grouping attributes

**Status:** Proposed

The host can rank the attributes used when generating groups. The highest-ranked attribute is
applied first; lower-ranked ones are applied within that.

**Example:** if splitting by gender matters most, split by gender first, then deal round-robin by
year level.

**Note:** this brings its own edge cases (to be recorded in the edge-case list).

---

## REQ-2. Host chooses number of groups or group size

**Status:** Proposed

The host can specify **either** the number of groups **or** "groups of X", whichever fits what the
host is running.

**Related:** [EC-1](list-of-edge-cases.md#ec-1-groups-of-4-with-grouping-by-gender-best-effort-of-4-or-the-most-groups-that-satisfy-the-rule)

---

## REQ-3. "Group by" means same value together

**Status:** Confirmed

When a host says "group by gender", there should be **no males in a female group** (and no females
in a male group), **if possible**. "Group by" an attribute puts people with the same value together.
It does not spread them across groups.

**Note:** the current MVP only has "balance by", which does the opposite (it spreads each value
evenly across groups).

**Related:** [EC-1](list-of-edge-cases.md#ec-1-groups-of-4-with-grouping-by-gender-best-effort-of-4-or-the-most-groups-that-satisfy-the-rule)
