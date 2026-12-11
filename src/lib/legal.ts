// Who runs the site and how to reach them, used by the Terms, Privacy and Risk pages.
// Bump TERMS_VERSION whenever the Terms or Privacy Policy change in substance: new sign-ups
// record the version they agreed to.

export const LEGAL = {
  site: "Trading Guild",
  /** The person or business that runs the site. Null until it's decided: pages show a draft notice. */
  operator: "Stryder Bateman" as string | null,
  /** Where people send privacy and account requests. */
  contact: "batemanstryder@gmail.com" as string | null,
  /** US state whose law governs the Terms. */
  state: "Arizona",
  effective: "December 11, 2026",
};

export const TERMS_VERSION = "2026-12-11";

/**
 * Whether the site can send email (a custom SMTP sender set up in Supabase). While false:
 * sign-ups open straight away with no confirmation email (turn off "Confirm email" in
 * Supabase), there is no password reset by email, and the legal pages say so.
 */
export const EMAIL_SENDING = false;

/** "the operator of Trading Guild", or the operator's name once set. */
export const operatorName = () => LEGAL.operator ?? `the operator of ${LEGAL.site}`;
export const isDraft = () => !LEGAL.operator || !LEGAL.contact;
