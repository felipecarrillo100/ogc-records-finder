// Vendor profiles. Nothing in the core imports this entry point: an application that does not use a profile never loads one.
// EXPERIMENTAL: see `Profile` in the main entry point.
import type {Connection} from "../connect.js";
import type {Profile} from "../profile.js";

/**
 * ArcGIS Hub's search API (`hub.arcgis.com/api/search/v1`) keeps the address of a dataset's service in `properties.url`, not in a link
 * (measured in our recordings of the public Hub; see `spikes/FINDINGS.md`). This profile gives the access resolver that default.
 */
export const arcgisHub: Profile = {
    name: "arcgis-hub",
    description: "ArcGIS Hub search API: the data address is in `properties.url`.",
    detect(connection: Connection): boolean {
        try {
            const u = new URL(connection.landingUrl);
            return u.hostname.endsWith("arcgis.com") && /\/api\/search\//.test(u.pathname);
        } catch {
            return false;
        }
    },
    resolve: {propertyUrls: ["url"]},
    capabilities: () => ({"vendor:arcgis-hub/properties-url": {name: "vendor:arcgis-hub/properties-url", declared: "unknown", verified: "untested", evidence: "the service address of a record is in properties.url"}}),
};

/** Every profile this package ships. */
export const profiles: readonly Profile[] = [arcgisHub];

/**
 * The profiles whose `detect` says they match a connection. Detection only suggests: the application chooses, with `connect(url, {profile})`,
 * and sees a `profile.selected` note when it does.
 */
export function suggestProfiles(connection: Connection, candidates: readonly Profile[] = profiles): Profile[] {
    return candidates.filter((p) => { try { return !!p.detect?.(connection); } catch { return false; } });
}
