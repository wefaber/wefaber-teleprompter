import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type RefObject,
  type SetStateAction,
} from "react";
import { Coach, type Hint, type Live, type Prosody } from "./lib/coach";
import {
  hash,
  locate,
  reviewSection,
  sectionTones,
  type Located,
  type Review,
  type SectionStats,
  type SectionTone,
  type Transport,
} from "./lib/llm";
import { words, type Snapshot, type Tracker } from "./lib/match";
import type { Doc } from "./lib/script";
import type { Settings } from "./lib/settings";

export type Note = Review & { section: number; title: string; stats: SectionStats };

type Args = {
  doc: Doc;
  script: string;
  settings: Settings;
  tracker: RefObject<Tracker>;
  setSnap: Dispatch<SetStateAction<Snapshot>>;
  index: number;
  send: Transport | null;
};

const HINT_MS = 9_000;
/** Palabras nuevas antes de volver a preguntarle a DeepSeek dónde estamos. */
const LOCATE_EVERY = 10;
const LOCATE_CONFIDENCE = 0.7;

function useHintTimeout(hint: Hint | null, setHint: Dispatch<SetStateAction<Hint | null>>) {
  useEffect(() => {
    if (!hint) return;
    const id = setTimeout(() => setHint(null), HINT_MS);
    return () => clearTimeout(id);
  }, [hint, setHint]);
}

function useSectionTones({
  llm,
  send,
  script,
  doc,
  setTones,
  setLlmError,
  fail,
}: {
  llm: boolean;
  send: Transport | null;
  script: string;
  doc: Doc;
  setTones: Dispatch<SetStateAction<SectionTone[] | null>>;
  setLlmError: Dispatch<SetStateAction<string | null>>;
  fail: (e: unknown) => void;
}) {
  // Tonos por sección: una vez por guion, guardados por contenido.
  useEffect(() => {
    if (!llm || !send) return setTones(null);
    const key = `apuntador:tonos:${hash(script)}`;
    try {
      const cached = localStorage.getItem(key);
      if (cached) return setTones(JSON.parse(cached) as SectionTone[]);
    } catch {
      // Sin caché, se pide.
    }
    let alive = true;
    sectionTones(send, doc)
      .then((t) => {
        if (!alive) return;
        setTones(t);
        setLlmError(null);
        try {
          localStorage.setItem(key, JSON.stringify(t));
        } catch {
          // Idem.
        }
      })
      .catch(fail);
    return () => {
      alive = false;
    };
  }, [llm, send, script, doc, fail, setTones, setLlmError]);
}

function announceTone(
  section: number,
  tones: SectionTone[] | null,
  doc: Doc,
  show: (h: Hint | null) => void,
) {
  const tone = tones?.[section];
  if (!tone) return;
  const name = doc.sections[section]?.title ?? "";
  show({
    kind: "seccion",
    text: `${name}: ${tone.tone}. ${tone.tip}`,
    say: `${name}: ${tone.tone}`,
    t: Date.now(),
  });
}

function announceReview(
  prev: number,
  ctx: {
    tones: SectionTone[] | null;
    llm: boolean;
    send: Transport | null;
    said: RefObject<{ section: number; text: string }[]>;
    coach: RefObject<Coach>;
    doc: Doc;
    setNotes: Dispatch<SetStateAction<Note[]>>;
    fail: (e: unknown) => void;
  },
) {
  const text = ctx.said.current
    .filter((s) => s.section === prev)
    .map((s) => s.text)
    .join(" ");
  if (!ctx.llm || !ctx.send || words(text).length < 15) return;
  const stats = ctx.coach.current.summary(prev);
  reviewSection(ctx.send, ctx.doc, prev, text, stats, ctx.tones?.[prev])
    .then((r) => {
      if (!r.note && !r.tip) return;
      ctx.setNotes((n) => [
        ...n,
        { ...r, section: prev, title: ctx.doc.sections[prev]?.title ?? "", stats },
      ]);
    })
    .catch(ctx.fail);
}

function useSectionChange(args: {
  section: number;
  tones: SectionTone[] | null;
  llm: boolean;
  send: Transport | null;
  doc: Doc;
  show: (h: Hint | null) => void;
  fail: (e: unknown) => void;
  said: RefObject<{ section: number; text: string }[]>;
  coach: RefObject<Coach>;
  setNotes: Dispatch<SetStateAction<Note[]>>;
}) {
  const { section, tones, llm, send, doc, show, fail, said, coach, setNotes } = args;
  const prevSection = useRef(section);
  // Al cambiar de sección: devolución de la que terminó y tono de la nueva.
  useEffect(() => {
    const prev = prevSection.current;
    prevSection.current = section;
    if (prev === section) return;
    announceTone(section, tones, doc, show);
    announceReview(prev, { tones, llm, send, said, coach, doc, setNotes, fail });
  }, [section, tones, llm, send, doc, show, fail, said, coach, setNotes]);
}

type FinalContext = {
  doc: Doc;
  llm: boolean;
  send: Transport | null;
  tracker: RefObject<Tracker>;
  said: RefObject<{ section: number; text: string }[]>;
  pending: RefObject<number>;
  inflight: RefObject<boolean>;
  offTopic: RefObject<number>;
  coach: RefObject<Coach>;
  settingsRef: RefObject<Settings>;
  show: (h: Hint | null) => void;
  setLive: Dispatch<SetStateAction<Live>>;
  setSnap: Dispatch<SetStateAction<Snapshot>>;
  setLlmError: Dispatch<SetStateAction<string | null>>;
  fail: (e: unknown) => void;
};

