/**
 * A note: something the library did or found that the application may want to tell its user. Notes carry a stable
 * dotted `code` and plain `params`, never prose; the application translates them.
 */
export interface Note {
    /** A stable, dotted code such as `page.beyond-end`. */
    code: string;
    /** The values the message needs; plain JSON. */
    params?: Record<string, unknown>;
}

/** Makes a note. Parameters that are `undefined` are left out, so a note stays plain JSON. */
export function note(code: string, params?: Record<string, unknown>): Note {
    if (!params) return {code};
    const clean: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(params)) if (v !== undefined) clean[k] = v;
    return Object.keys(clean).length ? {code, params: clean} : {code};
}
