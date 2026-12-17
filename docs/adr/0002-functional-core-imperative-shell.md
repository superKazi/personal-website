# Functional Core, Imperative Shell for artwork decisions

Keep decisions on plain data so we can replay them in Node instead of reproducing browser behavior. The shell reads the environment, calls the core and applies the results directly; dependencies point inward, including type-only imports. Shared domain definitions belong in the core.

Core modules may use only static imports from other core modules. Use `import type` for types. ESLint rejects dynamic imports, inline `import()` types and triple-slash type references even within the core, so it can check every import against the same list. Register new core modules in `eslint.config.mjs`.

- **Panel generation (`panel.ts`):** The shell loads the font and supplies pixels and sampling metadata; the core returns ordered Panels with their pieces, filled lengths and seeded colors.
- **Chime planning (`chime.ts`):** The shell supplies ordered crossings, playback availability and explicit audio time. The core decides which Chimes play, when, which voice IDs to release and what feedback to show. The shell owns live voice handles and synthesis.
- **Sound toggle transitions (`toggle-state.ts`):** The core decides the next state and any audio change from the current state and an event. The shell handles the user gesture, promises, timers, drawing, announcements and analytics.

This keeps the rendering, spring and synthesis choices of [ADR 0001](0001-webgl-panels-with-hand-rolled-springs.md). Rustle stays deterministic with an explicit frame duration and pointer sample, but updates its own preallocated simulation buffers in place: copying them each frame would add allocation and collection pressure to the render loop.
