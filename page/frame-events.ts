import { tweak } from "tangitweak";
import { subscribe } from "valtio";
import type { SiteEvent } from "../domain/types";
import { newId } from "../shared/util/id";

// -------------------------------------------------------------------------------------------------
// FRAME EVENTS
// The page's log (a tab store) has one writer, the top frame: an iframe's edits to its arrays would
// merge with the top frame's, by index, into holes. An iframe posts what its site patch reports here
// instead, through a page store (shared by all the page's frames), each batch under a key of its own
// (an object's keys merge where an array's indexes don't); the top frame takes them, in order, into
// the log.
// -------------------------------------------------------------------------------------------------

interface Batch {
    at: number;
    /** Its order among its frame's batches posted in the same millisecond. */
    n: number;
    events: SiteEvent[];
}

/** Waiting batches past this (no top frame takes them: it isn't a page TangiRay runs on) aren't posted. */
const MAX_WAITING = 200;

/** The batches waiting for the top frame, by id. */
const outbox = tweak.pageStore<{ batches: Record<string, Batch> }>({ batches: {} });

let posted = 0;

/** In an iframe: sends `events` to the top frame's log (before it runs too: it takes the waiting ones first). */
export function postFrameEvents(events: readonly SiteEvent[]) {
    if (!events.length || Object.keys(outbox.batches).length >= MAX_WAITING) return;
    outbox.batches[newId()] = { at: Date.now(), n: ++posted, events: JSON.parse(JSON.stringify(events)) };
}

/** `tweak.onPage` body part, in the top frame: passes the iframes' events to `record`, oldest first. */
export function takeFrameEvents(ctx: TangiTweak.RunCtx, record: (events: readonly SiteEvent[]) => void) {
    const take = () => {
        const waiting = Object.entries(outbox.batches).sort(([, a], [, b]) => a.at - b.at || a.n - b.n);
        for (const [id, batch] of waiting) {
            const events: SiteEvent[] = JSON.parse(JSON.stringify(batch.events));
            delete outbox.batches[id];
            record(events);
        }
    };
    take();
    ctx.signal.addEventListener("abort", subscribe(outbox, take));
}
