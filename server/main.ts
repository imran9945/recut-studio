import { getConnInfo } from "@hono/node-server/conninfo";
import { serveStatic } from "@hono/node-server/serve-static";
import { serve } from "@hono/node-server";
import { z } from "zod";
import { createApp } from "./app.ts";
import { makeProvider } from "./providers.ts";

const Env = z
  .object({
    PORT: z.coerce.number().int().default(3000),
    AI_PROVIDER: z.enum(["openai", "anthropic"]).default("openai"),
    AI_API_KEY: z.string().default(""),
    AI_MODEL: z.string().default(""),
    AI_BASE_URL: z.url().optional(),
    AI_DRAFTS_PER_HOUR: z.coerce.number().int().min(1).default(20),
  })
  .refine((e) => !e.AI_API_KEY || e.AI_MODEL, {
    path: ["AI_MODEL"],
    message: "is needed when AI_API_KEY is set",
  });

// An empty line in .env means "not set".
const env = Env.safeParse(Object.fromEntries(Object.entries(process.env).filter(([, v]) => v !== "")));
if (!env.success) {
  console.error(env.error.issues.map((i) => `${i.path.join(".")} ${i.message}`).join("\n"));
  process.exit(2);
}
const e = env.data;
const provider = e.AI_API_KEY
  ? makeProvider({
      kind: e.AI_PROVIDER,
      model: e.AI_MODEL,
      apiKey: e.AI_API_KEY,
      baseUrl: e.AI_BASE_URL?.replace(/\/$/, ""),
    })
  : null;

const app = createApp({
  provider,
  perHour: e.AI_DRAFTS_PER_HOUR,
  address: (c) => getConnInfo(c).remote.address ?? "unknown",
});
app.use("/*", serveStatic({ root: "./web/dist" }));
serve({ fetch: app.fetch, port: e.PORT }, () => {
  console.log(
    `Listening on http://localhost:${e.PORT}, ${provider ? `drafts by ${provider.model}` : "no AI model set"}`,
  );
});
