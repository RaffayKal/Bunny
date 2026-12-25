export function serializePaymentMethod(method: {
  id: string;
  type: string;
  brand: string;
  last4: string;
  bankName: string;
  accountType: string;
  country: string;
  rail: string;
  isDemo: boolean;
  isDefault: boolean;
}) {
  return {
    id: method.id,
    type: method.type,
    brand: method.brand,
    last4: method.last4,
    bankName: method.bankName,
    accountType: method.accountType,
    country: method.country,
    rail: method.rail,
    isDemo: method.isDemo,
    isDefault: method.isDefault,
  };
}
