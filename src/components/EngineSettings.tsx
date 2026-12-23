import { useEffect, useState } from "react";
import { engineInfo, type EngineInfo, type EngineMode } from "../lib/engine";
import type { Settings } from "../lib/settings";
import { inTauri } from "../lib/speech";
import { Segmented } from "./controls";
import { AccelField, HardwareReport, message, ModeExtras, ShareThisPc } from "./engine-parts";

type Props = {
  settings: Settings;
  onChange: (patch: Partial<Settings>) => void;
  modelPresent: boolean;
  listening: boolean;
};

const MODE_HINT: Record<EngineMode, string> = {
  auto: "Esta PC si le da la velocidad; si no, la otra PC; si no, xAI.",
  local: "Todo en esta PC: el audio no sale de acá.",
  remota: "Cada frase va a otra PC de la tailnet y vuelve el texto. No sale a internet.",
  xai: "Cada frase terminada va a xAI (Grok). Se paga por minuto; sin parciales para no pagar dos veces.",
};

/** Dónde se reconoce la voz: esta PC (y con qué), otra de la tailnet o xAI. */
export function EngineSettings({ settings, onChange, modelPresent, listening }: Props) {
  const [info, setInfo] = useState<EngineInfo | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!inTauri()) return;
    void engineInfo()
      .then(setInfo)
      .catch((e: unknown) => setError(message(e)));
  }, []);

  if (!inTauri())
    return (
      <p className="m-0 text-xs text-[var(--muted)]">
        En el navegador reconoce el propio navegador.
      </p>
    );

  const report = info?.report ?? null;

  return (
    <div className="flex flex-col gap-3 rounded-lg border border-[var(--edge)] p-3 text-sm">
      <span>Dónde se reconoce</span>
      <Segmented<EngineMode>
        label="Dónde se reconoce"
        value={settings.sttMode}
        options={[
          { value: "auto", label: "Automático" },
          { value: "local", label: "Esta PC" },
          { value: "remota", label: "Otra PC" },
          { value: "xai", label: "xAI" },
        ]}
        onChange={(v) => onChange({ sttMode: v })}
      />
      <p className="m-0 text-xs text-[var(--muted)]">{MODE_HINT[settings.sttMode]}</p>

      {info && (
        <HardwareReport
          info={info}
          modelPresent={modelPresent}
          listening={listening}
          onReport={(r) => setInfo((i) => (i ? { ...i, report: r } : i))}
          onError={setError}
        />
      )}

      <AccelField settings={settings} report={report} onChange={onChange} />

      <ModeExtras settings={settings} onChange={onChange} info={info} />

      {modelPresent && <ShareThisPc />}

      {error && <p className="m-0 text-xs text-[var(--color-signal)]">{error}</p>}
    </div>
  );
}
