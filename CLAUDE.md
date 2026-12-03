# PR Radar

Desktop app (Tauri v2 + React 19 + TypeScript, Vite) that shows which GitHub PRs need the user's attention. It reads open PRs from a user-chosen list of repos and sorts each into a bucket:

- **action** – "Needs your action"
- **ready** – "Ready to merge"
- **waiting** – "Waiting on others"

The goal is a single glanceable view of "what do I need to do on PRs right now", for PRs the user authored or is reviewing.

## Commands

- `npm run tauri dev` – run the full app (needs Rust toolchain and `gh` logged in)
- `npm run dev` – frontend only (Tauri `invoke` calls will fail outside the Tauri shell)
- `npm run lint` – Biome (`biome.json`): errors on explicit `any` and on incomplete React hook dependencies; CI runs it
- `npm test` – vitest (currently only `src/state/classify.test.ts`)
- `npm run build` – `tsc` + `vite build`

## Architecture

```
src-tauri/src/lib.rs             Rust commands: gh_graphql, gh_auth_status, az_rest, az_health, load_config, save_config, config_path, scan_repos
src-tauri/src/checkout.rs        Rust command checkout_pr: switches a local clone to a PR's branch
src/App.tsx                      Shell: wires the hooks to Header, UpdateBanner and the two views; sets the badge
src/views/Backlog.tsx            Backlog view: PRs needing review (with assigned reviewers) and open issues, grouped by repo
src/views/MyPrs.tsx              "My PRs" view: status tabs, per-repo groups, snooze actions
src/components/Health.tsx        Sign-in panel in the settings dialog; useHealth() runs each provider check
src/components/Modal.tsx         Shared dialog shell (backdrop, title bar, close button; Escape closes only the innermost): Settings and RepoPicker
src/components/Settings.tsx      Gear button + modal shell (open state, tab list, Escape/backdrop); the tab bodies live in src/components/settings/ (AccountsTab, GeneralTab, ReposTab, EditorTab)
src/components/RepoPicker.tsx    "Browse your repos" overlay: search the account's repos and add several at once
src/components/ui.tsx            Small shared UI helpers (ago, RepoName, labelOf)
src/components/Header.tsx        Brand, view switch, repo filter, refresh button, settings button (owns the account list)
src/components/PrRow.tsx         One PR row with its stack chip and optional row action
src/components/OpenRepo.tsx      "</>" button on My PRs and Backlog group headers; calls the `openRepo` that App provides through `useOpenRepo`
src/components/Footer.tsx        Bottom of the window: app version (useAppVersion) and the "What's new" link
src/components/ReleaseNotes.tsx  "What's new" dialog: release notes, newest first
src/components/CheckoutPr.tsx    "⎇" button on PR rows (My PRs and Backlog); calls the `checkout` that App provides through `useCheckoutPr`
src/components/UpdateBanner.tsx  Checks for a new release and offers to install it
src/components/Notice.tsx        A dismissible message that wraps long text (used for "Open in VS Code" failures)
src/hooks/useConfig.ts           Hook: config load/save/update, addRepo(s), expired-snooze pruning
src/hooks/useRepoData.ts         Hook: polling, per-repo results as they land, classify, errors, last refresh
src/hooks/useCollapse.tsx        Hook: collapsible section helpers persisted in Config.collapsed
src/hooks/useSignInWatch.ts      Hook: the sign-in check plus its watching (red dot, refresh after a fix, recheck on open); called from Settings so it runs while the modal is closed
src/hooks/useClones.ts           Hook: scans the code folder while settings is open and says which repos have a clone
src/hooks/useReleaseNotes.ts     Hook: opens the release notes once after an update (compiled-in CHANGELOG.md) and remembers the version seen in Config.lastSeenVersion
src/hooks/useOpenRepo.tsx        Context carrying App's openRepo to the "</>" buttons
src/hooks/useCheckoutPr.tsx      Context carrying App's PR checkout and which one is running
src/platform/badge.ts            Dock badge count (macOS) / drawn taskbar overlay icon (Windows)
src/platform/update.ts           Release check and install via the Tauri updater
src/platform/editor.ts           Finds a repo's local clone (Rust `scan_repos` + `Provider.matchesRemote`) and opens it via a `vscode://file/` link
src/state/classify.ts            Pure logic: classify(pr, me) -> Classified | null
src/state/stack.ts               Pure stack logic: stackStatus(pr) / stackChip() annotate a PR that is part of a stack (separate from classify)
src/state/reviews.ts             Pure review summary: reviewChip(pr, me) says what other people's reviews amount to
src/state/releaseNotes.ts        Pure release-notes logic: parseChangelog() reads release-please's CHANGELOG.md, unseenReleases() picks what to show
src/state/repoPicker.ts          Pure picker logic: filter/owner counts/merge pages/new keys
src/state/backlog.ts             Pure backlog logic: PRs needing a reviewer, issue assignment (separate from classify)
src/state/localRepos.ts          Pure clone lookup: findClone() / matchClones() over scanned clones and a remote matcher
src/state/age.ts                 Pure age helpers: ageLabel() / ageTone() / byAge() for "how long in this state"
src/state/group.ts               Pure groupByRepo() for the My PRs lists
src/state/snooze.ts              Pure snooze helpers (expiry, pruning, time left, tabOf)
src/store/config.ts              Config (repos, pollMinutes, tab, snoozed, collapsed, account) load/save
src/providers/                   Provider interface + registry: fetchAll(), parseAnyRepo(), repoDisplay(); one runner for fan-out/errors
src/github/accounts.ts           Lists logged-in gh accounts; ghAuthStatus() shares one gh_auth_status run between the picker and the Sign-in panel, and onAccounts() keeps the picker current
src/github/health.ts             Pure parseGhHealth(): gh install + per-account token state -> Health
src/github/raw.ts                Types of the GraphQL nodes client.ts queries (RawPullRequest, RawIssue, RawStackEntry); keep in step with REPO_QUERY
src/github/provider.ts           GitHub Provider (key "owner/name"); client.ts has the GraphQL query + fetchRepo()
src/github/repos.ts              listRepos(): one page of the repos the account can access (viewer.repositories), plus pure parseViewerRepos()
src/github/types.ts              PullRequest, Classified, Bucket and related types (shared by GitHub and ADO)
src/ado/health.ts                Pure parseAzHealth(): az install + login state -> Health
src/ado/repo.ts                  ADO repo keys ("ado:org/project/repo"), parseAdoRepo() for URLs
src/ado/provider.ts              Azure DevOps Provider (key "ado:org/project/repo")
src/ado/client.ts                Azure DevOps REST via az_rest; maps votes/threads/iterations to PullRequest
```

Data flow: `App` polls -> `fetchAll` (`src/providers`) looks up each repo key's `Provider` and runs `provider.fetchRepo` for all repos in parallel (GitHub: one GraphQL query; ADO: `az` REST calls), turning a throw into `RepoResult.error` and calling `onResult` as each repo finishes so `App` shows that repo's PRs immediately while the others load (header shows progress and the repos still pending) -> `classify` each PR for that repo's `RepoResult.me` -> render grouped by bucket, newest-updated first.

To add a code host, implement `Provider` (`src/providers/types.ts`) in its own folder and add it to `providers` in `src/providers/index.ts`. Keys must be owned by exactly one provider; `providers.test.ts` checks the contract.

### Key decisions

- **Auth goes through the `gh` CLI**, not tokens. Rust spawns `gh api graphql --input -` and returns the raw JSON. The app never stores credentials.
- **Multiple `gh` accounts**: the header dropdown picks which logged-in account to use (`Config.account`, null = gh's active account). Rust fetches that account's token with `gh auth token --user` and passes it as `GH_TOKEN` for that request only; it never runs `gh auth switch`, so the user's CLI state is untouched.
- **Azure DevOps goes through the `az` CLI**, same idea as `gh`: repos are stored as `ado:org/project/repo` in `Config.repos`, and Rust's `az_rest` runs `az rest --resource <ADO> --url ...` (dev.azure.com URLs only). Needs `az login`; the account picker is GitHub-only. ADO votes have no timestamps, so reviews are dated from the "voted" system threads. Only PRs the user authored or is a listed reviewer on are fetched in detail (threads, iterations, CI) to keep `az` process counts down. Written without access to a live ADO org: verify against a real one.
- **`gh` and `az` lookup is per platform** (see `docs/architecture.md`): on macOS fixed paths (`/opt/homebrew/bin`, `/usr/local/bin`, `/usr/bin`) because GUI apps don't inherit the shell PATH; on Windows PATH plus the default install dirs, `az` run via the Azure CLI's bundled Python (the `.cmd` wrapper can't take arbitrary args), and every child process started with `CREATE_NO_WINDOW`. Windows support has only been compiled in CI, not run on a real machine.
- **Config** is JSON in the Tauri app config dir (`config.json`; `config.dev.json` in debug builds so `tauri dev` is isolated from an installed app), read and written via Rust commands.
- **`classify.ts` is pure** (no I/O) and is where the product behavior lives. Authored PRs: draft, CI failing, unresolved threads (cleared only by a reply or resolving; pushes don't clear them), changes requested (cleared by a newer commit), both ignored for a reviewer who already reviewed and has been re-requested, new top-level comments from others, except from bots such as Copilot (cleared by any later activity of mine: comment, review, thread reply or push), approved. Reviewed PRs: review or re-review requested, replies to your threads, new commits since your review, else waiting. Once your latest verdict is an approval none of the last two apply: only a re-request, a dismissed approval or a later changes-requested review brings the PR back. PRs the user isn't involved in return `null`. Every finding that applies is kept, most important first (the order above): the first sets `bucket`, `reason` and `since`, and the rest are `Classified.also`, which `PrRow` shows as extra tags (so an approved PR with failing CI reads "CI failing" plus "Approved, ready to merge"). Only `bucket` decides the tab, badge and snooze, so extras never change those. A draft lists what else applies but stays waiting; a re-review request doesn't also list "New commits since your review". The "Waiting" fallbacks are never listed as extras. Change it together with tests.
- **Others' reviews**: a PR row where the user is a reviewer gets a label for what everyone else (not the user, not the author) has said, so a PR someone already covered can be skipped: "Changes requested by X", else "Approved by X", else "Commented: X", with "+N" for others sharing that standing and everyone listed in the tooltip. A person's standing is their latest approval or change request (a dismissed one counts for nothing), else that they commented; bot comments are ignored, bot verdicts are not. An approval reads "· more needed" while `reviewDecision` is `REVIEW_REQUIRED`, and is only green when the decision is approved or empty (no review required). It is a label only: `classify` is unaware of it, so the bucket and badge don't change. Not shown in Backlog or on the user's own PRs. ADO only reports votes, so it never shows "Commented".
- **Backlog view** (`Config.view`, top-level toggle "My PRs" / "Backlog"): shows what the user *could* pick up, beyond PRs they are on. PRs: open, non-draft, not the user's, not approved, and not already in My PRs (`classify` returns null); ones with no reviewer first, each showing assigned reviewers (✓ = already reviewed). Issues: all open issues, unassigned first, then assigned to you, then to others (shown with their assignees); open linked PRs are noted. It never affects the badge or snoozes. GitHub only for now (`Provider.fetchRepo` returns `issues` optionally); ADO is tracked in issue #19.
- **Repo picker**: `Provider.listRepos?(ctx, cursor)` is optional and returns a `RepoPage` (GitHub implements it; ADO doesn't, as there is no "every org I belong to" call, so it would need an org first). The picker loads 100 repos a page, newest push first, up to 500 (`MAX_LOADED`), and searches/filters only what is loaded (`viewer.repositories` has no text filter). GitHub can answer with data and `errors` together (e.g. an org that requires SAML SSO the token isn't authorised for): that is kept as a partial list plus a warning, which is why the picker uses `gqlRaw` and not `gql`. Several repos are added with one config save (`App.addRepos`). Typing a repo stays, for public repos outside the account's reach.
- **Stacked PRs** (GitHub only): `PullRequest.stack` comes from GitHub's native `stackEntry { position stack { size entries } }`; PRs in a hand-made stack (each base branch is another PR's head) are not detected. `classify` is unaware of stacks, like snooze: `state/stack.ts` only annotates what it decided. A PR keeps its bucket, and a row in a stack gets a chip ("Stack 1/3"), which expands to the other PRs with their review state. On a PR that is in **Ready to merge**, the chip turns amber ("Stack 1/3 · 2 not ready") while any other open member isn't ready, so nobody merges one PR without the rest. Member "ready" means open, not a draft and `reviewDecision === APPROVED`, the same bar as `classify`; CI is not checked for the other members. Merged and closed members are ignored, and a stack with no other open member shows no chip. Never affects the badge. Members the host didn't return (stack > 30) count as not ready.
- **Open in VS Code**: `Config.codeRoot` is the folder holding the user's clones. `scan_repos` (Rust) lists git clones directly under it or one level deeper with their remote URLs; each provider's `matchesRemote` picks the one for a repo key. The app opens `vscode://file/<path>` (needs the scoped `opener:allow-open-url` permission), which opens the folder or focuses its window if already open. Repos are never cloned by the app. With no code folder set, the button opens Settings focused on that field (`SettingsRequest`) instead of failing; real failures show in the `Notice` under the header, which stays until dismissed. While Settings is open, `useClones` scans the folder, and the dialog shows how many of the added repos matched and a "no clone" marker on the rest. The folder can be picked with the dialog plugin (`dialog:allow-open`). VS Code itself asks for confirmation on every `vscode://file` link (its `security.promptForLocalFileProtocolHandling` setting); the app cannot suppress that.
- **Check out a PR** (GitHub only, `Provider.checkout?`): the "⎇" button on a PR row finds the clone as above, runs `checkout_pr`, then opens the returned folder; if the checkout fails nothing opens. It switches the main clone (per-PR worktrees may come later). A same-repo branch already checked out in the clone or one of its worktrees is opened as it is, without updating it. Otherwise uncommitted changes to tracked files make it refuse (nothing is stashed or forced) and `gh pr checkout <url>` does the rest with the selected account. Fork PRs always go through `gh` (their branch names are ambiguous) with git hooks disabled. It can't prompt, so git/ssh prompts are turned off and it times out after 3 minutes. One checkout runs at a time. No code folder opens Settings, like "</>".
- **Age in state**: `Classified.since` is when the PR entered its current state, set by `classify` from timestamps it already has (review/changes-requested time, oldest unanswered comment or reply, last push, your last review or approval); `null` when unknown (drafts). "Review requested" uses `PullRequest.requestedAt`, from the GraphQL `timelineItems(REVIEW_REQUESTED_EVENT)` (GitHub only; ADO has no request time, so those rows show no age). CI failing is dated from the last commit, so it slightly overstates. `PrRow` shows the age (amber from 2 days, red from 5) and My PRs sorts each group longest-waiting first (`byAge`), unknown last. Not used by the badge or Backlog.
- **Snooze**: a display layer over `classify`, which is unaware of it. `Config.snoozed` maps PR url -> end time; only `action` PRs can be snoozed (24h fixed). A snoozed PR shows in the Snoozed tab and is not counted in the badge; when the time passes it is simply classified normally again. A snooze never ends early because of new activity.
- **Sign-in panel**: the settings modal opens with one row per code host saying whether its CLI is installed and signed in, and the gear grows a red dot when something is wrong - otherwise a dead `gh` token is invisible until you have repos, and then only as a per-repo error string. `Provider.health?(account)` is optional; `healthProviders()` checks GitHub always (first run has no repos, which is exactly when this matters) and other hosts only once a repo on them is configured. The verdict comes from `gh auth status --json hosts`, which validates each token against the API and is the same call the account picker uses (`ghAuthStatus()` shares one run between them): with `--json` gh always exits 0, so the per-account `state` and `error` fields are the real signal. gh reports "couldn't reach GitHub" with the same `state` as a bad token, so an `HTTP 4xx` (GitHub answered and refused it) or no reason counts as a broken token; a timeout, a 5xx or a connection error is `unverified`, shown but without the red dot. The fix for a broken token is `gh auth refresh` only for gh's active account (it has no `--user`), otherwise `gh auth login`. ADO is checked with `az account get-access-token` (its `--query` keeps the token out of the output), since `az account show` only reads the local profile. ADO is `unverified` only when `az` clearly couldn't connect and didn't ask for a login. A token from `GH_TOKEN`/`GITHUB_TOKEN` gets no gh command, since gh can't refresh it. Checks run on startup, when the account or the set of hosts changes, when refreshes start or stop failing (not on every failed poll: a repo can fail for unrelated reasons), and on opening the dialog unless the last check was clean and under a minute old; every finished `gh auth status` run also updates the account picker (`onAccounts`). Going from a problem to all green for the same account and hosts refreshes the PRs if the last refresh failed, so the stale repo errors clear. One check runs at a time (`serialRunner`): asking mid-run queues one fresh run, so a stale result never publishes. It judges the account in `Config.account`, not gh's active one, since that is the token the app actually uses. Parsing is pure and tested; the panel also has a "Show config file" button for settings with no UI.
- **Release notes**: `CHANGELOG.md` (written by release-please into the release commit) is compiled into the app with Vite's `?raw` import, so the notes always belong to the installed version, work offline and need no network call. `state/releaseNotes.ts` parses it (Features -> "New", Bug Fixes -> "Fixed"; each line keeps its PR link, the commit link is dropped). `Config.lastSeenVersion` is the last version whose notes were shown. On start, if it differs from the running version, `useReleaseNotes` opens a dialog with every release after it up to the running one, newest first, and saves the running version when it is closed (quitting without closing shows it again). A first install (no `lastSeenVersion` and no repos) and a version with no changelog entry (a dev build) record the version silently; an existing install with no `lastSeenVersion` (it predates this) sees only the running version's notes. The footer's "What's new" link reopens the whole history. The wording is the commit titles, so write `feat:`/`fix:` titles for users.
- **Merge state**: `PullRequest.mergeState` (`clean`, `conflicts`, `behind`, `blocked`, `unknown`; absent when the host doesn't say) comes from GitHub's `mergeable` and `mergeStateStatus` (`toMergeState` in `client.ts`; conflicts win, UNSTABLE and HAS_HOOKS count as clean, UNKNOWN is GitHub still working it out and reports nothing until the next refresh) and from ADO's `mergeStatus` (only `conflicts` and `succeeded` are read; unverified against a real org). `classify` uses it on the user's own PRs only: `conflicts` and `behind` are action findings (after CI failing, before threads) so they count in the badge; an approved PR in either state reads "Approved" rather than "Approved, ready to merge". An approved PR that is `blocked` (a required check or another branch rule) stays in Ready to merge as "Approved" with an amber "Blocked by branch rules" tag (`Finding.warn`); `blocked` on an unapproved PR is just the missing review, so it isn't reported. Stack members use it too: `conflicts` and `behind` make a member not ready, so the stack chip's count includes them. PRs the user only reviews, and Backlog rows, don't show merge state.
- **Dock badge**: `App.tsx` sets the badge (via `src/platform/badge.ts`: Dock badge count on macOS, a drawn taskbar overlay icon on Windows) to the number of non-snoozed `action` PRs across all repos (ignores the repo filter). On macOS it needs the `core:window:allow-set-badge-count` permission in `src-tauri/capabilities/default.json`; capability changes need a full app restart, not just hot reload.
- Links open in the system browser via `@tauri-apps/plugin-opener`.

## Known gaps

- Review requests to **teams** are ignored (GitHub: only `User` reviewers; ADO: group reviewers skipped).
- ADO: reviewers are only detected from the PR's reviewer list (not ad-hoc commenters), no paging beyond 50 PRs per repo, and each PR costs 2-4 `az` calls.
- Query limits with no paging: 50 PRs and 50 issues per repo, 50 threads, last 30 comments, last 50 reviews.
- One `gh` process per repo per refresh.
- No desktop notifications, tray icon or badge count.
- No tests for `client.ts`, `config.ts` or the UI.
- A repo whose fetch fails still surfaces as a raw error string for that repo; only the CLI/sign-in causes behind it get explained (see the Sign-in panel).

## Conventions

- Match the existing style: small modules, plain functions, no state library, no CSS framework (`App.css`).
- Keep GitHub response shaping in `src/github/`, and decision logic in `src/state/`.
- Lint is Biome with only two rules on (`noExplicitAny`, `useExhaustiveDependencies`), formatting off. Suppress with `// biome-ignore lint/...: reason` and always give the reason; several effects are deliberately "re-run when X changes". Type external data at the boundary: GraphQL nodes via `raw.ts`, saved config via `parseConfig` (falls back per field).
- Don't add token handling or direct HTTP calls to GitHub without discussing it; the `gh` approach is deliberate.
- Use Conventional Commit PR titles (`feat:`, `fix:`, `docs:`, ...): release-please builds the version and changelog from them. Don't bump versions by hand; see `docs/releasing.md`.