function handleOffTopic(r: Located, ctx: FinalContext): boolean {
  if (!r.offTopic) return false;
  ctx.offTopic.current++;
  if (ctx.offTopic.current >= 3 && ctx.coach.current.allow("punto", Date.now())) {
    const next = ctx.doc.points[ctx.tracker.current.index]?.title;
    ctx.show({
      kind: "punto",
      text: `Hace un rato que no tocás los puntos. Seguís en: ${next}.`,
      say: `Volvé a: ${next}`,
      t: Date.now(),
    });
    ctx.offTopic.current = 0;
  }
  return true;
}

function applyJump(
  point: number,
  tr: Tracker,
  ctx: FinalContext,
  entry: { section: number; text: string },
  utterance: { section: number } | null,
) {
  // Vota como una frase más: el siguiente pasa, lo lejano espera
  // que lo que se diga después coincida.
  const snap = tr.propose(point, Date.now());
  if (snap.index === point) {
    // La frase era del punto nuevo: que cuente para su sección, no
    // para la devolución de la que se está cerrando.
    const moved = ctx.doc.points[point]?.section ?? entry.section;
    entry.section = moved;
    if (utterance) utterance.section = moved;
  }
  ctx.setSnap(snap);
}

function applyLocate(
  r: Located,
  ctx: FinalContext,
  asked: number,
  entry: { section: number; text: string },
  utterance: { section: number } | null,
) {
  ctx.setLlmError(null);
  if (handleOffTopic(r, ctx)) return;
  ctx.offTopic.current = 0;
  if (r.point === null || r.confidence < LOCATE_CONFIDENCE) return;
  const tr = ctx.tracker.current;
  // Si mientras tanto se movió por palabras clave o a mano, eso manda.
  if (tr.index !== asked) return;
  if (r.point !== tr.index && ctx.settingsRef.current.auto)
    applyJump(r.point, tr, ctx, entry, utterance);
  if (r.point === tr.index && r.bullets.length) ctx.setSnap(tr.cover(r.bullets));
}

function runFinal(text: string, prosody: Prosody | null, ctx: FinalContext) {
  const now = Date.now();
  const t = ctx.tracker.current;
  const sec = ctx.doc.points[t.index]?.section ?? 0;
  const entry = { section: sec, text };
  ctx.said.current.push(entry);
  if (ctx.said.current.length > 400) ctx.said.current.shift();

  const utterance = prosody
    ? { ...prosody, t: now, words: words(text).length, section: sec }
    : null;
  if (utterance) {
    const h = ctx.coach.current.push(utterance);
    if (ctx.settingsRef.current.coach) ctx.show(h);
    ctx.setLive(ctx.coach.current.live(now));
  }

  ctx.pending.current += words(text).length;
  if (!ctx.llm || !ctx.send || ctx.inflight.current || ctx.pending.current < LOCATE_EVERY) return;
  ctx.pending.current = 0;
  ctx.inflight.current = true;
  const asked = t.index;
  const before = ctx.said.current
    .slice(-3, -1)
    .map((s) => s.text)
    .join(" ");
  locate(ctx.send, ctx.doc, asked, before, text)
    .then((r) => applyLocate(r, ctx, asked, entry, utterance))
    .catch(ctx.fail)
    .finally(() => {
      ctx.inflight.current = false;
    });
}

export function useCoaching({ doc, script, settings, tracker, setSnap, index, send }: Args) {
  const coach = useRef(new Coach());
  const [hint, setHint] = useState<Hint | null>(null);
  const [live, setLive] = useState<Live>({ wpm: null, toneSt: null, spreadSt: null, ready: false });
  const [tones, setTones] = useState<SectionTone[] | null>(null);
  const [notes, setNotes] = useState<Note[]>([]);
  const [llmError, setLlmError] = useState<string | null>(null);

  const llm = settings.llm && send !== null;
  const said = useRef<{ section: number; text: string }[]>([]);
  const pending = useRef(0);
  const inflight = useRef(false);
  const offTopic = useRef(0);
  const settingsRef = useRef(settings);
  settingsRef.current = settings;

  const show = useCallback((h: Hint | null) => {
    if (h) setHint(h);
  }, []);

  useHintTimeout(hint, setHint);

  const fail = useCallback(
    (e: unknown) => setLlmError(e instanceof Error ? e.message : String(e)),
    [],
  );

  useSectionTones({ llm, send, script, doc, setTones, setLlmError, fail });

  const section = doc.points[index]?.section ?? 0;
  useSectionChange({ section, tones, llm, send, doc, show, fail, said, coach, setNotes });

  const onFinal = useCallback(
    (text: string, prosody: Prosody | null) => {
      runFinal(text, prosody, {
        doc,
        llm,
        send,
        tracker,
        said,
        pending,
        inflight,
        offTopic,
        coach,
        settingsRef,
        show,
        setLive,
        setSnap,
        setLlmError,
        fail,
      });
    },
    [doc, llm, send, tracker, setSnap, show, fail],
  );

  const reset = useCallback(() => {
    coach.current.reset();
    said.current = [];
    setNotes([]);
    setLive({ wpm: null, toneSt: null, spreadSt: null, ready: false });
  }, []);

  return {
    hint,
    dismissHint: () => setHint(null),
    notify: show,
    live,
    tones,
    notes,
    llmError,
    onFinal,
    reset,
  };
}
