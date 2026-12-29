import type { DraftResponse } from "../../core/drafts.ts";

export interface AiStatus {
  model: string | null;
}

/** Asks the server which model it uses. The public demo is built without a server, so it doesn't ask. */
export async function aiStatus(): Promise<AiStatus> {
  if (import.meta.env["VITE_STATIC"]) return { model: null };
  try {
    const response = await fetch("api/status");
    const body: unknown = response.ok ? await response.json() : null;
    const model = typeof body === "object" && body !== null && "model" in body ? body.model : null;
    return { model: typeof model === "string" ? model : null };
  } catch {
    return { model: null };
  }
}

export async function askForDrafts(text: string, audience: string): Promise<DraftResponse> {
  let response: Response;
  try {
    response = await fetch("api/drafts", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, audience }),
    });
  } catch {
    throw new Error("The server can't be reached");
  }
  const body = (await response.json().catch(() => null)) as (DraftResponse & { error?: string }) | null;
  if (!response.ok || !body) throw new Error(body?.error ?? `The server answered ${response.status}`);
  return body;
}
