import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { setActionBadge } from "./platform/badge";
import { tabOf } from "./state/snooze";
import { Backlog } from "./views/Backlog";
import { Header } from "./components/Header";
import { MyPrs } from "./views/MyPrs";
import { Notice } from "./components/Notice";
import { UpdateBanner } from "./components/UpdateBanner";
import type { PullRequest } from "./github/types";
import { CheckoutPrProvider } from "./hooks/useCheckoutPr";
import { useCollapse } from "./hooks/useCollapse";
import { useConfig } from "./hooks/useConfig";
import { OpenRepoProvider } from "./hooks/useOpenRepo";
import { useRepoData } from "./hooks/useRepoData";
import { openPrInVscode, openRepoInVscode } from "./platform/editor";
import { labelOf } from "./components/ui";
import { Footer } from "./components/Footer";
import { ReleaseNotes } from "./components/ReleaseNotes";
import { useAppVersion } from "./hooks/useAppVersion";
import { useReleaseNotes } from "./hooks/useReleaseNotes";
import type { SettingsRequest } from "./components/Settings";
import "./App.css";

export default function App() {
  const [now, setNow] = useState(() => new Date());
  const { config, update, addRepo, addRepos } = useConfig(now);
  const { results, pending, loading, updated, lastRefresh, items, errors, refresh } = useRepoData(config);
  const [repoFilter, setRepoFilter] = useState("");
  const [notice, setNotice] = useState<string | null>(null);
  // Asks the settings dialog to open at a field; the id makes a repeat request a new one.
  const [settingsRequest, setSettingsRequest] = useState<SettingsRequest | null>(null);

  // Tick so snoozes expire (and "wakes in" labels stay fresh) without waiting for a refresh.
  useEffect(() => {
    const id = setInterval(() => setNow(new Date()), 30_000);
    return () => clearInterval(id);
  }, []);

  const collapse = useCollapse(config, update);
  const version = useAppVersion();
  const notes = useReleaseNotes(config, update, version);

  // No code folder yet is a missing setting, not a failure: take the user to it. Real failures
  // go to the notice, which stays until dismissed.
  const codeRoot = config?.codeRoot ?? null;
  const askForCodeRoot = useCallback(() => {
    setSettingsRequest((r) => ({ field: "codeRoot", id: (r?.id ?? 0) + 1 }));
  }, []);
  const openRepo = useCallback(
    async (repo: string) => {
      if (!codeRoot) return askForCodeRoot();
      const error = await openRepoInVscode(codeRoot, repo);
      setNotice(error && `${labelOf(repo)}: ${error}`);
    },
    [codeRoot, askForCodeRoot],
  );

  const account = config?.account ?? null;
  const [checkingOut, setCheckingOut] = useState<string | null>(null);
  // State alone lags a render behind, which would let a double click start two checkouts.
  const checkoutRunning = useRef(false);
  const checkout = useCallback(
    async (pr: PullRequest) => {
      if (!codeRoot) return askForCodeRoot();
      if (checkoutRunning.current) return;
      checkoutRunning.current = true;
      setCheckingOut(pr.url);
      setNotice(null);
      const error = await openPrInVscode(codeRoot, pr, account);
      setNotice(error && `${labelOf(pr.repo)} #${pr.number}: ${error}`);
      setCheckingOut(null);
      checkoutRunning.current = false;
    },
    [codeRoot, account, askForCodeRoot],
  );
  const checkoutState = useMemo(() => ({ checkout, busy: checkingOut }), [checkout, checkingOut]);

  const visible = useMemo(
    () => items.filter((i) => !repoFilter || i.pr.repo === repoFilter),
    [items, repoFilter],
  );

  // Dock badge (macOS) / taskbar overlay (Windows): PRs needing action across all repos, ignoring the view filter. Snoozed ones don't count.
  const snoozed = config?.snoozed;
  const actionCount = useMemo(
    () => items.filter((i) => tabOf(i, snoozed ?? {}, now) === "action").length,
    [items, snoozed, now],
  );
  useEffect(() => {
    setActionBadge(actionCount);
  }, [actionCount]);

  if (!config) return <main className="app">Loading…</main>;

  return (
    <OpenRepoProvider value={openRepo}>
    <CheckoutPrProvider value={checkoutState}>
    <main className="app">
      <Header
        config={config}
        update={update}
        updated={updated}
        loading={loading}
        pending={pending}
        lastRefresh={lastRefresh}
        repoFilter={repoFilter}
        onRepoFilter={setRepoFilter}
        onRefresh={() => refresh(config.repos, config.account)}
        onAddRepo={addRepo}
        onAddRepos={addRepos}
        settingsRequest={settingsRequest}
      />

      <UpdateBanner />
      <Notice message={notice} onDismiss={() => setNotice(null)} />

      {loading && (
        <p className="muted refreshing">
          Refreshing {pending.map(labelOf).join(", ")}…
        </p>
      )}
      {config.repos.length === 0 && <p className="muted">No repos yet. Open settings (⚙) to add one.</p>}
      {errors.map((e) => (
        <p key={e.repo} className="error">
          {labelOf(e.repo)}: {e.error}
        </p>
      ))}

      {config.view === "backlog" ? (
        <Backlog
          repos={config.repos}
          results={results}
          repoFilter={repoFilter}
          loading={loading}
          collapse={collapse}
        />
      ) : (
        <MyPrs
          config={config}
          update={update}
          items={visible}
          results={results}
          now={now}
          loading={loading}
          collapse={collapse}
        />
      )}

      <Footer onShowNotes={notes.openHistory} />
      {notes.releases && <ReleaseNotes releases={notes.releases} onClose={notes.close} />}
    </main>
    </CheckoutPrProvider>
    </OpenRepoProvider>
  );
}
