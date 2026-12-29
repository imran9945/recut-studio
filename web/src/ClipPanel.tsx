import { useId, useState } from "react";
import { captions, ffmpegCommand, TALL, toSrt, WIDE } from "../../core/captions.ts";
import { duration, endOf, rate, startOf, type Clip } from "../../core/clips.ts";
import type { Draft, Drafts, Origin } from "../../core/drafts.ts";
import { PLATFORMS, type Platform } from "../../core/platforms.ts";
import { clock, type Sentence } from "../../core/transcript.ts";

interface Props {
  number: number;
  clip: Clip & { drafts: Drafts };
  sentences: Sentence[];
  before: Clip | undefined;
  after: Clip | undefined;
  model: string | null;
  writing: boolean;
  error: string;
  onResize: (edge: "from" | "to", by: number) => void;
  onDrafts: (drafts: Drafts) => void;
  onWrite: (audience: string) => void;
  onUndoAi: () => void;
  onRemove: () => void;
  onPlay: (() => void) | null;
}

export function ClipPanel(p: Props) {
  const { clip, sentences, model } = p;
  const [platform, setPlatform] = useState<Platform>("x");
  const [audience, setAudience] = useState("");
  const { reasons } = rate(sentences, clip);
  const { hooks, posts } = clip.drafts;
  const byAi = [...hooks, ...Object.values(posts)].some((d) => d.origin.by === "ai");
  const name = `clip-${p.number}`;

  return (
    <>
      <h2>
        Clip {p.number}
        <span>
          {clock(startOf(sentences, clip))} to {clock(endOf(sentences, clip))},{" "}
          {Math.round(duration(sentences, clip) / 1000)} seconds
        </span>
      </h2>
      <ul className="reasons">
        {reasons.map((r) => (
          <li key={r}>{r}</li>
        ))}
      </ul>
      <div className="edges">
        <Edge
          label="Start"
          back={clip.from > (p.before ? p.before.to + 1 : 0)}
          forward={clip.from < clip.to}
          onMove={(by) => p.onResize("from", by)}
        />
        <Edge
          label="End"
          back={clip.to > clip.from}
          forward={clip.to < (p.after ? p.after.from : sentences.length) - 1}
          onMove={(by) => p.onResize("to", by)}
        />
        <div className="actions">
          {p.onPlay && (
            <button type="button" onClick={p.onPlay}>
              Play clip
            </button>
          )}
          <button type="button" className="plain" onClick={p.onRemove}>
            Remove clip
          </button>
        </div>
      </div>

      <section>
        <h3>Opening lines</h3>
        <ul className="hooks">
          {hooks.map((h) => (
            <li key={h.text}>
              <p>{h.text}</p>
              <div>
                <By origin={h.origin} />
                <Copy text={h.text} />
              </div>
              <Invented draft={h} />
            </li>
          ))}
        </ul>
      </section>

      <section>
        <h3>Posts</h3>
        <div className="tabs" role="group" aria-label="Platform">
          {(Object.keys(PLATFORMS) as Platform[]).map((id) => (
            <button key={id} type="button" aria-pressed={platform === id} onClick={() => setPlatform(id)}>
              {PLATFORMS[id].name}
            </button>
          ))}
        </div>
        <Post
          key={platform}
          platform={platform}
          draft={posts[platform]}
          onChange={(text) =>
            p.onDrafts({
              hooks,
              posts: { ...posts, [platform]: { text, origin: { by: "you" }, invented: [] } },
            })
          }
        />
      </section>

      <section className="ai">
        <h3>Write drafts with AI</h3>
        {model ? (
          <>
            <p>
              Sends the words of this clip to {model}. Check the result: figures and names that were never
              said are pointed out, but a wrong claim can still get through.
            </p>
            <label>
              Who is it for? (optional)
              <input value={audience} maxLength={200} onChange={(e) => setAudience(e.target.value)} />
            </label>
            <div className="actions">
              <button type="button" disabled={p.writing} onClick={() => p.onWrite(audience)}>
                {p.writing ? "Writing" : "Write drafts"}
              </button>
              {byAi && (
                <button type="button" className="plain" onClick={p.onUndoAi}>
                  Back to the speaker's words
                </button>
              )}
            </div>
          </>
        ) : (
          <p>
            No AI model is connected here, so nothing above was written by one. The drafts are sentences from
            the transcript, picked by fixed rules.{" "}
            <a href="https://github.com/imran9945/recut-studio#connect-an-ai-model">Connect a model</a>
          </p>
        )}
        {p.error && (
          <p role="alert" className="error">
            {p.error}
          </p>
        )}
      </section>

      <section>
        <h3>Take it to your editor</h3>
        <div className="actions">
          <button
            type="button"
            className="plain"
            onClick={() => save(`${name}-tall.srt`, toSrt(captions(sentences, clip, TALL)))}
          >
            Captions for tall video
          </button>
          <button
            type="button"
            className="plain"
            onClick={() => save(`${name}-wide.srt`, toSrt(captions(sentences, clip, WIDE)))}
          >
            Captions for wide video
          </button>
          <Copy text={ffmpegCommand(sentences, clip, name)} label="Copy the cut command" />
        </div>
        <p className="small">The command uses FFmpeg to cut this clip out of input.mp4.</p>
      </section>
    </>
  );
}

