/** The Turnstile token the sign-up or sign-in form sent, if the widget is on. Supabase checks it. */
export const captchaToken = (fd: FormData) => String(fd.get("cf-turnstile-response") ?? "") || undefined;

export const CAPTCHA_FAILED = "Please complete the security check and try again.";
