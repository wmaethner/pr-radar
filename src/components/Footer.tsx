import { useAppVersion } from "../hooks/useAppVersion";

/** The bottom of the window: which version is running, and a way to read what changed in it. */
export function Footer({ onShowNotes }: { onShowNotes: () => void }) {
  const version = useAppVersion();
  return (
    <footer className="app-footer muted">
      PR Radar{version && ` ${version}`}
      {version && (
        <>
          {" · "}
          <button type="button" className="link-btn" onClick={onShowNotes}>
            What's new
          </button>
        </>
      )}
    </footer>
  );
}
