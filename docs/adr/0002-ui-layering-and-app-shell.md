# ADR-0002: UI layering (z-index scale) and the centered app shell

**Status:** Accepted
**Date:** 2026-11-28

## Context
Cards, filter bars and dropdowns were drawn over the sticky top bar while scrolling.
Root cause: `z-topbar` was used in 8 places but only defined as a *spacing* value, so
Tailwind emitted no CSS and every header had `z-index: auto`, while `z-dropdown` (100)
and `z-sticky` (200) elements out-ranked it. Separately, sheets became a wide centered
dialog on laptops and `position: fixed` body locking shifted the page sideways.

## Decision
1. One named scale in `apps/web/tailwind.config.ts` (`zIndex`), nothing ad hoc:
   dropdown 100 < sticky 200 < **topbar 250** < navbar 300 < fab 400 < sheet 500 < modal 600 < toast 700 < overlay 800 < splash 900.
2. `scripts/check-z-index.mjs` (run by `typecheck`) fails the build when a named `z-*` utility is not in that scale.
3. The app is a phone UI everywhere: a centered 480px column. Sheets/bars are bottom-anchored and capped at `max-w-[480px]`; fixed bars use `left-1/2 -translate-x-1/2 max-w-[480px]`.
4. Locking body scroll must keep `width: 100%` and `scrollbar-gutter: stable`.
5. Detail pages use `ProfileTopBar` (transparent over hero, solid after 120px scroll).

## Consequences
Easier: predictable stacking, one place to change layers, regressions caught in CI.
Harder: new layers need a named token. Revisit if a second app (admin) shares the scale.
