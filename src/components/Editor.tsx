import { invoke } from "@tauri-apps/api/core";
import { open as pickFolder } from "@tauri-apps/plugin-dialog";
import {
  ClipboardCopy,
  Copy,
  FilePlus,
  FileUp,
  FolderOpen,
  RotateCcw,
  Trash2,
  X,
} from "lucide-react";
import { useMemo, useRef, useState } from "react";
import {
  BLANK_SCRIPT,
  activeScript,
  add,
  nameOf,
  remove,
  select,
  uniqueName,
  update,
  type Library,
} from "../lib/library";
import { parseScript } from "../lib/script";
import { inTauri } from "../lib/speech";
import { ConfirmActions, EditorBody } from "./EditorParts";

type Props = {
  library: Library;
  fallback: string;
  /** Guardar: los guiones como quedaron y cuál queda elegido. */
  onSave: (library: Library) => void;
  onClose: () => void;
};

const btn =
  "flex items-center gap-1.5 rounded-control px-3 py-1.5 hover:bg-[var(--faint)] disabled:opacity-40";

function useEditorState(library: Library) {
  const [work, setWork] = useState(library);
  const current = activeScript(work);
  const [draft, setDraft] = useState(current.text);
  const [name, setName] = useState(current.name);
  const [confirm, setConfirm] = useState<"ejemplo" | "borrar" | null>(null);
  const [copied, setCopied] = useState(false);
  const [folderError, setFolderError] = useState<string | null>(null);
  const file = useRef<HTMLInputElement>(null);
  const doc = useMemo(() => parseScript(draft), [draft]);

  /** La biblioteca con lo que se está escribiendo ya puesto en su guion. */
  const committed = (): Library => {
    const n = name.trim() || nameOf(draft);
    return current.text === draft && current.name === n
      ? work
      : update(work, current.id, { text: draft, name: n }, Date.now());
  };

  const load = (lib: Library) => {
    const s = activeScript(lib);
    setWork(lib);
    setDraft(s.text);
    setName(s.name);
    setConfirm(null);
  };

  return {
    work,
    current,
    draft,
    setDraft,
    name,
    setName,
    confirm,
    setConfirm,
    copied,
    setCopied,
    folderError,
    setFolderError,
    file,
    doc,
    committed,
    dirty: committed() !== library,
    load,
  };
}

type EditorState = ReturnType<typeof useEditorState>;

async function pickDeckFolder(): Promise<{ folder: string; text: string } | null | "missing"> {
  const folder = await pickFolder({ directory: true, title: "Carpeta de la presentación" });
  if (typeof folder !== "string") return null;
  const text = await invoke<string | null>("deck_open", { folder });
  return text === null ? "missing" : { folder, text };
}

function useEditorIo(state: EditorState) {
  const { draft, committed, load, setCopied, setFolderError } = state;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(draft);
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const open = (f: File | undefined) => {
    if (!f) return;
    void f.text().then((text) => {
      const base = f.name.replace(/\.(md|txt)$/i, "");
      const lib = committed();
      load(add(lib, uniqueName(lib, base || nameOf(text)), text, Date.now()));
    });
  };

  /** Una carpeta con guion.md y sus archivos: suma un guion que muestra diapositivas y videos. */
  const openFolder = async () => {
    setFolderError(null);
    try {
      const picked = await pickDeckFolder();
      if (picked === null) return;
      if (picked === "missing") {
        setFolderError("En esa carpeta no hay guion.md");
        return;
      }
      const lib = committed();
      const base = picked.folder.split(/[\\/]/).filter(Boolean).pop() ?? "";
      load(
        add(
          lib,
          uniqueName(lib, base || nameOf(picked.text)),
          picked.text,
          Date.now(),
          picked.folder,
        ),
      );
    } catch (e) {
      setFolderError(e instanceof Error ? e.message : String(e));
    }
  };

  return { copy, open, openFolder };
}

function useEditorCommands(
  state: EditorState,
  fallback: string,
  onSave: (library: Library) => void,
  onClose: () => void,
) {
  const { draft, name, current, committed, load, setDraft, setConfirm } = state;
  const save = () => onSave(committed());
  const createNew = () => {
    const lib = committed();
    load(add(lib, uniqueName(lib, "Guion nuevo"), BLANK_SCRIPT, Date.now()));
  };
  const duplicate = () => {
    const lib = committed();
    load(
      add(
        lib,
        uniqueName(lib, `${name.trim() || nameOf(draft)} (copia)`),
        draft,
        Date.now(),
        current.folder,
      ),
    );
  };
  const discard = () => {
    const lib = committed();
    load(remove(lib, current.id));
  };
  const useExample = () => {
    setDraft(fallback);
    setConfirm(null);
  };
  return { onClose, save, createNew, duplicate, discard, useExample };
}

function useEditorActions(
  state: EditorState,
  fallback: string,
  onSave: (library: Library) => void,
  onClose: () => void,
) {
  const io = useEditorIo(state);
  const commands = useEditorCommands(state, fallback, onSave, onClose);
  return { ...commands, ...io };
}

function useEditor({ library, fallback, onSave, onClose }: Props) {
  const state = useEditorState(library);
  const actions = useEditorActions(state, fallback, onSave, onClose);
  return { ...state, ...actions };
}

