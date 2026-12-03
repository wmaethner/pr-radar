import { describe, expect, it } from "vitest";
import { compareVersions, parseChangelog, releasesUpTo, unseenReleases } from "./releaseNotes";

const CHANGELOG = `# Changelog

## [0.8.0](https://github.com/o/r/compare/v0.7.0...v0.8.0) (2026-12-01)


### Features

* check out a PR's branch ([#57](https://github.com/o/r/issues/57)) ([9b3f1cc](https://github.com/o/r/commit/9b3f1cc))
* **ui:** show \`labels\` ([#60](https://github.com/o/r/issues/60)) ([2c78b54](https://github.com/o/r/commit/2c78b54))


### Bug Fixes

* open repos in a new window ([#55](https://github.com/o/r/issues/55)) ([a662f08](https://github.com/o/r/commit/a662f08))

## [0.7.0](https://github.com/o/r/compare/v0.6.0...v0.7.0) (2026-11-19)


### Features

* show age ([#52](https://github.com/o/r/issues/52)) ([07f5d22](https://github.com/o/r/commit/07f5d22))

## 0.1.0 (2026-10-01)

### Features

* first version without links
`;

describe("parseChangelog", () => {
  const releases = parseChangelog(CHANGELOG);
  it("reads each release with its version and date, newest first", () => {
    expect(releases.map((r) => [r.version, r.date])).toEqual([
      ["0.8.0", "2026-12-01"],
      ["0.7.0", "2026-11-19"],
      ["0.1.0", "2026-10-01"],
    ]);
  });
  it("names the sections for a user", () => {
    expect(releases[0].sections.map((s) => s.title)).toEqual(["New", "Fixed"]);
  });
  it("splits each line into its text and the pull request it links", () => {
    expect(releases[0].sections[0].items[0]).toEqual({
      text: "check out a PR's branch",
      pr: { number: 57, url: "https://github.com/o/r/issues/57" },
    });
    expect(releases[0].sections[0].items[1].text).toBe("ui: show `labels`");
  });
  it("keeps a line with no links as plain text", () => {
    expect(releases[2].sections[0].items[0]).toEqual({ text: "first version without links", pr: null });
  });
  it("skips releases with no entries and text before the first release", () => {
    expect(parseChangelog("# Changelog\n\nintro\n\n## [1.0.0](u) (2026-01-01)\n\n")).toEqual([]);
    expect(parseChangelog("")).toEqual([]);
  });
});

describe("compareVersions", () => {
  it("compares numerically, not as text", () => {
    expect(compareVersions("0.10.0", "0.9.0")).toBeGreaterThan(0);
    expect(compareVersions("0.8.0", "0.8.0")).toBe(0);
    expect(compareVersions("1.0.0", "0.99.9")).toBeGreaterThan(0);
    expect(compareVersions("0.8", "0.8.1")).toBeLessThan(0);
  });
});

describe("unseenReleases", () => {
  const releases = parseChangelog(CHANGELOG.replace("## 0.1.0 (2026-10-01)", "## [0.9.0](u) (2026-12-10)"));
  const versions = (r: ReturnType<typeof unseenReleases>) => r.map((x) => x.version);
  it("shows everything after the last seen version, up to the running one", () => {
    expect(versions(unseenReleases(releases, "0.6.0", "0.8.0"))).toEqual(["0.8.0", "0.7.0"]);
    expect(versions(unseenReleases(releases, "0.7.0", "0.8.0"))).toEqual(["0.8.0"]);
  });
  it("shows nothing when up to date, and nothing newer than the running version", () => {
    expect(unseenReleases(releases, "0.8.0", "0.8.0")).toEqual([]);
    expect(versions(unseenReleases(releases, "0.6.0", "0.8.0"))).not.toContain("0.9.0");
  });
  it("shows only the running version when nothing was recorded", () => {
    expect(versions(unseenReleases(releases, null, "0.8.0"))).toEqual(["0.8.0"]);
  });
  it("shows nothing for a running version with no entry, e.g. a dev build", () => {
    expect(unseenReleases(releases, null, "0.8.1")).toEqual([]);
  });
});

describe("releasesUpTo", () => {
  it("lists the history up to the running version", () => {
    const releases = parseChangelog(CHANGELOG);
    expect(releasesUpTo(releases, "0.7.0").map((r) => r.version)).toEqual(["0.7.0", "0.1.0"]);
  });
});
