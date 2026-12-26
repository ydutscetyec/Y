"use client";

import { Box, RotateCcw, Square, Volume2, VolumeX } from "lucide-react";
import dynamic from "next/dynamic";
import { Component, useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { cn } from "@/lib/cn";
import { playClick, primeClicks } from "@/lib/click-sound";
import type { BuiltDesign } from "@/lib/geometry/types";
import { DesignSvg } from "./design-svg";
import type { HexMap } from "./model";
import type { View } from "./stage-3d";

const Stage3D = dynamic(() => import("./stage-3d"), { ssr: false });

let webgl: boolean | null = null;
function hasWebGL() {
  if (webgl === null) {
    try {
      const gl = document.createElement("canvas").getContext("webgl2");
      webgl = !!gl;
      gl?.getExtension("WEBGL_lose_context")?.loseContext();
    } catch {
      webgl = false;
    }
  }
  return webgl;
}
const noop = () => () => {};

class Guard extends Component<{ onFail: () => void; children: React.ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError = () => ({ failed: true });
  componentDidCatch() { this.props.onFail(); }
  render() { return this.state.failed ? null : this.props.children; }
}

const tool = "grid h-9 min-w-9 place-items-center rounded-md px-2.5 text-sm font-semibold text-navy transition-colors duration-150 hover:bg-sky aria-pressed:bg-navy aria-pressed:text-white";
const VIEWS: { key: View; label: string }[] = [{ key: "front", label: "Front" }, { key: "side", label: "Side" }, { key: "back", label: "Back" }];

/**
 * 2D and 3D views of one design object. Falls back to 2D by itself when WebGL is missing,
 * crashes or loses its context, so a weak phone can always finish an order.
 */
export function Preview({ design, colors, showRing, label, className, initial = "3d", controls = true, busy = false, zoom = true }: {
  design: BuiltDesign | null; colors: HexMap; showRing: boolean; label: string; className?: string; initial?: "2d" | "3d"; controls?: boolean; busy?: boolean; zoom?: boolean;
}) {
  const capable = useSyncExternalStore(noop, hasWebGL, () => true);
  const [failed, setFailed] = useState(false);
  const [wanted, setWanted] = useState(initial);
  const [view, setView] = useState<View>("angle");
  const [nonce, setNonce] = useState(0);
  const [sound, setSound] = useState(true);
  const [last, setLast] = useState(design);
  useEffect(() => { if (design) setLast(design); }, [design]);
  const shown = design ?? last; // keep the last good shape on screen while the name is invalid
  const can3d = capable && !failed;
  const mode = can3d ? wanted : "2d";
  const fail = useCallback(() => setFailed(true), []);
  const clicks = shown && shown.generator !== "name-keychain";
  // decode the click samples before anyone presses a key, so the first press
  // sounds the same as the rest
  useEffect(() => { if (clicks && sound) primeClicks(); }, [clicks, sound]);
  const go = (v: View) => { setView(v); setNonce((n) => n + 1); };

  return (
    <div className={cn("relative isolate overflow-hidden", className)}>
      {controls && (
        <div className="pointer-events-none absolute inset-0 z-10 flex flex-col items-start justify-between gap-2 p-3 *:pointer-events-auto sm:flex-row">
          <div role="group" aria-label="Preview type" className="flex gap-0.5 rounded-md bg-white p-1 shadow-pop">
            <button type="button" className={cn(tool, "flex gap-1.5")} aria-pressed={mode === "2d"} onClick={() => setWanted("2d")}><Square className="size-4" aria-hidden />2D</button>
            <button type="button" className={cn(tool, "flex gap-1.5 disabled:opacity-40")} aria-pressed={mode === "3d"} disabled={!can3d} onClick={() => setWanted("3d")}><Box className="size-4" aria-hidden />3D</button>
          </div>
          {mode === "3d" && (
            <div role="group" aria-label="Camera" className="flex gap-0.5 rounded-md bg-white p-1 shadow-pop">
              {VIEWS.map((v) => <button key={v.key} type="button" className={tool} aria-pressed={view === v.key} onClick={() => go(v.key)}>{v.label}</button>)}
              <button type="button" className={tool} onClick={() => go("angle")} aria-label="Reset camera" title="Reset camera"><RotateCcw className="size-4" /></button>
              {clicks && <button type="button" className={tool} onClick={() => setSound((s) => !s)} aria-label={sound ? "Mute key clicks" : "Turn on key clicks"}>{sound ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}</button>}
            </div>
          )}
        </div>
      )}
      <div className={cn("absolute inset-0 transition-opacity duration-200", !design && "opacity-40")}>
        {shown && mode === "3d" && (
          <Guard onFail={fail}>
            <Stage3D design={shown} colors={colors} showRing={showRing} view={view} nonce={nonce} onLost={fail} label={label} zoom={zoom}
              onPress={clicks ? () => { if (sound) playClick("down"); } : undefined}
              onRelease={clicks ? () => { if (sound) playClick("up"); } : undefined} />
          </Guard>
        )}
        {shown && mode === "2d" && (
          <div className="grid size-full place-items-center p-6 pt-16"><DesignSvg design={shown} colors={colors} showRing={showRing} title={label} className="max-h-full w-full max-w-3xl" /></div>
        )}
      </div>
      {(!shown || busy) && <div className="absolute bottom-4 left-1/2 z-10 -translate-x-1/2 rounded-md bg-white px-3 py-1.5 text-sm font-medium text-muted shadow-pop" role="status">{shown ? "Updating shape" : "Preparing preview"}</div>}
      {controls && !can3d && <p className="absolute inset-x-0 bottom-3 text-center text-sm text-muted">3D isn&apos;t supported on this device, so you&apos;re seeing the 2D view.</p>}
    </div>
  );
}
