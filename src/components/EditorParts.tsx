export function ConfirmActions({
  onYes,
  onNo,
  yesClass,
}: {
  onYes: () => void;
  onNo: () => void;
  yesClass: string;
}) {
  return (
    <>
      <button type="button" onClick={onYes} className={yesClass}>
        Sí
      </button>
      <button
        type="button"
        onClick={onNo}
        className="rounded-tight px-2 py-0.5 hover:bg-[var(--faint)]"
      >
        No
      </button>
    </>
  );
}

export function EditorBody({
  draft,
  setDraft,
  save,
}: {
  draft: string;
  setDraft: (value: string) => void;
  save: () => void;
}) {
  return (
    <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[1fr_20rem]">
      <label htmlFor="script" className="sr-only">
        Texto del guion
      </label>
      <textarea
        id="script"
        value={draft}
        spellCheck={false}
        onChange={(ev) => setDraft(ev.target.value)}
        onKeyDown={(ev) => {
          if ((ev.ctrlKey || ev.metaKey) && ev.key === "s") {
            ev.preventDefault();
            save();
          }
        }}
        className="scroll min-h-0 resize-none border-0 bg-transparent p-5 font-mono text-script leading-relaxed outline-none"
      />
      <aside className="scroll hidden border-l border-[var(--faint)] p-5 text-sm md:block">
        <h3 className="eyebrow m-0 mb-3 text-caption font-bold text-[var(--muted)]">Formato</h3>
        <pre className="m-0 whitespace-pre-wrap rounded-control bg-[var(--faint)] p-3 font-mono text-xs leading-relaxed">
          {
            "# Sección\n## Punto\nclaves: mcp, agente, eme ce pe\n- Viñeta\nnota: recordatorio\ndiapo: media/portada.png\nvideo: media/demo.mp4 0:12-0:40 auto"
          }
        </pre>
        <ul className="mt-4 flex flex-col gap-2 pl-4 text-[var(--muted)]">
          <li>
            Las <strong className="text-[var(--ink)]">claves</strong> son lo que vas a decir de
            verdad. Pueden ser frases, separadas por comas.
          </li>
          <li>Si una sigla se transcribe rara, sumá cómo suena: "eme ce pe".</li>
          <li>El título y las viñetas también cuentan, con menos peso.</li>
          <li>Las notas se ven en naranja y no se usan para seguir.</li>
          <li>
            <strong className="text-[var(--ink)]">diapo</strong> y{" "}
            <strong className="text-[var(--ink)]">video</strong> son lo que ve el público (P). Los
            archivos salen de la carpeta del guion: "Abrir carpeta" con un guion.md adentro.
          </li>
          <li>
            El video arranca solo con <code>auto</code>; el rango (0:12-0:40) es opcional.
          </li>
          <li>El guion que está elegido al guardar es el que se usa.</li>
          <li>Ctrl+S guarda.</li>
        </ul>
      </aside>
    </div>
  );
}
