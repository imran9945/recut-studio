# Recut Studio

Turns a long transcript into short clips, captions and posts, and shows which words are the speaker's and which were written by an AI.

[![CI](https://github.com/imran9945/recut-studio/actions/workflows/ci.yml/badge.svg)](https://github.com/imran9945/recut-studio/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-331019)](LICENSE)

**[Open the studio](https://imran9945.github.io/recut-studio/)**. The demo has no AI connected, and says so.

![A typed transcript with highlighted clips on the left, and the chosen clip with its reasons and opening lines on the right](docs/screenshots/studio.png)

## The problem

One good talk holds five short videos and a week of posts. Finding them takes hours. AI tools do it in seconds, but they also "improve" what was said: a lot of orders becomes 300 orders, and the speaker's name ends up under a claim they never made.

Recut keeps the two apart. Every draft carries its origin, on the screen and in the code:

| Mark                   | Meaning                                                                   |
| ---------------------- | ------------------------------------------------------------------------- |
| **Speaker's words**    | Sentences from the transcript, picked by fixed rules. Nothing was written |
| **Written by (model)** | An AI wrote it, and the figures and names were compared with the clip     |
| **Edited by you**      | You changed it                                                            |

When an AI adds a figure or a name that was never said, it is pointed out:

![A post written by example-model, with the warning "Not in the clip: 40. Check this before you post it."](docs/screenshots/ai-check.png)

_This picture shows a made-up answer from a stand-in model._

## What it does

- **Reads** SRT, WebVTT, lines with times as YouTube shows them, and plain text. It joins broken captions into sentences and removes the repeats in automatic ones.
- **Suggests clips, with reasons,** such as "Opens with a question" and "Has a turn in it". Move the edges sentence by sentence, or start your own.
- **Exports captions** for tall and wide video, timed from the start of the clip, and an FFmpeg command that cuts it.
- **Plays the clip** when you add the recording, which stays on your computer.
- **Drafts posts** for X, LinkedIn, Instagram and YouTube Shorts, and counts letters the way each one does. X counts a link as 23 and an emoji as 2.

## Try it

You need Node 22 or newer.

```
git clone https://github.com/imran9945/recut-studio.git
cd recut-studio
npm ci
npm run build
npm start          # http://localhost:3000
```

Everything except AI drafts works without a key.

## Connect an AI model

```
cp .env.example .env
```

| Variable             | Meaning                                                 |
| -------------------- | ------------------------------------------------------- |
| `AI_API_KEY`         | Your key. It stays on the server                        |
| `AI_MODEL`           | The exact model name from your provider                 |
| `AI_PROVIDER`        | `openai` (any OpenAI-compatible service) or `anthropic` |
| `AI_BASE_URL`        | For another address, such as a local model in Ollama    |
| `AI_DRAFTS_PER_HOUR` | Limit for each visitor, 20 unless you change it         |

Only the words of the chosen clip are sent, and only when you press **Write drafts**. If the model fails, your drafts stay as they were.

## How it fits together

```mermaid
flowchart LR
  T["transcript file"] --> P["transcript.ts<br>captions to sentences"]
  P --> C["clips.ts<br>rate every stretch"]
  C --> R["drafts.ts<br>rules: only what was said"]
  C --> S["server<br>asks the model"]
  S --> A["drafts.ts<br>compare with the clip"]
  R --> U["studio"]
  A --> U
  C --> E["captions.ts<br>SRT and cut command"] --> U
```

- **The core runs in the browser.** Reading, rating, captions and rule-based drafts need no server. That is why the demo is a static page.
- **The server does one thing:** it holds the key and talks to the model. The answer has to match a fixed shape. If it doesn't, the server asks once more, then gives up with a clear message.
- **The check is plain code,** not a second AI. It knows that "twenty six pounds" and "£26" are the same.

| Path      | What it holds                                       |
| --------- | --------------------------------------------------- |
| `core/`   | Transcript, clips, captions, platform rules, drafts |
| `server/` | The model connection, limits and errors             |
| `web/`    | The studio, in React                                |

## API

| Call               | What it does                                                              |
| ------------------ | ------------------------------------------------------------------------- |
| `GET /api/status`  | `{ "ai": true, "model": "..." }`, or `false` and `null` without a key     |
| `POST /api/drafts` | Takes `{ "text", "audience" }`, returns hooks, posts and the model's name |

## Develop

```
npm run dev:server      # one terminal
npm run dev             # another, http://localhost:5173
npm test
npx playwright install chromium && npm run e2e
```

Property-based tests check that no word is lost and no time runs backwards, whatever the captions look like, and that suggested clips never overlap.

To deploy, build the `Dockerfile`. For a version without AI, run `VITE_STATIC=1 npm run build` and put `web/dist` on any static host.

## Limits

- The rules for finding clips are written for English, and they judge words, not delivery.
- The name check looks at capital letters, so it misses some names and flags some ordinary words. It doesn't catch a wrong claim made of right words.
- Both AI connections are tested against simulated answers, not against a paid API.

## Contributing and licence

See [CONTRIBUTING.md](CONTRIBUTING.md) and [SECURITY.md](SECURITY.md). [MIT licence](LICENSE).

A personal project by [Muhammad Imran](https://github.com/imran9945).
