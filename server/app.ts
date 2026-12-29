import { Hono, type Context } from "hono";
import { bodyLimit } from "hono/body-limit";
import { secureHeaders } from "hono/secure-headers";
import { DraftRequest, type DraftResponse } from "../core/drafts.ts";
import { ProviderError, writeDrafts, type Provider } from "./providers.ts";

export interface AppOptions {
  /** Null when no API key is set. The app then says so and never pretends. */
  provider: Provider | null;
  /** Drafts one visitor may ask for in an hour. Every one of them costs money. */
  perHour: number;
  address: (c: Context) => string;
  timeoutMs?: number;
}

export function createApp({ provider, perHour, address, timeoutMs = 60_000 }: AppOptions) {
  const app = new Hono();
  const used = new Map<string, { count: number; until: number }>();

  app.use(
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", "data:"],
        frameAncestors: ["'none'"],
      },
    }),
  );
  app.get("/api/status", (c) => c.json({ ai: provider !== null, model: provider?.model ?? null }));

  app.post(
    "/api/drafts",
    bodyLimit({ maxSize: 60_000, onError: (c) => c.json({ error: "The clip is too long" }, 413) }),
    async (c) => {
      if (!provider) return c.json({ error: "No AI model is set up on this server" }, 503);
      const input = DraftRequest.safeParse(await c.req.json().catch(() => null));
      if (!input.success) return c.json({ error: "The clip has to be between 20 and 12,000 letters" }, 400);

      const now = Date.now();
      const visitor = address(c);
      const entry = used.get(visitor);
      if (entry && entry.until > now && entry.count >= perHour) {
        c.header("Retry-After", String(Math.ceil((entry.until - now) / 1000)));
        return c.json({ error: `That is ${perHour} drafts this hour. Try again later` }, 429);
      }
      if (entry && entry.until > now) entry.count++;
      else used.set(visitor, { count: 1, until: now + 3_600_000 });
      if (used.size > 10_000) for (const [k, v] of used) if (v.until <= now) used.delete(k);

      try {
        const signal = AbortSignal.any([AbortSignal.timeout(timeoutMs), c.req.raw.signal]);
        const reply = await writeDrafts(provider, input.data.text, input.data.audience, signal);
        return c.json({ ...reply, model: provider.model } satisfies DraftResponse);
      } catch (error) {
        if (!(error instanceof ProviderError)) throw error;
        console.error("Drafts failed:", error.message);
        return c.json({ error: error.message }, error.temporary ? 503 : 502);
      }
    },
  );
  app.onError((error, c) => {
    console.error(error);
    return c.json({ error: "Something went wrong on our side. Try again" }, 500);
  });
  return app;
}
