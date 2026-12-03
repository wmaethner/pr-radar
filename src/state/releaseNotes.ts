/** One line of a release's notes. `pr` is the pull request it came from, when the line links one. */
export interface NoteItem {
  text: string;
  pr: { number: number; url: string } | null;
}

export interface NoteSection {
  title: string;
  items: NoteItem[];
}

export interface Release {
  version: string;
  date: string | null;
  sections: NoteSection[];
}

/** release-please's section names, in the words a user would use. */
const TITLES: Record<string, string> = { Features: "New", "Bug Fixes": "Fixed" };

const LINK = /\[([^\]]*)\]\(([^)]*)\)/;
// Each item ends in link groups such as ([#57](url)) ([9b3f1cc](url)): the PR and the commit.
const TRAILING_LINKS = /(\s*\(\[[^\]]*\]\([^)]*\)\))+\s*$/;

function parseItem(line: string): NoteItem {
  const trailing = TRAILING_LINKS.exec(line)?.[0] ?? "";
  const links = [...trailing.matchAll(new RegExp(LINK, "g"))];
  const pr = links.find((l) => /^#\d+$/.test(l[1]));
  return {
    text: line.slice(0, line.length - trailing.length).replaceAll("**", "").trim(),
    pr: pr ? { number: Number(pr[1].slice(1)), url: pr[2] } : null,
  };
}

/** Reads release-please's CHANGELOG.md into releases, in file order (newest first). Anything it doesn't recognise is skipped. */
export function parseChangelog(text: string): Release[] {
  const releases: Release[] = [];
  for (const line of text.replace(/\r\n/g, "\n").split("\n")) {
    const heading = /^## \[?(\d+\.\d+\.\d+[^\s\]]*)\]?(?:\([^)]*\))?(?:\s+\((\d{4}-\d{2}-\d{2})\))?/.exec(line);
    if (heading) {
      releases.push({ version: heading[1], date: heading[2] ?? null, sections: [] });
      continue;
    }
    const release = releases.at(-1);
    if (!release) continue;
    const section = /^### (.+)$/.exec(line);
    if (section) {
      const name = section[1].trim();
      release.sections.push({ title: TITLES[name] ?? name, items: [] });
    } else if (/^[*-] /.test(line)) {
      release.sections.at(-1)?.items.push(parseItem(line.slice(2)));
    }
  }
  return releases.filter((r) => r.sections.some((s) => s.items.length > 0));
}

/** Negative, zero or positive as `a` is older than, the same as or newer than `b`. Ignores any "-pre" suffix. */
export function compareVersions(a: string, b: string): number {
  const parts = (v: string) => v.split("-")[0].split(".").map(Number);
  const [x, y] = [parts(a), parts(b)];
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] ?? 0) - (y[i] ?? 0);
    if (d !== 0) return d;
  }
  return 0;
}

/**
 * The releases to tell the user about, newest first: everything after `lastSeen` up to the running
 * version, so skipping 0.7 to 0.9 shows both. With no `lastSeen` (an install from before this was
 * recorded) only the running version's notes are shown.
 */
export function unseenReleases(releases: Release[], lastSeen: string | null, current: string): Release[] {
  return releases.filter((r) =>
    lastSeen === null ? r.version === current : compareVersions(r.version, lastSeen) > 0 && compareVersions(r.version, current) <= 0,
  );
}

/** Every release up to the running version, newest first, for reading the history on demand. */
export function releasesUpTo(releases: Release[], current: string): Release[] {
  return releases.filter((r) => compareVersions(r.version, current) <= 0);
}