type EditorModel = ReturnType<typeof useEditor>;

function ScriptBar({ e }: { e: EditorModel }) {
  const { work, current, name, draft, confirm, setConfirm, committed, load, setName } = e;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label htmlFor="script-pick" className="sr-only">
        Guion
      </label>
      <select
        id="script-pick"
        value={current.id}
        onChange={(ev) => load(select(committed(), ev.target.value))}
        className="max-w-[16rem] rounded-control border border-[var(--edge)] bg-[var(--bg)] px-2 py-1.5 font-display font-bold"
      >
        {work.scripts.map((s) => (
          <option key={s.id} value={s.id}>
            {s.id === current.id ? name || s.name : s.name}
          </option>
        ))}
      </select>
      <label htmlFor="script-name" className="sr-only">
        Nombre
      </label>
      <input
        id="script-name"
        value={name}
        placeholder={nameOf(draft)}
        onChange={(ev) => setName(ev.target.value)}
        className="min-w-0 flex-1 rounded-control border border-[var(--edge)] bg-transparent px-2 py-1.5 sm:max-w-[16rem]"
      />
      <button type="button" className={btn} onClick={e.createNew}>
        <FilePlus className="size-4" /> Nuevo
      </button>
      <button type="button" className={btn} onClick={e.duplicate}>
        <Copy className="size-4" /> Duplicar
      </button>
      {confirm === "borrar" ? (
        <span className="flex items-center gap-1 rounded-control border border-[var(--edge)] px-2 py-1">
          ¿Borrar "{name || current.name}"?
          <ConfirmActions
            onYes={e.discard}
            onNo={() => setConfirm(null)}
            yesClass="rounded-tight px-2 py-0.5 font-bold text-[var(--color-signal)] hover:bg-[var(--faint)]"
          />
        </span>
      ) : (
        <button
          type="button"
          className={btn}
          disabled={work.scripts.length <= 1}
          onClick={() => setConfirm("borrar")}
          title={work.scripts.length <= 1 ? "Tiene que quedar al menos uno" : undefined}
        >
          <Trash2 className="size-4" /> Borrar
        </button>
      )}
      <span className="ml-auto font-mono text-xs tabular-nums text-[var(--muted)]">
        {e.doc.sections.length} secciones · {e.doc.points.length} puntos
      </span>
    </div>
  );
}

function FileBar({ e }: { e: EditorModel }) {
  const { current, confirm, setConfirm, copied, folderError, file } = e;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <input
        ref={file}
        type="file"
        accept=".md,.txt,text/markdown,text/plain"
        hidden
        onChange={(ev) => e.open(ev.target.files?.[0])}
      />
      <button type="button" onClick={() => file.current?.click()} className={btn}>
        <FileUp className="size-4" /> Abrir .md
      </button>
      {inTauri() && (
        <button type="button" onClick={() => void e.openFolder()} className={btn}>
          <FolderOpen className="size-4" /> Abrir carpeta
        </button>
      )}
      {folderError && (
        <span className="text-[var(--color-signal)]" role="alert">
          {folderError}
        </span>
      )}
      {current.folder && !folderError && (
        <span
          className="max-w-[18rem] truncate font-mono text-xs text-[var(--muted)]"
          title={current.folder}
        >
          {current.folder}
        </span>
      )}
      <button type="button" onClick={e.copy} className={btn}>
        <ClipboardCopy className="size-4" /> {copied ? "Copiado" : "Copiar"}
      </button>
      {confirm === "ejemplo" ? (
        <span className="flex items-center gap-1 rounded-control border border-[var(--edge)] px-2 py-1">
          ¿Reemplazar este por el de ejemplo?
          <ConfirmActions
            onYes={e.useExample}
            onNo={() => setConfirm(null)}
            yesClass="rounded-tight px-2 py-0.5 font-bold hover:bg-[var(--faint)]"
          />
        </span>
      ) : (
        <button type="button" onClick={() => setConfirm("ejemplo")} className={btn}>
          <RotateCcw className="size-4" /> Ejemplo
        </button>
      )}
      <span className="ml-auto flex items-center gap-2">
        <button
          type="button"
          disabled={!e.dirty}
          onClick={e.save}
          className="rounded-control bg-[var(--ink)] px-4 py-1.5 font-bold text-[var(--bg)] disabled:opacity-40"
        >
          Guardar
        </button>
        <button
          type="button"
          onClick={e.onClose}
          className="grid size-9 place-items-center rounded-full hover:bg-[var(--faint)]"
          aria-label="Cerrar sin guardar"
        >
          <X className="size-5" />
        </button>
      </span>
    </div>
  );
}

/**
 * Edita la biblioteca entera como un borrador: cambiar de guion, sumar o
 * borrar se aplica recién al guardar. Cerrar sin guardar no toca nada.
 */
export function Editor({ library, fallback, onSave, onClose }: Props) {
  const e = useEditor({ library, fallback, onSave, onClose });
  return (
    <div className="island absolute inset-4 z-30 flex flex-col overflow-hidden">
      <header className="flex flex-col gap-2 border-b border-[var(--faint)] px-5 py-3">
        <ScriptBar e={e} />
        <FileBar e={e} />
      </header>
      <EditorBody draft={e.draft} setDraft={e.setDraft} save={e.save} />
    </div>
  );
}
