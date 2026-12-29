# Contributing

Bug reports and small, focused pull requests are welcome. For anything larger, open an issue first so we can agree on the approach.

## Set up

```
npm ci
npm run dev
```

## Before you open a pull request

```
npm run lint
npm run typecheck
npm test
npm run e2e
```

CI runs the same commands. A bug fix should come with a test that fails without it.

Two rules hold everywhere:

1. Text an AI wrote is always marked as written by an AI.
2. Without a model, the app never looks as if it had one.

A new caption format needs a real file, or part of one, as a test.
