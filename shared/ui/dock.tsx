import { tweak } from "tangitweak";
import { useRef, useState } from "react";
import { useSnapshot } from "valtio";
import { MOD } from "./keys";
import { PALETTE_ATTR, trapTab } from "./modal-focus";

// -------------------------------------------------------------------------------------------------
// DOCK
// A palette opens in the middle of the page, modal, or docked to its left, right or bottom edge:
// then it's a panel and the page stays usable, pushed aside (see ./top-layer.ts). Each palette
// remembers its side, width and height, everywhere.
// -------------------------------------------------------------------------------------------------

export type DockSide = "center" | "left" | "right" | "bottom";

export const docks = tweak.globalStore("palette-docks", {
    sides: {} as Record<string, DockSide>,
    widths: {} as Record<string, number>,
    heights: {} as Record<string, number>,
});

const MIN_WIDTH = 320;
const DEFAULT_WIDTH = 480;
const MIN_HEIGHT = 200;
const DEFAULT_HEIGHT = 360;

export const dockSide = (name: string): DockSide => docks.sides[name] ?? "center";
const clampWidth = (width: number) => Math.round(Math.max(MIN_WIDTH, Math.min(width, window.innerWidth * 0.8)));
const clampHeight = (height: number) => Math.round(Math.max(MIN_HEIGHT, Math.min(height, window.innerHeight * 0.8)));
export const dockWidth = (name: string) => clampWidth(docks.widths?.[name] ?? DEFAULT_WIDTH);
export const dockHeight = (name: string) => clampHeight(docks.heights?.[name] ?? DEFAULT_HEIGHT);

/**
 * A palette's outermost element: a backdrop around it when centered (modal: Tab stays in it, a
 * click on the backdrop calls `onDismiss`), or a docked panel that leaves the page usable.
 */
export function PaletteFrame({ name, label, className, open, onDismiss, children, ...rest }: {
    /** The palette's name, as given to `mountOnTop`. */
    name: string;
    label: string;
    className: string;
    open: boolean;
    onDismiss: () => void;
    children: React.ReactNode;
} & Omit<React.HTMLAttributes<HTMLDivElement>, "className" | "children">) {
    const { sides, widths, heights } = useSnapshot(docks);
    const side = sides[name] ?? "center";
    const docked = side !== "center";
    const bottom = side === "bottom";
    const [dragSize, setDragSize] = useState<number | null>(null);
    const size = dragSize ?? (bottom ? clampHeight(heights?.[name] ?? DEFAULT_HEIGHT) : clampWidth(widths?.[name] ?? DEFAULT_WIDTH));
    const dockStyle = bottom ? { "--wt-dock-height": `${size}px` } : { "--wt-dock-width": `${size}px` };
    return (
        <div {...rest} className={className} style={{ ...(open ? undefined : { display: "none" }), ...(docked && dockStyle) } as React.CSSProperties}
            {...{ [PALETTE_ATTR]: "" }} data-wt-dock={docked ? side : undefined}
            role="dialog" aria-modal={!docked} aria-label={label}
            onKeyDown={(e) => {
                if (isCycleKey(e)) { e.preventDefault(); cycleDock(name); return; }
                if (!docked) trapTab(e);
            }}
            onMouseDown={(e) => { if (!docked && e.target === e.currentTarget) onDismiss(); }}>
            {children}
            {docked && <ResizeEdge side={side} size={size} onDrag={setDragSize}
                onDone={(s) => {
                    setDragSize(null);
                    if (bottom) (docks.heights ??= {})[name] = s;
                    else (docks.widths ??= {})[name] = s;
                }} />}
        </div>
    );
}

/** The docked panel's inner edge: drag to resize. */
function ResizeEdge({ side, size, onDrag, onDone }: { side: Exclude<DockSide, "center">; size: number; onDrag: (s: number | null) => void; onDone: (s: number) => void }) {
    const start = useRef<{ pos: number; size: number } | null>(null);
    const sizeAt = (e: React.PointerEvent) => side === "bottom"
        ? clampHeight(start.current!.size + (start.current!.pos - e.clientY))
        : clampWidth(start.current!.size + (side === "left" ? e.clientX - start.current!.pos : start.current!.pos - e.clientX));
    return (
        <div className="wt-dock-edge" title="Drag to resize"
            onPointerDown={(e) => { e.preventDefault(); e.currentTarget.setPointerCapture(e.pointerId); start.current = { pos: side === "bottom" ? e.clientY : e.clientX, size }; }}
            onPointerMove={(e) => { if (start.current) onDrag(sizeAt(e)); }}
            onPointerUp={(e) => { if (start.current) onDone(sizeAt(e)); start.current = null; }}
            onPointerCancel={() => { start.current = null; onDrag(null); }} />
    );
}

const SIDES: { side: DockSide; icon: string; title: string }[] = [
    { side: "left", icon: "◧", title: "Dock to the left: keep the page usable" },
    { side: "center", icon: "▣", title: "Center, over the page" },
    { side: "right", icon: "◨", title: "Dock to the right: keep the page usable" },
    { side: "bottom", icon: "⬓", title: "Dock to the bottom: keep the page usable" },
];

