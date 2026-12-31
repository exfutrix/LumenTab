# LumenTab Development Guide

LumenTab is a local-first new-tab extension (forked from Bonjourr, rebranded and extended).
This file is a router, not a rulebook: it stays short on purpose. Judgment lives in
[PRINCIPLES.md](./PRINCIPLES.md) (how to choose) and [GOALS.md](./GOALS.md)
(what counts as success, with baselines and guardrails). Read both before changing code.

## Hard lines (never cross, no exceptions without owner approval)

1. **Deno only.** Never use npm. If Deno fails at something, stop and report.
2. **No new third-party dependencies.** Find a native solution first.
3. **Default permissions strictly `["storage"]`.** bookmarks/topSites/search/tabs stay in
   `optional_permissions`. No host_permissions, no content_scripts.
4. **No `eval` / `new Function`.** Lint `no-eval` stays on.
5. **Alt+Q opens a pure-wallpaper home.** No search box may take over the first screen.
6. **Heavy modules stay out of first screen.** raindrop-fx / ambient-audio never enter
   main.js or the spotlight chunk; new heavy features get their own chunk.
7. **Every keydown handler guards IME** (`isComposing || keyCode === 229`) and every new
   animation respects `prefers-reduced-motion`.
8. **`chrome.storage.sync` never contains `lumentabAddons`.** All sync writes go through
   the single filtering entry point.
9. **Never commit real email addresses or credentials.** Use the GitHub noreply identity.

## How work is accepted here

- **Completion predicate is pre-registered.** The task brief states what counts as done
  before work starts; it may not be relaxed mid-task. Inconclusive ≠ passed.
- **Evidence, not claims.** "Fixed" requires observable proof: command output, screenshot,
  pixel sample, or measured number. Internal state being correct while the screen is
  wrong is not fixed (see PRINCIPLES #6).
- **Sibling paths.** The same state usually has several entry/exit paths (settings path vs
  cold start, Spotlight vs settings page, large file vs small file). A fix is incomplete
  until every sibling path is checked. List them in your report.
- **Failure must be visible.** User-triggered failures show a Toast or placeholder and
  preserve prior state. Silent failure is a bug (PRINCIPLES #2).
- **Cite principles by consequence.** When PRINCIPLES.md decides a tradeoff, name which
  concrete choice it changed. Decorative citations are invalid.
- **Guardrails in GOALS.md are merge blockers:** pageerror > 0, test count drops,
  default permissions grow, or a core regression fails → do not merge.

## Before reporting done

Run all three and paste the results (with timings) into your report:

```sh
deno task types
deno task test
deno task build
```

Also run `deno fmt <touched-files>` after finishing changes (not between edits; avoid full-repo `deno task format` on Windows due to CRLF diffs).

Report format: what changed (file list), predicate checklist (pass/fail per item),
sibling paths checked, evidence paths, remaining known issues. Partial fixes must be
labeled partial — never round up.

## Keeping this file short

New rule? First try to encode it in lint / types / tests / scripts. If it must be prose,
it goes to PRINCIPLES.md as a decision rule (When X conflicts with Y, choose X, because Z)
and an existing line is removed or merged. This file only grows by owner approval.
