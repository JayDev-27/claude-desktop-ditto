# Contributing to Ditto

Thanks for helping. Ditto is a Tauri 2 app: a React and TypeScript front end in `src/` and a Rust back end in `src-tauri/`.

Looking for somewhere to start? Try a [good first issue](https://github.com/JayDev-27/claude-desktop-ditto/labels/good%20first%20issue), or ask in [Discussions](https://github.com/JayDev-27/claude-desktop-ditto/discussions). Please follow the [code of conduct](CODE_OF_CONDUCT.md).

## Set up

```bash
npm ci
npm run desktop   # the app, with hot reload
npm run dev       # the front end alone in a browser, with a mocked back end
```

## Before you open a pull request

```bash
npm run check
```

That runs Prettier, ESLint, the TypeScript compiler and the Playwright suite. If you changed Rust:

```bash
cd src-tauri && cargo fmt && cargo clippy --all-targets -- -D warnings && cargo test
```

CI runs the same checks, plus CodeQL and dependency review.

## Conventions

- **Tests:** new UI behaviour gets a Playwright test in `tests/desktop.spec.ts` or the relevant feature spec, using the Tauri mock in `tests/mock.ts`. Add a row to `docs/coverage.md`.
- **Accessibility:** controls need an accessible name; tests find them by role and name.
- **Commits:** a short imperative summary ("Drag sessions onto a section heading"). Credit an AI agent with a `Co-authored-by` trailer only when it actually wrote part of the change.
- **Formatting:** Prettier (120 columns) and rustfmt, checked in CI.

## Reporting security issues

See [SECURITY.md](SECURITY.md).
