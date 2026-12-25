import { CONTACT_INFO_BLOCKED_MESSAGE, DATING_CONTACT_INFO_BLOCKED_MESSAGE, containsContactInfo, containsDatingSpam } from "@bunny/shared";
import { HttpError } from "./http.js";

export function assertNoContactInfo(...values: Array<string | null | undefined>) {
  if (containsContactInfo(...values)) {
    throw new HttpError(400, CONTACT_INFO_BLOCKED_MESSAGE, "CONTACT_INFO_BLOCKED");
  }
}

export function assertNoDatingContactInfo(...values: Array<string | null | undefined>) {
  if (containsDatingSpam(...values)) {
    throw new HttpError(400, DATING_CONTACT_INFO_BLOCKED_MESSAGE, "CONTACT_INFO_BLOCKED");
  }
}

export function isPreHireJob(job: { hiredHelperId?: string | null; status?: string | null }) {
  return !job.hiredHelperId || job.status === "open" || job.status === "pending_acceptance";
}
