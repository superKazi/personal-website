## Conventions

- When running fallow only run it via npx. Never install globally.
- Baseline widely available is the target. Baseline newly available features are okay for progressive enhancements.
- Before checking the page in a browser, changing `src/js/chime.ts` or `src/js/audio.ts`, or when the user hears or sees a problem your checks miss, read `docs/agents/browser-checks.md`.

## Testing philosophy

This is an interactive artwork. Prioritise the experience and the freedom to experiment.

- Automate checks for regressions that are hard to catch by hand, such as unstable physics, Chime timing errors and Sound toggle race conditions.
- Interact with the piece to judge movement, sound, responsiveness and visual composition.
- Treat static analysis findings as prompts to investigate. Coverage and zero findings aren't goals. Add tests, abstractions or refactors only when they serve a purpose beyond improving a metric.

## Branch workflow

- All dev work happens on `develop`.
- When a slice is complete, open a PR from `develop` into `main` for user review.
- When everything is done, the user will merge `develop` into `main` to ship it to production.

## Agent skills

### Issue tracker

GitHub Issues in `superKazi/personal-website`, via the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Triage labels

Default labels: `needs-triage`, `needs-info`, `ready-for-agent`, `ready-for-human`, `wontfix`. See `docs/agents/triage-labels.md`.

### Domain docs

Single-context: one `GLOSSARY.md` and `docs/adr/` at the repo root. See `docs/agents/domain.md`.
