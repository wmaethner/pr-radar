import { createContext, useContext } from "react";
import type { PullRequest } from "../github/types";

/** Checks out a PR's branch and opens it in the editor. App provides it, like `useOpenRepo`. */
export interface CheckoutPrState {
  checkout: (pr: PullRequest) => void;
  /** URL of the PR being checked out. Only one runs at a time, as two could share a clone. */
  busy: string | null;
}

const CheckoutPrContext = createContext<CheckoutPrState>({ checkout: () => {}, busy: null });

export const CheckoutPrProvider = CheckoutPrContext.Provider;
export const useCheckoutPr = () => useContext(CheckoutPrContext);
