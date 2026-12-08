import { createHash } from "node:crypto";

export const RESET_CODE_MINUTES = 10;
export const RESET_RESEND_SECONDS = 30;
/** Codes are stored only as a hash, salted with the email they were sent to. */
export const resetCodeHash = (email: string, code: string) => createHash("sha256").update(`${email}:${code}`).digest("hex");
