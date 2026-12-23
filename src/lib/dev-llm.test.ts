import { afterEach, describe, expect, test } from "bun:test";
import { devLlmAvailable, devTransport } from "./dev-llm";

const original = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = original;
});

describe("dev-llm", () => {
  test("manda el pedido por POST y devuelve el texto", async () => {
    let seen: { url: string; init: RequestInit | undefined } | null = null;
    globalThis.fetch = (async (url: string | URL | Request, init?: RequestInit) => {
      seen = { url: String(url), init };
      return new Response('{"ok":true}', { status: 200 });
    }) as unknown as typeof fetch;
    const out = await devTransport("sistema", "usuario", 120);
    expect(out).toBe('{"ok":true}');
    expect(seen!.url).toBe("/__dev/llm");
    expect(seen!.init?.method).toBe("POST");
    expect(JSON.parse(String(seen!.init?.body))).toEqual({
      system: "sistema",
      user: "usuario",
      maxTokens: 120,
    });
  });

  test("propaga el error del proxy", async () => {
    globalThis.fetch = (async () =>
      new Response("Falta DEEPSEEK_API_KEY", { status: 503 })) as unknown as typeof fetch;
    await expect(devTransport("s", "u", 10)).rejects.toThrow("Falta DEEPSEEK_API_KEY");
  });

  test("dice si el proxy contesta", async () => {
    globalThis.fetch = (async () => new Response("ok", { status: 200 })) as unknown as typeof fetch;
    expect(await devLlmAvailable()).toBe(true);
    globalThis.fetch = (async () => new Response("", { status: 503 })) as unknown as typeof fetch;
    expect(await devLlmAvailable()).toBe(false);
  });
});
