export const ADMIN_HOME_METRICS = [
  { key: "total-users", label: "Total users" },
  { key: "active-members", label: "Active members" },
  { key: "membership-revenue", label: "Membership revenue" },
  { key: "protected-payment-held", label: "Protected Payment held" },
  { key: "released-to-helpers", label: "Released to helpers" },
  { key: "refunded", label: "Refunded" },
  { key: "open-disputes", label: "Open disputes" },
  { key: "bookings", label: "Bookings" },
  { key: "held-in-vault", label: "Held in Vault (Available)" },
  { key: "total-collected", label: "Total Collected" },
  { key: "total-withdrawn-to-bank", label: "Total Withdrawn to Bank" },
  { key: "dating-profiles", label: "Dating profiles" },
  { key: "active-dating-profiles", label: "Active Dating profiles" },
  { key: "open-dating-reports", label: "Open Dating reports" },
  { key: "mutual-dating-matches", label: "Mutual Dating matches" },
  { key: "active-marketplace-listings", label: "Active Marketplace listings" },
  { key: "pending-sold-listings", label: "Pending / sold listings" },
  { key: "marketplace-offers", label: "Marketplace offers" },
  { key: "open-marketplace-reports", label: "Open Marketplace reports" },
] as const;

export type AdminHomeMetricKey = (typeof ADMIN_HOME_METRICS)[number]["key"];

export type AdminMetricField = { label: string; value: string };

export type AdminMetricItem = {
  id: string;
  title: string;
  subtitle?: string;
  badge?: string;
  amount?: number;
  currency?: string;
  fields: AdminMetricField[];
};

export type AdminMetricDrilldown = {
  metricKey: AdminHomeMetricKey;
  title: string;
  count: number;
  amount: number | null;
  emptyMessage: string;
  summary: AdminMetricField[];
  items: AdminMetricItem[];
};
