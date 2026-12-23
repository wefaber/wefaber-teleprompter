import { describe, expect, test } from "bun:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { parseScript } from "../lib/script";
import { DEFAULTS } from "../lib/settings";
import { Stage } from "./Stage";

describe("Stage", () => {
  const doc = parseScript(`# Inicio
## Bienvenida
claves: hola
- Primera
- Segunda
nota: Aclaración
## Cierre
- Fin
`);

  test("muestra el punto actual, sus viñetas y el que sigue", () => {
    const html = renderToStaticMarkup(
      createElement(Stage, {
        doc,
        index: 0,
        covered: new Set<number>([0]),
        settings: DEFAULTS,
        tones: null,
        reserve: null,
      }),
    );
    expect(html).toContain("Bienvenida");
    expect(html).toContain("Primera");
    expect(html).toContain("(dicho)");
    expect(html).toContain("Aclaración");
    expect(html).toContain("Lo que sigue");
    expect(html).toContain("Cierre");
  });

  test("sin guion avisa que está vacío", () => {
    const empty = parseScript("hola");
    const html = renderToStaticMarkup(
      createElement(Stage, {
        doc: empty,
        index: 5,
        covered: new Set<number>(),
        settings: DEFAULTS,
        tones: null,
        reserve: null,
      }),
    );
    expect(html).toContain("El guion está vacío");
  });
});
