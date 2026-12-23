import { useEffect, useRef, useState } from "react";
import {
  ACCEL_LABEL,
  engineBench,
  remoteCheck,
  shareInfo,
  shareStart,
  shareStop,
  speed,
  splitShare,
  type Accel,
  type EngineInfo,
  type Report,
  type ShareInfo,
} from "../lib/engine";
import type { Settings } from "../lib/settings";
import { Toggle } from "./controls";

type RemoteResult = { text: string; failed: boolean };

async function testRemote(
  url: string,
  key: string,
  setTesting: (value: boolean) => void,
  setResult: (value: RemoteResult | null) => void,
) {
  setResult(null);
  setTesting(true);
  try {
    const h = await remoteCheck(url, key);
    setResult({
      text: `Anda: ${h.name}${h.accel ? ` con ${ACCEL_LABEL[h.accel]}` : ""}.`,
      failed: false,
    });
  } catch (e) {
    setResult({ text: message(e), failed: true });
  } finally {
    setTesting(false);
  }
}

export const message = (e: unknown) => (e instanceof Error ? e.message : String(e));
const field =
  "rounded-control border border-[var(--edge)] bg-[var(--bg)] px-2 py-1.5 font-mono text-xs";
const button =
  "rounded-control border border-[var(--edge)] px-3 py-1.5 text-sm hover:bg-[var(--faint)] disabled:opacity-40";

/** Dirección y clave de la otra PC, y probar que contesta. */
function RemoteFields({
  settings,
  onChange,
  optional,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  optional: boolean;
}) {
  const [testing, setTesting] = useState(false);
  const [result, setResult] = useState<{ text: string; failed: boolean } | null>(null);

  // Lo que copia "Copiar" trae dirección y clave: al pegar en cualquiera de los
  // dos campos, cada una va a su lugar.
  const pasteShare = (e: React.ClipboardEvent) => {
    const both = splitShare(e.clipboardData.getData("text"));
    if (!both) return;
    e.preventDefault();
    setResult(null);
    onChange({ sttRemoteUrl: both.url, sttRemoteKey: both.key });
  };

  return (
    <div className="flex flex-col gap-2">
      <span>
        Otra PC {optional && <span className="text-xs text-[var(--muted)]">(opcional)</span>}
      </span>
      <input
        aria-label="Dirección de la otra PC"
        placeholder="https://pc.tailnet.ts.net:5191"
        value={settings.sttRemoteUrl}
        onPaste={pasteShare}
        onChange={(e) => {
          setResult(null);
          onChange({ sttRemoteUrl: e.target.value.trim() });
        }}
        className={field}
      />
      <input
        aria-label="Clave de la otra PC"
        placeholder="Clave"
        type="password"
        value={settings.sttRemoteKey}
        onPaste={pasteShare}
        onChange={(e) => {
          setResult(null);
          onChange({ sttRemoteKey: e.target.value.trim() });
        }}
        className={field}
      />
      <button
        type="button"
        className={`${button} self-start`}
        disabled={testing || !settings.sttRemoteUrl}
        onClick={() => void testRemote(settings.sttRemoteUrl, settings.sttRemoteKey, setTesting, setResult)}
      >
        {testing ? "Probando…" : "Probar"}
      </button>
      {result && (
        <p className={`m-0 text-xs${result.failed ? " text-[var(--color-signal)]" : ""}`}>
          {result.text}
        </p>
      )}
    </div>
  );
}

/** Prestar el reconocimiento de esta PC a otras de la tailnet. */
export function ShareThisPc() {
  const [share, setShare] = useState<ShareInfo | null>(null);
  const busy = useRef(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    void shareInfo()
      .then(setShare)
      .catch(() => {});
  }, []);

  if (!share) return null;

  const toggle = async (on: boolean) => {
    if (busy.current) return;
    busy.current = true;
    setError(null);
    try {
      setShare(await (on ? shareStart() : shareStop()));
    } catch (e) {
      setError(message(e));
    } finally {
      busy.current = false;
    }
  };

  const copy = () => {
    void navigator.clipboard
      .writeText(`${share.url ?? ""}
${share.key}`)
      .then(() => {
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      })
      .catch(() => {});
  };

  return (
    <div className="flex flex-col gap-2 border-t border-[var(--faint)] pt-3">
      <Toggle
        id="share"
        label="Compartir esta PC"
        hint="Otras PCs de la tailnet usan el reconocimiento de esta. Solo dentro de la tailnet, con clave."
        checked={share.on}
        onChange={(on) => void toggle(on)}
      />
      {share.on && (
        <div className="flex flex-col gap-1 text-xs">
          <span>En la otra PC, en Otra PC:</span>
          <code className="break-all rounded-tight bg-[var(--faint)] px-2 py-1">
            {share.url ?? "Tailscale no da el nombre de esta PC"}
          </code>
          <span className="flex items-center gap-2">
            <code className="min-w-0 flex-1 break-all rounded-tight bg-[var(--faint)] px-2 py-1">
              {share.key}
            </code>
            <button type="button" className={button} onClick={copy}>
              {copied ? "Copiado" : "Copiar"}
            </button>
          </span>
        </div>
      )}
      {error && <p className="m-0 text-xs text-[var(--color-signal)]">{error}</p>}
    </div>
  );
}

