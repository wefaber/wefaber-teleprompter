import { CameraOff } from "lucide-react";
import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from "react";
import { ratio, type CameraHint } from "../lib/camera";
import { PHONE_CAMERA, type Settings } from "../lib/settings";
import { useCameraAdvice, useDeviceCamera, usePhoneStream } from "./camera-stream";

type Props = {
  settings: Settings;
  onHint: (h: CameraHint) => void;
  /** Abrió: con qué tamaño ("1920x1080") o "" si no se pudo saber. */
  onOpen: (mode: string) => void;
  /** El video que se ve, para grabarlo; null al cerrarse. */
  onStream: (stream: MediaStream | null) => void;
  recording: boolean;
  /** Con el iPhone: su video (null hasta que llega) y qué mostrar mientras tanto. */
  phone: { stream: MediaStream | null; waiting: ReactNode } | null;
};

/** Cámaras y micrófonos que ve el sistema. Los nombres aparecen después del primer permiso. */
export function useMediaDevices(refresh: number): MediaDeviceInfo[] {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([]);
  useEffect(() => {
    const media = navigator.mediaDevices;
    if (!media?.enumerateDevices) return;
    const list = () =>
      void media
        .enumerateDevices()
        .then((all) =>
          setDevices(all.filter((d) => d.kind === "videoinput" || d.kind === "audioinput")),
        )
        .catch(() => {});
    list();
    media.addEventListener("devicechange", list);
    return () => media.removeEventListener("devicechange", list);
  }, [refresh]);
  return devices;
}

/** Ancho de la caja en CSS: lo usa también el texto para no quedar debajo. */
export function previewWidth(s: Settings): string {
  return `min(${s.cameraWidth}vw, calc(78vh * ${ratio(s.cameraFormat)}))`;
}

function cameraLayout(settings: Settings) {
  const r = ratio(settings.cameraFormat);
  const box: CSSProperties = { width: previewWidth(settings), aspectRatio: String(r) };
  const [v, h] = settings.cameraCorner.split("-") as ["arriba" | "abajo", "der" | "izq"];
  const place: CSSProperties = {
    [v === "arriba" ? "top" : "bottom"]: v === "arriba" ? "4.25rem" : "2.75rem",
    [h === "der" ? "right" : "left"]: "1.25rem",
  };

  const quarter = settings.cameraRotate === 90 || settings.cameraRotate === 270;
  const flip = settings.cameraMirror ? "scaleX(-1) " : "";
  const videoStyle: CSSProperties = quarter
    ? {
        // Rotada, la fuente ocupa el alto de la caja como ancho.
        position: "absolute",
        left: "50%",
        top: "50%",
        width: `${100 / r}%`,
        height: `${100 * r}%`,
        transform: `translate(-50%, -50%) ${flip}rotate(${settings.cameraRotate}deg)`,
      }
    : { width: "100%", height: "100%", transform: `${flip}rotate(${settings.cameraRotate}deg)` };
  return { box, place, videoStyle };
}

function CameraGuides({ settings, ready }: { settings: Settings; ready: boolean }) {
  if (!settings.cameraGuides || !ready) return null;
  return (
    <div className="pointer-events-none absolute inset-0" aria-hidden>
      {[1, 2].map((i) => (
        <div
          key={`v${i}`}
          className="absolute inset-y-0 w-px bg-white/35"
          style={{ left: `${(i * 100) / 3}%` }}
        />
      ))}
      {[1, 2].map((i) => (
        <div
          key={`h${i}`}
          className="absolute inset-x-0 h-px bg-white/35"
          style={{ top: `${(i * 100) / 3}%` }}
        />
      ))}
      {settings.cameraFormat === "9:16" && (
        <>
          {/* Lo que tapan el nombre, la descripción y los botones de un reel. */}
          <div className="absolute inset-x-0 top-0 h-[13%] bg-black/35" />
          <div className="absolute inset-x-0 bottom-0 h-[22%] bg-black/35" />
          <div className="absolute right-0 bottom-[22%] h-[30%] w-[14%] bg-black/25" />
        </>
      )}
    </div>
  );
}

function CameraCaptions({
  isPhone,
  ready,
  error,
  status,
  phone,
}: {
  isPhone: boolean;
  ready: boolean;
  error: string | null;
  status: string;
  phone: Props["phone"];
}) {
  return (
    <>
      {isPhone && !ready && !error && (
        <figcaption className="absolute inset-0 grid place-items-center text-center">
          {phone?.waiting}
        </figcaption>
      )}
      {(error || !ready) && !(isPhone && !error) && (
        <figcaption className="absolute inset-0 grid place-items-center p-4 text-center text-sm text-white/85">
          <span className="flex flex-col items-center gap-2">
            {error && <CameraOff className="size-6" aria-hidden />}
            {error ?? status}
          </span>
        </figcaption>
      )}
    </>
  );
}

/** La toma como va a quedar: recortada al formato, en una esquina. */
export function CameraPreview({ settings, onHint, onOpen, onStream, recording, phone }: Props) {
  const isPhone = settings.cameraDevice === PHONE_CAMERA;
  const video = useRef<HTMLVideoElement>(null);
  const [error, setError] = useState<string | null>(null);
  const [status, setStatus] = useState("Abriendo la cámara…");
  const [label, setLabel] = useState("");
  const [ready, setReady] = useState(false);
  const openRef = useRef(onOpen);
  openRef.current = onOpen;
  const streamRef = useRef(onStream);
  streamRef.current = onStream;

  useDeviceCamera({ settings, video, openRef, streamRef, setError, setStatus, setLabel, setReady });
  const phoneStream = phone?.stream ?? null;
  usePhoneStream({ isPhone, phoneStream, video, openRef, streamRef, setError, setLabel, setReady });
  useCameraAdvice(settings, ready, video, onHint);

  const { box, place, videoStyle } = cameraLayout(settings);

  return (
    <figure
      className={`absolute z-[var(--layer-camera)] m-0 overflow-hidden rounded-xl bg-black shadow-[0_12px_40px_rgb(0_0_0/0.25)] ${
        recording ? "ring-4 ring-[var(--color-signal)]" : "ring-1 ring-black/20"
      }`}
      style={{ ...box, ...place }}
      aria-label={label ? `Vista previa: ${label}` : "Vista previa de la cámara"}
    >
      {/* Mientras prueba tamaños no se muestra: serían destellos verdes. */}
      <video
        ref={video}
        muted
        playsInline
        className="block max-w-none object-cover"
        style={{ ...videoStyle, visibility: ready ? "visible" : "hidden" }}
      />

      <CameraGuides settings={settings} ready={ready} />
      <CameraCaptions isPhone={isPhone} ready={ready} error={error} status={status} phone={phone} />
    </figure>
  );
}
