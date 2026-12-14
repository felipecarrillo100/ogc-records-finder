// The `time` member of a record: an instant or an interval, with the precision the server wrote.

/** How precisely a time value is written: `"2020"` is a year, not January 1st. */
export type TimePrecision = "year" | "month" | "day" | "minute" | "second" | "unknown";

/**
 * The time of a record. A record that says nothing about time has no `RecordTime` (it is `null`): that is different from an
 * interval with an open end, which says "until now or unknown".
 */
export interface RecordTime {
    /** `"instant"` for a date or timestamp, `"interval"` for an interval. */
    kind: "instant" | "interval";
    /** The start as written (`2020`, `2020-05-01`, `2020-05-01T10:00:00Z`). Absent for an instant, or an interval with an open start. */
    start?: string;
    /** The end as written. Absent for an interval with an open end. */
    end?: string;
    /** True when the interval has no start (`..`). */
    startOpen?: boolean;
    /** True when the interval has no end (`..`). */
    endOpen?: boolean;
    /** The value of an instant, as written. */
    instant?: string;
    /** The precision of the most precise value present. */
    precision: TimePrecision;
}

/** The precision a time string is written in. */
export function precisionOf(value: string): TimePrecision {
    if (/^\d{4}$/.test(value)) return "year";
    if (/^\d{4}-\d{2}$/.test(value)) return "month";
    if (/^\d{4}-\d{2}-\d{2}$/.test(value)) return "day";
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(Z|[+-]\d{2}:?\d{2})?$/.test(value)) return "minute";
    if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(\.\d+)?(Z|[+-]\d{2}:?\d{2})?$/.test(value)) return "second";
    return "unknown";
}

const ORDER: TimePrecision[] = ["year", "month", "day", "minute", "second"];
const finest = (values: string[]): TimePrecision => {
    let best = -1;
    for (const v of values) best = Math.max(best, ORDER.indexOf(precisionOf(v)));
    return best < 0 ? "unknown" : ORDER[best]!;
};
const text = (v: unknown): string | undefined => (typeof v === "string" && v.trim() ? v.trim() : undefined);
const isOpen = (v: unknown): boolean => v === ".." || v === "";

/**
 * Reads the `time` member of a record as the standard defines it: `{date}`, `{timestamp}` or `{interval: [start, end]}` with
 * `..` for an open end. Anything else, `null`, a missing member or an interval with nothing in it, is **no time**: `null`.
 * The original value stays on the record, so nothing is lost.
 */
export function readTime(value: unknown): RecordTime | null {
    if (!value || typeof value !== "object") return null;
    const o = value as Record<string, unknown>;
    const instant = text(o.date) ?? text(o.timestamp);
    if (instant) return {kind: "instant", instant, precision: precisionOf(instant)};
    if (Array.isArray(o.interval) && o.interval.length >= 2) {
        const [a, b] = o.interval as unknown[];
        const start = text(a), end = text(b);
        const startOpen = isOpen(a), endOpen = isOpen(b);
        if (!start && !end && !startOpen && !endOpen) return null;               // [null, null]: nothing said
        const t: RecordTime = {kind: "interval", precision: finest([start, end].filter((x): x is string => !!x))};
        if (start) t.start = start;
        if (end) t.end = end;
        if (startOpen) t.startOpen = true;
        if (endOpen) t.endOpen = true;
        return t;
    }
    return null;
}
