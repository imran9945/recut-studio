import { useEffect, useRef, useState } from "react";
import { suggest, DEFAULT_LENGTHS, duration, endOf, startOf, textOf, type Clip } from "../../core/clips.ts";
import { aiDrafts, rulesDrafts, type Drafts } from "../../core/drafts.ts";
import { clock, parseTranscript, type Transcript } from "../../core/transcript.ts";
import { aiStatus, askForDrafts } from "./ai.ts";
import { ClipPanel } from "./ClipPanel.tsx";
import { Start } from "./Start.tsx";

export interface StudioClip extends Clip {
  id: number;
  drafts: Drafts;
}

export function App() {
  const [script, setScript] = useState<{ name: string; transcript: Transcript } | null>(null);
  const [model, setModel] = useState<string | null>(null);
  useEffect(() => void aiStatus().then((s) => setModel(s.model)), []);

  if (!script) {
    return <Start onOpen={(name, text) => setScript({ name, transcript: parseTranscript(text) })} />;
  }
  return <Studio key={script.name} {...script} model={model} onClose={() => setScript(null)} />;
}

interface StudioProps {
  name: string;
  transcript: Transcript;
  model: string | null;
  onClose: () => void;
}

function Studio({ name, transcript, model, onClose }: StudioProps) {
  const { sentences } = transcript;
  const nextId = useRef(1);
  const make = (clip: Clip): StudioClip => ({
    from: clip.from,
    to: clip.to,
    id: nextId.current++,
    drafts: rulesDrafts(sentences, clip),
  });
  const [found] = useState(() => suggest(transcript));
  const [clips, setClips] = useState<StudioClip[]>(() =>
    found.map((c, i) => ({ from: c.from, to: c.to, id: -1 - i, drafts: rulesDrafts(sentences, c) })),
  );
  // Start on the best clip, which is rarely the first one.
  const [chosen, setChosen] = useState<number | null>(() => {
    const best = found.reduce((a, c, i) => (c.score > (found[a]?.score ?? 0) ? i : a), 0);
    return found.length > 0 ? -1 - best : null;
  });
  const [writing, setWriting] = useState<number | null>(null);
  const [error, setError] = useState("");
  const [media, setMedia] = useState<string | null>(null);
  const player = useRef<HTMLVideoElement>(null);
  const clip = clips.find((c) => c.id === chosen) ?? null;
  const total = sentences.at(-1)?.end ?? 1;

  const change = (id: number, update: (c: StudioClip) => StudioClip) =>
    setClips((all) => all.map((c) => (c.id === id ? update(c) : c)).sort((a, b) => a.from - b.from));

  /** Moving an edge changes the words, so drafts made from the old words are replaced. */
  const resize = (id: number, edge: "from" | "to", by: number) =>
    change(id, (c) => {
      const next = { ...c, [edge]: c[edge] + by };
      return { ...next, drafts: rulesDrafts(sentences, next) };
    });

  const add = (from: number) => {
    let to = from;
    const free = clips.find((c) => c.from > from)?.from ?? sentences.length;
    while (to + 1 < free && duration(sentences, { from, to }) < DEFAULT_LENGTHS.min) to++;
    const made = make({ from, to });
    setClips((all) => [...all, made].sort((a, b) => a.from - b.from));
    setChosen(made.id);
  };
  const remove = (id: number) => {
    setClips((all) => all.filter((c) => c.id !== id));
    setChosen(clips.find((c) => c.id !== id)?.id ?? null);
  };

  async function write(target: StudioClip, audience: string) {
    const words = textOf(sentences, target);
    setWriting(target.id);
    setError("");
    try {
      const reply = await askForDrafts(words, audience);
      // If the edges moved while the model was working, these drafts belong to other words.
      change(target.id, (c) =>
        c.from === target.from && c.to === target.to ? { ...c, drafts: aiDrafts(reply, words, audience) } : c,
      );
    } catch (e) {
      setError(`${(e as Error).message}. Your drafts were not changed.`);
    } finally {
      setWriting(null);
    }
  }

  const play = () => {
    const video = player.current;
    if (!video || !clip) return;
    video.currentTime = startOf(sentences, clip) / 1000;
    void video.play();
  };

  return (
    <>
      <header>
        <div>
          <h1>{name}</h1>
          <p>
            {clock(total)} long, {sentences.length} sentences, {clips.length} clips.
            {!transcript.timed && " This text had no times, so they are estimated from its length."}
          </p>
        </div>
        <button type="button" className="plain" onClick={onClose}>
          Open another transcript
        </button>
      </header>

      <nav className="tape" aria-label="Clips on the timeline">
        {clips.map((c, i) => (
          <button
            key={c.id}
            type="button"
            aria-pressed={c.id === chosen}
            aria-label={`Clip ${i + 1}, ${clock(startOf(sentences, c))} to ${clock(endOf(sentences, c))}`}
            style={{
              left: `${(startOf(sentences, c) / total) * 100}%`,
              width: `${(duration(sentences, c) / total) * 100}%`,
            }}
            onClick={() => {
              setChosen(c.id);
              document.getElementById(`s${c.from}`)?.scrollIntoView({ block: "center", behavior: "smooth" });
            }}
          >
            {i + 1}
          </button>
        ))}
      </nav>

      <main>
        <section className="script" aria-label="Transcript">
          <p className="hint">
            The marked parts are clips. Choose any other sentence to start a new one there.
          </p>
          {sentences.map((s, i) => {
            const own = clips.findIndex((c) => i >= c.from && i <= c.to);
            const owner = clips[own];
            return (
              <p
                key={s.start}
                id={`s${i}`}
                data-clip={owner ? (owner.id === chosen ? "chosen" : "other") : undefined}
              >
                <span className="time">{!owner || owner.from === i ? clock(s.start) : ""}</span>
                <button
                  type="button"
                  title={owner ? `Clip ${own + 1}` : "Start a clip here"}
                  onClick={() => (owner ? setChosen(owner.id) : add(i))}
                >
                  {owner?.from === i && <b className="number">{own + 1}</b>}
                  <span>{s.text}</span>
                </button>
              </p>
            );
          })}
        </section>

        <aside aria-label="Chosen clip">
          {media && (
            <video
              ref={player}
              src={media}
              controls
              onTimeUpdate={(e) => {
                if (clip && e.currentTarget.currentTime * 1000 >= endOf(sentences, clip))
                  e.currentTarget.pause();
              }}
            />
          )}
          {clip ? (
            <ClipPanel
              key={clip.id}
              number={clips.indexOf(clip) + 1}
              clip={clip}
              sentences={sentences}
              before={clips[clips.indexOf(clip) - 1]}
              after={clips[clips.indexOf(clip) + 1]}
              model={model}
              writing={writing === clip.id}
              error={error}
              onResize={(edge, by) => resize(clip.id, edge, by)}
              onDrafts={(drafts) => change(clip.id, (c) => ({ ...c, drafts }))}
              onWrite={(audience) => void write(clip, audience)}
              onUndoAi={() => change(clip.id, (c) => ({ ...c, drafts: rulesDrafts(sentences, c) }))}
              onRemove={() => remove(clip.id)}
              onPlay={media ? play : null}
            />
          ) : (
            <p className="none">
              {clips.length === 0 && sentences.length > 0
                ? "Nothing stood out in this transcript. Choose a sentence to start a clip there."
                : "Choose a clip."}
            </p>
          )}
          <label className="media">
            {media ? "Use another recording" : "Add the recording to play clips"}
            <input
              type="file"
              accept="video/*,audio/*"
              onChange={(e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                if (media) URL.revokeObjectURL(media);
                setMedia(URL.createObjectURL(file));
              }}
            />
            <small>It stays on your computer.</small>
          </label>
        </aside>
      </main>
    </>
  );
}
