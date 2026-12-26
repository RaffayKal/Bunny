import {
  MARKETPLACE_PROHIBITED_ITEM_MESSAGE,
  PROHIBITED_SERVICES_MESSAGE,
  containsMarketplaceProhibitedItem,
  containsProhibitedServices,
} from "@bunny/shared";
import { HttpError } from "./http.js";

export function assertNoProhibitedServices(...values: Array<string | null | undefined>) {
  if (containsProhibitedServices(...values)) {
    throw new HttpError(400, PROHIBITED_SERVICES_MESSAGE, "PROHIBITED_SERVICES");
  }
}

export function assertNoMarketplaceProhibitedItems(...values: Array<string | null | undefined>) {
  assertNoProhibitedServices(...values);
  if (containsMarketplaceProhibitedItem(...values)) {
    throw new HttpError(400, MARKETPLACE_PROHIBITED_ITEM_MESSAGE, "MARKETPLACE_PROHIBITED_ITEM");
  }
}
