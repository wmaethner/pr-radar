import { useEffect, useMemo, useState } from "react";
import changelog from "../../CHANGELOG.md?raw";
import { parseChangelog, releasesUpTo, unseenReleases, type Release } from "../state/releaseNotes";
import type { Config } from "../store/config";

const RELEASES = parseChangelog(changelog);

/**
 * Release notes for the version the app is running. The first start after an update opens them
 * once, with everything since the last version the user saw; `openHistory` shows them all again.
 * The notes are the CHANGELOG.md compiled into the app, so they always match the installed version.
 */
export function useReleaseNotes(config: Config | null, update: (next: Config) => Promise<void>, version: string) {
  // What is on screen: null = closed. Opened by an update, or by the user for the whole history.
  const [shown, setShown] = useState<Release[] | null>(null);
  const [checked, setChecked] = useState(false);

  const lastSeen = config?.lastSeenVersion;
  const fresh = config !== null && config.lastSeenVersion === null && config.repos.length === 0;
  const unseen = useMemo(
    () => (config && version ? unseenReleases(RELEASES, config.lastSeenVersion, version) : []),
    [config, version],
  );

  // Once per start, when the config and version are known.
  // biome-ignore lint/correctness/useExhaustiveDependencies: decide once per start; later config edits must not reopen the notes
  useEffect(() => {
    if (!config || !version || checked) return;
    setChecked(true);
    if (config.lastSeenVersion === version) return;
    // A first install has nothing to catch up on; a version with no notes has nothing to show.
    if (fresh || unseen.length === 0) update({ ...config, lastSeenVersion: version });
    else setShown(unseen);
  }, [config, version, checked]);

  const close = () => {
    setShown(null);
    if (config && version && lastSeen !== version) update({ ...config, lastSeenVersion: version });
  };

  return {
    releases: shown,
    close,
    openHistory: () => setShown(releasesUpTo(RELEASES, version)),
  };
}
