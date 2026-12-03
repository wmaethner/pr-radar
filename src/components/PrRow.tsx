import { useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { Classified } from "../github/types";
import { reviewChip } from "../state/reviews";
import { stackChip, stackStatus } from "../state/stack";
import { ageLabel, ageTone } from "../state/age";
import { bySeverity, worstTone } from "../state/tone";
import { CheckoutPr } from "./CheckoutPr";
import { ago } from "./ui";

export interface RowAction {
  note?: string;
  label: string;
  title: string;
  run: () => void;
}

/**
 * One PR. Its cells (main, age, status, actions) sit in the columns of the list's grid
 * (`.pr-list`, through subgrid), so ages, statuses and buttons line up down the whole list.
 */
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
  const { pr, role, bucket, since } = item;
  const stack = stackStatus(pr);
  const chip = stack && stackChip(stack, bucket);
  // On your own PRs the reason already says where the review stands.
  const review = role === "reviewer" ? reviewChip(pr, me) : null;
  const [stackOpen, setStackOpen] = useState(false);
  const [alsoOpen, setAlsoOpen] = useState(false);
  // The pill shows the most severe finding, so a red "Changes requested" isn't hidden behind a "+1".
  // A waiting row is parked on purpose (only a draft has extras there), so it keeps classify's order and reads "Draft".
  // Display only: the bucket and the age stay those of classify's first finding.
  const findings = [item, ...item.also];
  const [shown, ...also] = bucket === "waiting" ? findings : bySeverity(findings);
  const stripe = shown.tone;
  return (
    <div className="pr-item">
      <a
        className={`pr pr-row stripe-${stripe}${bucket === "waiting" ? " dim" : ""}`}
        href={pr.url}
        onClick={(e) => (e.preventDefault(), openUrl(pr.url))}
      >
        <div className="pr-main">
          <span className="title" title={`${pr.title} #${pr.number}`}>
            {pr.title} <span className="muted">#{pr.number}</span>
          </span>
          <span className="meta">
            <span>
              {role === "author" ? "Your PR" : `Reviewing · by ${pr.author?.name ?? pr.author?.login ?? "unknown"}`} ·
              updated {ago(pr.updatedAt)}
            </span>
            {review && (
              <span className={`review-chip ${review.tone}`} title={review.title}>
                {review.text}
              </span>
            )}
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
            {action?.note && <span>· {action.note}</span>}
          </span>
        </div>
        <span
          className={`age ${since ? ageTone(since, now) : ""}`}
          title={since ? `In this state since ${new Date(since).toLocaleString()}` : undefined}
        >
          {since ? ageLabel(since, now) : ""}
        </span>
        <span className={`status${alsoOpen ? " open" : ""}`}>
          <span className="status-line">
            <span className={`tag tone-${shown.tone}`} title={shown.reason}>
              {shown.reason}
            </span>
            {also.length > 0 && (
              <button
                className={`tag more tone-${worstTone(also)}`}
                title={alsoOpen ? "Hide the other statuses" : `Also: ${also.map((f) => f.reason).join(", ")}`}
                aria-expanded={alsoOpen}
                aria-label={`${alsoOpen ? "Hide" : "Show"} ${also.length} more status${also.length > 1 ? "es" : ""}`}
                onClick={(e) => (e.preventDefault(), e.stopPropagation(), setAlsoOpen(!alsoOpen))}
              >
                {alsoOpen ? "Hide ▴" : `+${also.length} ▾`}
              </button>
            )}
          </span>
          {/* The other statuses, stacked under the main one inside the card; each one's age is in its tooltip. */}
          {alsoOpen &&
            also.map((f) => (
              <span
                key={f.reason}
                className={`tag tone-${f.tone}`}
                title={f.since ? `${f.reason}, for ${ageLabel(f.since, now)} (since ${new Date(f.since).toLocaleString()})` : f.reason}
              >
                {f.reason}
              </span>
            ))}
        </span>
        <span className="row-actions">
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
        </span>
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
