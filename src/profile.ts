// Layer 4: profiles. The one place where a vendor's deviation from the standard may live (docs/ARCHITECTURE-draft.md section 8.1).
// This file holds only the interface: the core applies the hooks, and implementations live in `ogc-records-finder/profiles`.
// EXPERIMENTAL: the hook interface may change until a second profile has used it (decision D15).
import type {Capability} from "./capabilities.js";
import type {Connection} from "./connect.js";
import {profileOf} from "./state.js";
import type {RecordItem} from "./record.js";

/** A request a profile may change before it is sent. Plain data. */
export interface ProfileRequest {
    /** The URL that would be sent. */
    url: string;
    /** The HTTP method. */
    method: "GET" | "POST";
    /** A body, for `POST`. */
    body?: string;
    /** Headers to add (public ones, such as `content-type`). */
    headers?: Record<string, string>;
}

/** What a profile gives a client to pass to the access resolver. Mirrors the members of the resolver's `ResolveOptions` that a profile may set. */
export interface ProfileResolveDefaults {
    /** Members of `properties` that hold a link. */
    propertyUrls?: string[];
}

/**
 * A named bundle of small hooks, each optional, that scopes what a vendor does differently. Hooks get and return plain data.
 * A profile is chosen by the application (`connect(url, {profile})`); detection only suggests it. Every effect becomes a note.
 */
export interface Profile {
    /** The profile's name, such as `arcgis-hub`. Vendor capabilities are named `vendor:<name>/<capability>`. */
    name: string;
    /** What it is for. */
    description?: string;
    /** Does this connection look like a server this profile is for? Used only to suggest the profile. */
    detect?(connection: Connection): boolean;
    /** Changes a request before it is sent. Return `undefined` to leave it. */
    request?(request: ProfileRequest, connection: Connection): ProfileRequest | undefined;
    /** Adjusts a record after it is read. Return `undefined` to leave it. */
    read?(record: RecordItem, connection: Connection): RecordItem | undefined;
    /** Capabilities the vendor adds. Their names must start with `vendor:<name>/`. */
    capabilities?(connection: Connection): Record<string, Capability>;
    /** Defaults for the access resolver. */
    resolve?: ProfileResolveDefaults;
}

/** What the profile of a connection gives the access resolver: spread it into the options of `resolveAccess`. Empty when no profile was chosen. */
export function profileResolveDefaults(connection: Connection): ProfileResolveDefaults {
    return profileOf(connection)?.resolve ?? {};
}
