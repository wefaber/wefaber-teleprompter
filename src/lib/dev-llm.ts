import type { Transport } from "./llm";

/** En el dev server de Vite, un proxy local a DeepSeek (ver vite.config.ts). */
export const devTransport: Transport = async (system, user, maxTokens) => {
  const r = await fetch("/__dev/llm", {
    method: "POST",
    body: JSON.stringify({ system, user, maxTokens }),
  });
  if (!r.ok) throw new Error(await r.text());
  return r.text();
};

export async function devLlmAvailable(): Promise<boolean> {
  const r = await fetch("/__dev/llm");
  return r.ok;
}
