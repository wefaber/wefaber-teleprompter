import { useEffect, useRef, type Dispatch, type RefObject, type SetStateAction } from "react";
import {
  CameraCoach,
  analyzeFrame,
  cropRect,
  isEmptyFrame,
  modeOrder,
  parseMode,
  type CameraHint,
} from "../lib/camera";
import { PHONE_CAMERA, type Settings } from "../lib/settings";

/** Cada cuánto se mira un cuadro para los consejos. */
const ANALYZE_MS = 1_500;
/** Lado largo del cuadro que se analiza: alcanza y no pesa. */
const ANALYZE_PX = 160;
/** Cuánto se espera un cuadro con imagen antes de probar otro tamaño. */
const PROBE_MS = 1_800;
/** El tamaño que anduvo la última vez: se prueba primero. */
const LAST_MODE = "apuntador:camara:modo";

function describe(e: unknown): string {
  const name = e instanceof DOMException ? e.name : "";
  if (name === "NotAllowedError") return "Sin permiso para usar la cámara.";
  if (name === "NotFoundError") return "No encuentro esa cámara. Elegí otra en Ajustes → Cámara.";
  if (name === "NotReadableError") return "La cámara está ocupada por otra app.";
  return e instanceof Error ? e.message : "No pude abrir la cámara.";
}

function readLast(): string {
  try {
    return localStorage.getItem(LAST_MODE) ?? "";
  } catch {
    return "";
  }
}

function saveLast(mode: string): void {
  try {
    localStorage.setItem(LAST_MODE, mode);
  } catch {
    // La próxima vez vuelve a probar.
  }
}

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
const isOverconstrained = (e: unknown) =>
  e instanceof DOMException && e.name === "OverconstrainedError";

/** Espera un cuadro que no sea el verde vacío de una cámara virtual. */
async function hasImage(v: HTMLVideoElement, alive: () => boolean): Promise<boolean> {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 36;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  if (!ctx) return true;
  const until = performance.now() + PROBE_MS;
  while (performance.now() < until && alive()) {
    await sleep(250);
    if (v.readyState < 2 || !v.videoWidth) continue;
    ctx.drawImage(v, 0, 0, canvas.width, canvas.height);
    if (!isEmptyFrame(ctx.getImageData(0, 0, canvas.width, canvas.height))) return true;
  }
  return false;
}

type CameraSetters = {
  setError: Dispatch<SetStateAction<string | null>>;
  setStatus: Dispatch<SetStateAction<string>>;
  setLabel: Dispatch<SetStateAction<string>>;
  setReady: Dispatch<SetStateAction<boolean>>;
};

function applyOpenResult(
  mode: string | null,
  settings: Settings,
  setters: Pick<CameraSetters, "setError" | "setReady">,
  openRef: RefObject<(mode: string) => void>,
  streamRef: RefObject<(stream: MediaStream | null) => void>,
  stream: MediaStream | null,
) {
  if (mode === null) {
    setters.setError(
      settings.cameraMode
        ? `En ${settings.cameraMode} la imagen sale verde. Poné la misma resolución que en el cliente de DroidCam, o Automática.`
        : "La cámara abre pero no manda imagen. Fijate que el teléfono esté conectado en el cliente de DroidCam.",
    );
    return;
  }
  setters.setReady(true);
  openRef.current(mode);
  streamRef.current(stream);
}

async function probeModes(
  device: MediaTrackConstraints,
  settings: Settings,
  alive: () => boolean,
  attempt: (constraints: MediaTrackConstraints) => Promise<boolean>,
  setStatus: (status: string) => void,
): Promise<string | null> {
  const modes = settings.cameraMode ? [settings.cameraMode] : modeOrder([readLast()]);
  for (const mode of modes) {
    const size = parseMode(mode);
    if (!size || !alive()) continue;
    setStatus(`Probando ${mode}…`);
    try {
      if (
        await attempt({ ...device, width: { exact: size.width }, height: { exact: size.height } })
      ) {
        if (!settings.cameraMode) saveLast(mode);
        return mode;
      }
    } catch (e) {
      if (!isOverconstrained(e)) throw e;
    }
  }
  // Sin tamaño fijo, lo que la cámara quiera.
  if (settings.cameraMode || !alive()) return null;
  return (await attempt({ ...device })) ? "" : null;
}

