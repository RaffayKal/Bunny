import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { AdminMetricCard } from "./AdminMetricCards";
import { AdminMetricDrawer } from "./AdminMetricDrawer";
import { ADMIN_HOME_METRICS } from "../lib/adminMetrics";

describe("admin homepage metric cards", () => {
  it("renders every homepage KPI as an inspectable button", () => {
    expect(ADMIN_HOME_METRICS).toHaveLength(19);
    const html = ADMIN_HOME_METRICS.map((metric) =>
      renderToStaticMarkup(
        createElement(AdminMetricCard, {
          metricKey: metric.key,
          label: metric.label,
          value: "4",
          onInspect: () => undefined,
        }),
      ),
    ).join("");

    for (const metric of ADMIN_HOME_METRICS) {
      expect(html).toContain(`Inspect ${metric.label}`);
      expect(html).toContain(metric.label);
    }
    expect(html.match(/<button/g)?.length).toBe(19);
    expect(html).toContain("Inspect ›");
  });

  it("renders a closable drill-down with live records and an empty state", () => {
    const filled = renderToStaticMarkup(
      createElement(AdminMetricDrawer, {
        open: true,
        loading: false,
        error: "",
        onClose: () => undefined,
        drilldown: {
          metricKey: "dating-profiles",
          title: "Dating profiles",
          count: 1,
          amount: null,
          emptyMessage: "No Dating profiles yet.",
          summary: [{ label: "Dating profiles", value: "1" }],
          items: [
            {
              id: "profile-1",
              title: "Metric Dater",
              subtitle: "Casual dating meetups",
              badge: "active",
              fields: [
                { label: "Email", value: "dater@example.com" },
                { label: "City", value: "Austin, US" },
              ],
            },
          ],
        },
      }),
    );
    expect(filled).toContain("Dating profiles");
    expect(filled).toContain("Metric Dater");
    expect(filled).toContain("dater@example.com");
    expect(filled).toContain("Back");
    expect(filled).toContain("Close");

    const empty = renderToStaticMarkup(
      createElement(AdminMetricDrawer, {
        open: true,
        loading: false,
        error: "",
        onClose: () => undefined,
        drilldown: {
          metricKey: "open-disputes",
          title: "Open disputes",
          count: 0,
          amount: null,
          emptyMessage: "No open disputes.",
          summary: [{ label: "Open disputes", value: "0" }],
          items: [],
        },
      }),
    );
    expect(empty).toContain("No open disputes.");
  });
});
