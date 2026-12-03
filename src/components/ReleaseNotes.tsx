import { openUrl } from "@tauri-apps/plugin-opener";
import type { Release } from "../state/releaseNotes";
import { Modal } from "./Modal";

/** What changed in each release, newest first. */
export function ReleaseNotes({ releases, onClose }: { releases: Release[]; onClose: () => void }) {
  return (
    <Modal title="What's new" onClose={onClose} className="notes-modal">
      <div className="modal-body">
        {releases.length === 0 && <p className="muted">There are no release notes for this version.</p>}
        {releases.map((r) => (
          <section key={r.version} className="release">
            <h3>
              {r.version} {r.date && <span className="muted">{r.date}</span>}
            </h3>
            {r.sections.map((s) => (
              <div key={s.title}>
                <h4>{s.title}</h4>
                <ul>
                  {s.items.map((item) => (
                    <li key={item.text}>
                      {item.text}
                      {item.pr && (
                        <>
                          {" "}
                          <a
                            className="muted"
                            href={item.pr.url}
                            onClick={(e) => (e.preventDefault(), openUrl(item.pr?.url ?? ""))}
                          >
                            #{item.pr.number}
                          </a>
                        </>
                      )}
                    </li>
                  ))}
                </ul>
              </div>
            ))}
          </section>
        ))}
      </div>
    </Modal>
  );
}
