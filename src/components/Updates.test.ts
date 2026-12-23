import { expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

test("fuera de Tauri avisa que las actualizaciones son solo de la app instalada", async () => {
  const g = globalThis as unknown as { window?: unknown };
  const previous = g.window;
  g.window = {};
  try {
    const { Updates } = await import("./Updates");
    expect(renderToStaticMarkup(createElement(Updates))).toBe(
      '<p class="m-0 text-xs text-[var(--muted)]">Las actualizaciones llegan solo a la app instalada.</p>',
    );
  } finally {
    if (previous === undefined) delete g.window;
    else g.window = previous;
  }
});
