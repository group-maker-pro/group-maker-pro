# List of edge cases

Grouping edge cases whose correct behaviour depends on interpretation. Recorded as raised, to be
decided later. Confirmed decisions go into [requirements.md](requirements.md).

Status: **Open** = not decided yet.

---

## EC-1. "Groups of 4" with grouping by gender: best effort of 4, or the most groups that satisfy the rule?

**Status:** Open

**Scenario:** 12 people in the pool (6 male, 6 female). The host asks for groups of 4, grouped by
gender.

**Clarification:** "group by gender" means there should be no males in a female group (and no
females in a male group), if possible. See [REQ-3](requirements.md#req-3-group-by-means-same-value-together).
Both options below satisfy this; the open question is only about group sizes.

**Option A: the most groups that satisfy the requirement** → sizes `(3, 3, 3, 3)`

| Group | Members |
| --- | --- |
| 1 | 3 male |
| 2 | 3 male |
| 3 | 3 female |
| 4 | 3 female |

**Option B: best effort at 4** → sizes `(4, 2, 4, 2)`

| Group | Members |
| --- | --- |
| 1 | 4 male |
| 2 | 2 male |
| 3 | 4 female |
| 4 | 2 female |

**Related:** [REQ-2](requirements.md#req-2-host-chooses-number-of-groups-or-group-size)
(number of groups vs. group size).
