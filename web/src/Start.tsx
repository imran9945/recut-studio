import { useState } from "react";

export function Start({ onOpen }: { onOpen: (name: string, text: string) => void }) {
  const [text, setText] = useState("");
  const [error, setError] = useState("");

  const open = (name: string, content: string) => {
    try {
      onOpen(name, content);
    } catch (e) {
      setError((e as Error).message);
    }
  };
  const file = async (chosen: File | undefined) => {
    if (!chosen) return;
    if (chosen.size > 5_000_000)
      return setError("This file is over 5 MB. Choose the transcript, not the video");
    open(chosen.name.replace(/\.[^.]+$/, ""), await chosen.text());
  };
  const sample = async () => {
    try {
      const response = await fetch("sample.srt");
      if (!response.ok) throw new Error();
      open("The plates that cost me money", await response.text());
    } catch {
      setError("The sample could not be loaded. Check your connection");
    }
  };

  return (
    <main className="start">
      <h1>
        <span>Find the short clips</span> <span>inside a long talk</span>
      </h1>
      <p>
        Recut reads a transcript, marks the parts that stand on their own, and gives you captions and posts
        for each. It tells you which words are the speaker's and which were written by an AI.
      </p>
      <button type="button" onClick={() => void sample()}>
        Try it with a sample talk
      </button>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          open("Your transcript", text);
        }}
      >
        <label>
          Or paste a transcript
          <textarea
            rows={7}
            value={text}
            placeholder={
              "0:00 Last year I nearly shut the shop down.\n0:04 Orders were up every single month."
            }
            onChange={(e) => setText(e.target.value)}
          />
        </label>
        {error && (
          <p role="alert" className="error">
            {error}
          </p>
        )}
        <div className="row">
          <button disabled={!text.trim()}>Find clips</button>
          <label className="file">
            Open an SRT, VTT or text file
            <input
              type="file"
              accept=".srt,.vtt,.txt,text/*"
              onChange={(e) => void file(e.target.files?.[0])}
            />
          </label>
        </div>
      </form>
      <p className="small">
        Your transcript stays in this browser unless you ask an AI to write drafts.{" "}
        <a href="https://github.com/imran9945/recut-studio">See the code</a>
      </p>
    </main>
  );
}
