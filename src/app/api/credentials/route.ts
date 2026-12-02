import { authed } from "@/server/lib/api";
import { credentialStatus } from "@/server/services/credential.service";

/** Which keys are set (masked hints only) and which one is in use for the current user. */
export const GET = authed({}, async ({ user }) => ({ items: await credentialStatus(user) }));