function TrialLine({
  t,
  best,
  slow,
}: {
  t: Report["trials"][number];
  best: string | null;
  slow: number;
}) {
  return (
    <span className={t.accel === best ? "font-bold" : "text-[var(--muted)]"}>
      {ACCEL_LABEL[t.accel]}: {speed(t.rtf, slow)}
      {t.accel === best && " · el que usa"}
      {t.error && ` (${t.error})`}
    </span>
  );
}

function MeasureButton({
  measuring,
  listening,
  report,
  onMeasure,
}: {
  measuring: boolean;
  listening: boolean;
  report: Report | null;
  onMeasure: () => void;
}) {
  return (
    <button
      type="button"
      className={`${button} mt-1 self-start`}
      disabled={measuring || listening}
      title={listening ? "Pausá la escucha para medir" : undefined}
      onClick={onMeasure}
    >
      {measuring
        ? "Midiendo… (unos segundos por acelerador)"
        : report
          ? "Medir de nuevo"
          : "Medir ahora"}
    </button>
  );
}

/** Qué tiene esta PC, cómo midió cada acelerador y volver a medir. */
export function HardwareReport({
  info,
  modelPresent,
  listening,
  onReport,
  onError,
}: {
  info: EngineInfo;
  modelPresent: boolean;
  listening: boolean;
  onReport: (r: Report | null) => void;
  onError: (text: string | null) => void;
}) {
  const [measuring, setMeasuring] = useState(false);
  const { hardware: hw, report, slowRtf: slow } = info;

  const measure = async () => {
    setMeasuring(true);
    onError(null);
    try {
      onReport(await engineBench());
    } catch (e) {
      onError(message(e));
    } finally {
      setMeasuring(false);
    }
  };

  return (
    <div className="flex flex-col gap-1 rounded-control bg-[var(--faint)] p-2 text-xs">
      <span>
        {hw.cpu || "CPU"} · {hw.threads} hilos · {Math.round(hw.ramGb)} GB
      </span>
      {hw.gpus.length > 0 && <span>GPU: {hw.gpus.join(", ")}</span>}
      {hw.npus.length > 0 && <span>NPU: {hw.npus.join(", ")}</span>}
      {report ? (
        report.trials.map((t) => <TrialLine key={t.accel} t={t} best={report.best} slow={slow} />)
      ) : (
        <span className="text-[var(--muted)]">
          {modelPresent
            ? "Sin medir: se mide solo la primera vez que escuchás."
            : "Sin el modelo bajado no se puede medir esta PC."}
        </span>
      )}
      {modelPresent && (
        <MeasureButton
          measuring={measuring}
          listening={listening}
          report={report}
          onMeasure={() => void measure()}
        />
      )}
    </div>
  );
}

export function AccelField({
  settings,
  report,
  onChange,
}: {
  settings: Settings;
  report: Report | null;
  onChange: (patch: Partial<Settings>) => void;
}) {
  if (settings.sttMode !== "local" || !report || report.trials.length <= 1) return null;
  return (
    <label htmlFor="stt-accel" className="flex flex-col gap-1">
      Acelerador
      <select
        id="stt-accel"
        value={settings.sttAccel}
        onChange={(e) => onChange({ sttAccel: e.target.value as Accel | "" })}
        className="rounded-control border border-[var(--edge)] bg-[var(--bg)] px-2 py-1.5"
      >
        <option value="">El más rápido de la medición</option>
        {report.trials.map((t) => (
          <option key={t.accel} value={t.accel}>
            {ACCEL_LABEL[t.accel]}
          </option>
        ))}
      </select>
    </label>
  );
}

export function ModeExtras({
  settings,
  onChange,
  info,
}: {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  info: EngineInfo | null;
}) {
  return (
    <>
      {(settings.sttMode === "remota" || settings.sttMode === "auto") && (
        <RemoteFields
          settings={settings}
          onChange={onChange}
          optional={settings.sttMode === "auto"}
        />
      )}

      {(settings.sttMode === "xai" || settings.sttMode === "auto") && (
        <p className="m-0 text-xs text-[var(--muted)]">
          xAI:{" "}
          {info?.xai
            ? "XAI_API_KEY presente."
            : "falta XAI_API_KEY en el entorno (se lee al abrir la app)."}{" "}
          Usa las claves del guion para no errarle a nombres y siglas.
        </p>
      )}
    </>
  );
}