function Edge(p: { label: string; back: boolean; forward: boolean; onMove: (by: number) => void }) {
  return (
    <div className="edge">
      <span>{p.label}</span>
      <button
        type="button"
        className="plain"
        disabled={!p.back}
        aria-label={`${p.label} one sentence earlier`}
        onClick={() => p.onMove(-1)}
      >
        Earlier
      </button>
      <button
        type="button"
        className="plain"
        disabled={!p.forward}
        aria-label={`${p.label} one sentence later`}
        onClick={() => p.onMove(1)}
      >
        Later
      </button>
    </div>
  );
}

function Post({
  platform,
  draft,
  onChange,
}: {
  platform: Platform;
  draft: Draft;
  onChange: (text: string) => void;
}) {
  const id = useId();
  const rules = PLATFORMS[platform];
  const used = rules.count(draft.text);
  const over = used - rules.limit;
  return (
    <div className="post">
      <label htmlFor={id} className="hidden">
        {rules.name}
      </label>
      <textarea
        id={id}
        rows={platform === "youtube" ? 2 : 8}
        value={draft.text}
        aria-describedby={`${id}-count`}
        onChange={(e) => onChange(e.target.value)}
      />
      <div>
        <By origin={draft.origin} />
        <span id={`${id}-count`} className={over > 0 ? "error" : ""}>
          {over > 0
            ? `${over} too many`
            : `${used.toLocaleString("en-GB")} of ${rules.limit.toLocaleString("en-GB")}`}
        </span>
        <Copy text={draft.text} />
      </div>
      {rules.fold && used > rules.fold && (
        <p className="small">About the first {rules.fold} characters show before “more”.</p>
      )}
      <Invented draft={draft} />
    </div>
  );
}

const By = ({ origin }: { origin: Origin }) => (
  <span className="by" data-by={origin.by}>
    {origin.by === "rules"
      ? "Speaker's words"
      : origin.by === "you"
        ? "Edited by you"
        : `Written by ${origin.model}`}
  </span>
);

const Invented = ({ draft }: { draft: Draft }) =>
  draft.invented.length > 0 && (
    <p className="invented">
      Not in the clip: <b>{draft.invented.join(", ")}</b>. Check this before you post it.
    </p>
  );

function Copy({ text, label = "Copy" }: { text: string; label?: string }) {
  const [state, setState] = useState<"" | "Copied" | "Copying is blocked here">("");
  return (
    <button
      type="button"
      className="plain"
      onClick={() =>
        navigator.clipboard.writeText(text).then(
          () => {
            setState("Copied");
            setTimeout(() => setState(""), 1_500);
          },
          () => setState("Copying is blocked here"),
        )
      }
    >
      <span role="status">{state || label}</span>
    </button>
  );
}

function save(name: string, content: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "application/x-subrip" }));
  Object.assign(document.createElement("a"), { href: url, download: name }).click();
  URL.revokeObjectURL(url);
}
