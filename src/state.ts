// Out-of-sight state of a connection: the transport and the profile object. Kept off the data so a `Connection` stays plain JSON.
import {RecordsError} from "./errors.js";
import type {Profile} from "./profile.js";
import type {Transport} from "./transport.js";

const TRANSPORT = Symbol.for("ogc-records-finder.transport");
const PROFILE = Symbol.for("ogc-records-finder.profile");

type Holder = Record<symbol, unknown>;

/** @internal The transport attached to a connection. Throws when the object is not one made by `connect`. */
export function transportOf(connection: object): Transport {
    const t = (connection as Holder)[TRANSPORT] as Transport | undefined;
    if (!t) throw new RecordsError({code: "request.invalid", params: {field: "connection", reason: "not-a-connection"}});
    return t;
}

/** @internal Attaches a transport to a connection, out of sight of JSON and `Object.keys`. */
export function attachTransport(connection: object, transport: Transport): void {
    Object.defineProperty(connection, TRANSPORT, {value: transport, enumerable: false});
}

/** @internal The profile chosen for a connection, if any. */
export function profileOf(connection: object): Profile | undefined {
    return (connection as Holder)[PROFILE] as Profile | undefined;
}

/** @internal Attaches the chosen profile to a connection. */
export function attachProfile(connection: object, profile: Profile): void {
    Object.defineProperty(connection, PROFILE, {value: profile, enumerable: false});
}