/** Mod+\ (⌘\ on Apple platforms, Ctrl+\ elsewhere): cycles the palette left → center → right → bottom. */
const isCycleKey = (e: React.KeyboardEvent) =>
    e.code === "Backslash" && (MOD === "⌘" ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey) && !e.altKey && !e.shiftKey;

function cycleDock(name: string) {
    const order = SIDES.map((s) => s.side);
    const next = order[(order.indexOf(dockSide(name)) + 1) % order.length];
    if (next === "center") delete docks.sides[name]; else docks.sides[name] = next;
}

/** Buttons that dock the palette `name` left, center, right or bottom; docked, `onClose` adds a × (no backdrop to click away). */
export function DockSwitch({ name, onClose }: { name: string; onClose?: () => void }) {
    const { sides } = useSnapshot(docks);
    const current = sides[name] ?? "center";
    return (
        <>
        <span className="wt-dock-switch" role="group" aria-label="Position" title={`${MOD}\\ cycles left, center, right, bottom`}>
            {SIDES.map(({ side, icon, title }) => (
                <button key={side} type="button" tabIndex={-1} title={`${title} (${MOD}\\ cycles)`} aria-pressed={current === side} className={`wt-dock-button ${current === side ? "on" : ""}`}
                    onMouseDown={(e) => e.preventDefault()}
                    onClick={() => { if (side === "center") delete docks.sides[name]; else docks.sides[name] = side; }}>{icon}</button>
            ))}
        </span>
        {onClose && current !== "center" && (
            <button type="button" className="wt-dock-close" title="Close (esc)" aria-label="Close"
                onMouseDown={(e) => e.preventDefault()} onClick={onClose}>×</button>
        )}
        </>
    );
}

/**
 * Styles for a docked {@link PaletteFrame} and {@link DockSwitch}, after the palette's own: the
 * backdrop lets the page through, its panel (the frame's first child) fills the edge.
 */
export const DOCK_CSS = `
[data-wt-dock] { background: transparent !important; padding: 0 !important; pointer-events: none; }
[data-wt-dock="left"] { align-items: stretch !important; justify-content: flex-start !important; }
[data-wt-dock="right"] { align-items: stretch !important; justify-content: flex-end !important; }
[data-wt-dock="bottom"] { align-items: flex-end !important; justify-content: stretch !important; }
[data-wt-dock] > :first-child { pointer-events: auto; box-sizing: border-box; max-width: none !important; max-height: none !important; border-radius: 0 !important; }
[data-wt-dock="left"] > :first-child, [data-wt-dock="right"] > :first-child { width: var(--wt-dock-width) !important; height: 100vh !important; }
[data-wt-dock="left"] > :first-child { box-shadow: 4px 0 24px rgba(0,0,0,.2) !important; border-right: 1px solid var(--wt-border-soft); }
[data-wt-dock="right"] > :first-child { box-shadow: -4px 0 24px rgba(0,0,0,.2) !important; border-left: 1px solid var(--wt-border-soft); }
[data-wt-dock="bottom"] > :first-child { width: 100vw !important; height: var(--wt-dock-height) !important; box-shadow: 0 -4px 24px rgba(0,0,0,.2) !important; border-top: 1px solid var(--wt-border-soft); }
.wt-dock-edge { pointer-events: auto; position: fixed; z-index: 1; }
[data-wt-dock="left"] > .wt-dock-edge, [data-wt-dock="right"] > .wt-dock-edge { top: 0; bottom: 0; width: 6px; cursor: ew-resize; }
[data-wt-dock="left"] > .wt-dock-edge { left: calc(var(--wt-dock-width) - 3px); }
[data-wt-dock="right"] > .wt-dock-edge { right: calc(var(--wt-dock-width) - 3px); }
[data-wt-dock="bottom"] > .wt-dock-edge { left: 0; right: 0; height: 6px; bottom: calc(var(--wt-dock-height) - 3px); cursor: ns-resize; }
.wt-dock-edge:hover, .wt-dock-edge:active { background: color-mix(in srgb, var(--wt-accent) 35%, transparent); }
.wt-dock-switch { flex: none; display: inline-flex; border: 1px solid var(--wt-border); border-radius: 6px; overflow: hidden; }
.wt-dock-switch button { margin: 0; padding: 1px 6px; border: 0; background: transparent; color: var(--wt-text-muted); font: 14px/18px system-ui, -apple-system, sans-serif; cursor: pointer; }
.wt-dock-switch button + button { border-left: 1px solid var(--wt-border); }
.wt-dock-switch button:hover { color: var(--wt-text); }
.wt-dock-switch button.on { background: var(--wt-green-bg); color: var(--wt-green); }
.wt-dock-close { flex: none; margin: 0 0 0 8px; padding: 1px 6px; border: 1px solid var(--wt-border); border-radius: 6px; background: transparent; color: var(--wt-text-muted); font: 14px/18px system-ui, -apple-system, sans-serif; cursor: pointer; }
.wt-dock-close:hover { color: var(--wt-text); background: var(--wt-fill-soft); }
.wt-dock-close:focus-visible { outline: 2px solid var(--wt-accent); outline-offset: 1px; }
`;
