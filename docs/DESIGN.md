# Design principles

- Use the existing theme tokens only; `theme:lint` must pass. Adapt any borrowed pattern to those tokens.
- Compact, scannable planner UI; reuse existing client components before adding new ones.
- Every clickable control: pointer cursor, focus-visible ring, labels, keyboard support, reduced-motion support.
- Light and dark themes must both work.
- Verify with `make capture` screenshots of the changed states; promote to `wiki/assets/` with `make capture-promote` only when asked.
