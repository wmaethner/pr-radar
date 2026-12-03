import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Classified } from "../github/types";
import { reviewChip } from "../state/reviews";
import { stackChip, stackStatus } from "../state/stack";
import { ageLabel, ageTone } from "../state/age";
import { CheckoutPr } from "./CheckoutPr";
import { ago } from "./ui";

export interface RowAction {
  note?: string;
  label: string;
  title: string;
  run: () => void;
}

export function PrRow({
  item,
  me,
  action,
  now,
}: {
  item: Classified;
  /** The viewer's login on this PR's host. */
  me: string;
  action?: RowAction;
  now: Date;
}) {
  const { pr, role, reason, bucket, since, also, warn } = item;
  const stack = stackStatus(pr);
  const chip = stack && stackChip(stack, bucket);
  // On your own PRs the reason already says where the review stands.
  const review = role === "reviewer" ? reviewChip(pr, me) : null;
  const [stackOpen, setStackOpen] = useState(false);
  return (
    <div className="pr-item">
      <a className={`pr ${bucket}`} href={pr.url} onClick={(e) => (e.preventDefault(), openUrl(pr.url))}>
        <div className="pr-main">
          <span className="title">
            {pr.title} <span className="muted">#{pr.number}</span>
          </span>
          <span className="meta">
            {role === "author" ? "Your PR" : `Reviewing · by ${pr.author?.name ?? pr.author?.login ?? "unknown"}`} · updated {ago(pr.updatedAt)}
          </span>
        </div>
        {stack && chip && (
          <button
            className={`stack-chip ${chip.tone}`}
            title={stackOpen ? "Hide the stack" : "Show the PRs in this stack"}
            aria-expanded={stackOpen}
            onClick={(e) => (e.preventDefault(), e.stopPropagation(), setStackOpen(!stackOpen))}
          >
            {stackOpen ? "▾" : "▸"} {chip.text}
          </button>
        )}
        {review && (
          <span className={`review-chip ${review.tone}`} title={review.title}>
            {review.text}
          </span>
        )}
        {since && (
          <span
            className={`age ${ageTone(since, now)}`}
            title={`In this state since ${new Date(since).toLocaleString()}`}
          >
            {ageLabel(since, now)}
          </span>
        )}
        <span className="tags">
          <span className={`tag ${bucket}${warn ? " warn" : ""}`}>{reason}</span>
          {also.map((f) => (
            <span key={f.reason} className={`tag ${f.bucket}${f.warn ? " warn" : ""}`} title="Also on this PR">
              {f.reason}
            </span>
          ))}
        </span>
        {action?.note && <span className="meta note">{action.note}</span>}
        <CheckoutPr pr={pr} />
        {action && (
          <button
            className="row-action"
            title={action.title}
            aria-label={action.title}
            onClick={(e) => (e.preventDefault(), e.stopPropagation(), action.run())}
          >
            {action.label}
          </button>
        )}
      </a>
      {stack && stackOpen && (
        <ul className="stack-list" aria-label="PRs in this stack">
          {stack.members.map((m) => (
            <li key={m.number} className={m.isCurrent ? "current" : undefined}>
              <span className="muted">{m.position}</span>
              <a href={m.url} onClick={(e) => (e.preventDefault(), openUrl(m.url))}>
                {m.title} <span className="muted">#{m.number}</span>
              </a>
              {m.isCurrent && <span className="muted">(this PR)</span>}
              <span className={`member-status ${m.status}`}>{m.label}</span>
            </li>
          ))}
          {stack.hidden > 0 && <li className="muted">and {stack.hidden} more not shown</li>}
        </ul>
      )}
    </div>
  );
}
