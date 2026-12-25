import { PROHIBITED_SERVICES_MESSAGE, containsProhibitedServices } from "@bunny/shared";
import { HttpError } from "./http.js";

export function assertNoProhibitedServices(...values: Array<string | null | undefined>) {
  if (containsProhibitedServices(...values)) {
    throw new HttpError(400, PROHIBITED_SERVICES_MESSAGE, "PROHIBITED_SERVICES");
  }
}
