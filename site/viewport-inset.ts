// -------------------------------------------------------------------------------------------------
// VIEWPORT INSET
// A palette docked to a side makes room with a margin on <html> (../shared/ui/top-layer.ts), but pages
// that lay themselves out in JS (Google Docs, Sheets…) size from the viewport: `innerWidth`, the root's
// `clientWidth` (the viewport's, whatever <html>'s size) or `visualViewport.width`, and keep their full
// width, shifted past the edge or under the panel. While a palette is docked, these report the viewport
// less the room it takes (<html>'s `data-wt-dock-inset`, in px), and the page hears a `resize` when that
// changes, to lay itself out again.
// -------------------------------------------------------------------------------------------------

export const DOCK_INSET_ATTR = "data-wt-dock-inset";

const inset = () => Math.max(0, Number(document.documentElement.getAttribute(DOCK_INSET_ATTR)) || 0);

/** Replaces the getter `prop` of `obj` (its own, else its prototype chain's) with `wrap(original)`. */
function wrapGetter<T extends object>(obj: T, prop: string, wrap: (get: () => number, self: T) => number) {
    let owner: object | null = obj;
    let desc: PropertyDescriptor | undefined;
    while (owner && !(desc = Object.getOwnPropertyDescriptor(owner, prop))) owner = Object.getPrototypeOf(owner);
    const get = desc?.get;
    if (!owner || !desc || !get) return;
    Object.defineProperty(owner, prop, { ...desc, get(this: T) { return wrap(() => get.call(this), this); } });
}

/** Site-world part (top frame; once per page: the getters outlive script saves, reading the attribute live). */
export function insetViewportForDock() {
    const narrower = (w: number) => Math.max(0, w - inset());
    wrapGetter(window, "innerWidth", (get) => narrower(get()));
    wrapGetter(Element.prototype, "clientWidth", (get, el) => (el === document.documentElement ? narrower(get()) : get()));
    if (window.visualViewport) wrapGetter(window.visualViewport, "width", (get) => narrower(get()));
    let last = inset();
    new MutationObserver(() => {
        const now = inset();
        if (now === last) return;
        last = now;
        window.dispatchEvent(new Event("resize"));
    }).observe(document.documentElement, { attributes: true, attributeFilter: [DOCK_INSET_ATTR] });
}
