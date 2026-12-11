// Who runs the site and how to reach them, used by the Terms, Privacy and Risk pages.
// Bump TERMS_VERSION whenever the Terms or Privacy Policy change in substance: new sign-ups
// record the version they agreed to.

export const LEGAL = {
  site: "Trading Guild",
  /** The person or business that runs the site. Null until it's decided: pages show a draft notice. */
  operator: null as string | null,
  /** Where people send privacy and account requests. */
  contact: null as string | null,
  /** US state whose law governs the Terms. */
  state: "Arizona",
  effective: "December 11, 2026",
};

export const TERMS_VERSION = "2026-12-11";

/** "the operator of Trading Guild", or the operator's name once set. */
export const operatorName = () => LEGAL.operator ?? `the operator of ${LEGAL.site}`;
export const isDraft = () => !LEGAL.operator || !LEGAL.contact;