export function useDeviceCamera({
  settings,
  video,
  openRef,
  streamRef,
  setError,
  setStatus,
  setLabel,
  setReady,
}: CameraSetters & {
  settings: Settings;
  video: RefObject<HTMLVideoElement | null>;
  openRef: RefObject<(mode: string) => void>;
  streamRef: RefObject<(stream: MediaStream | null) => void>;
}) {
  // DroidCam dice que da varios tamaños pero manda uno solo, el que tenga el
  // cliente; pedirle otro devuelve cuadros verdes. Se prueba hasta que llega
  // imagen de verdad.
  useEffect(() => {
    if (settings.cameraDevice === PHONE_CAMERA) return;
    let stream: MediaStream | null = null;
    let alive = true;
    const isAlive = () => alive;
    setError(null);
    setReady(false);
    setStatus("Abriendo la cámara…");
    const media = navigator.mediaDevices;
    if (!media?.getUserMedia) {
      setError("Esta vista no tiene acceso a cámaras.");
      return;
    }
    const device = settings.cameraDevice ? { deviceId: { exact: settings.cameraDevice } } : {};

    const attempt = async (constraints: MediaTrackConstraints): Promise<boolean> => {
      const s = await media.getUserMedia({ audio: false, video: constraints });
      const v = video.current;
      if (!alive || !v) {
        s.getTracks().forEach((t) => t.stop());
        return false;
      }
      v.srcObject = s;
      await v.play().catch(() => {});
      if (await hasImage(v, isAlive)) {
        stream = s;
        setLabel(s.getVideoTracks()[0]?.label ?? "");
        return true;
      }
      s.getTracks().forEach((t) => t.stop());
      v.srcObject = null;
      return false;
    };

    probeModes(device, settings, isAlive, attempt, setStatus)
      .then((mode) => {
        if (!alive) return;
        applyOpenResult(mode, settings, { setError, setReady }, openRef, streamRef, stream);
      })
      .catch((e: unknown) => alive && setError(describe(e)));
    return () => {
      alive = false;
      streamRef.current(null);
      stream?.getTracks().forEach((t) => t.stop());
      const v = video.current;
      if (v?.srcObject instanceof MediaStream) v.srcObject.getTracks().forEach((t) => t.stop());
    };
  }, [settings.cameraDevice, settings.cameraMode]);
}

export function usePhoneStream({
  isPhone,
  phoneStream,
  video,
  openRef,
  streamRef,
  setError,
  setLabel,
  setReady,
}: Pick<CameraSetters, "setError" | "setLabel" | "setReady"> & {
  isPhone: boolean;
  phoneStream: MediaStream | null;
  video: RefObject<HTMLVideoElement | null>;
  openRef: RefObject<(mode: string) => void>;
  streamRef: RefObject<(stream: MediaStream | null) => void>;
}) {
  // El iPhone: el video llega armado por WebRTC, no hay tamaños que probar.
  useEffect(() => {
    if (!isPhone) return;
    const v = video.current;
    if (!v) return;
    setError(null);
    setReady(false);
    setLabel("iPhone");
    if (!phoneStream) {
      v.srcObject = null;
      streamRef.current(null);
      return;
    }
    v.srcObject = phoneStream;
    const shown = () => {
      setReady(true);
      openRef.current("");
      streamRef.current(phoneStream);
    };
    v.addEventListener("loadeddata", shown, { once: true });
    void v.play().catch(() => {});
    return () => v.removeEventListener("loadeddata", shown);
  }, [isPhone, phoneStream]);
}

export function useCameraAdvice(
  settings: Settings,
  ready: boolean,
  video: RefObject<HTMLVideoElement | null>,
  onHint: (h: CameraHint) => void,
) {
  // Consejos: un cuadro chico cada tanto, del recorte que se ve.
  const context = useRef({
    brightness: settings.brightness,
    aspect: settings.cameraFormat,
    rotate: settings.cameraRotate,
  });
  context.current = {
    brightness: settings.brightness,
    aspect: settings.cameraFormat,
    rotate: settings.cameraRotate,
  };
  const hintRef = useRef(onHint);
  hintRef.current = onHint;
  useEffect(() => {
    if (!settings.cameraAdvice || !ready) return;
    const coach = new CameraCoach();
    const canvas = document.createElement("canvas");
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) return;
    const id = setInterval(() => {
      const v = video.current;
      if (!v || v.readyState < 2 || document.hidden || !v.videoWidth) return;
      const { aspect, rotate, brightness } = context.current;
      const crop = cropRect(v.videoWidth, v.videoHeight, aspect, rotate);
      const scale = ANALYZE_PX / Math.max(crop.w, crop.h);
      canvas.width = Math.max(1, Math.round(crop.w * scale));
      canvas.height = Math.max(1, Math.round(crop.h * scale));
      ctx.drawImage(v, crop.x, crop.y, crop.w, crop.h, 0, 0, canvas.width, canvas.height);
      const frame = ctx.getImageData(0, 0, canvas.width, canvas.height);
      const hint = coach.push(analyzeFrame(frame), Date.now(), { brightness });
      if (hint) hintRef.current(hint);
    }, ANALYZE_MS);
    return () => clearInterval(id);
  }, [settings.cameraAdvice, ready]);
}
