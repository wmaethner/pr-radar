import type { PullRequest } from "../github/types";
import { useCheckoutPr } from "../hooks/useCheckoutPr";

/** Row button that switches the local clone to the PR's branch and opens it in VS Code. */
export function CheckoutPr({ pr }: { pr: PullRequest }) {
  const { checkout, busy } = useCheckoutPr();
  if (!pr.head) return null; // the host doesn't report a branch, so there is nothing to check out
  const running = busy === pr.url;
  const title = running ? "Checking out…" : `Check out ${pr.head.branch} and open in VS Code`;
  return (
    // aria-disabled, not disabled: a click on a disabled button could fall through to the row's link.
    <button
      className={`checkout-btn${running ? " running" : ""}`}
      title={title}
      aria-label={title}
      aria-disabled={busy !== null}
      onClick={(e) => {
        e.preventDefault();
        e.stopPropagation(); // don't open the PR in the browser
        if (busy === null) checkout(pr);
      }}
    >
      {running ? "Checking out…" : "⎇"}
    </button>
  );
}
