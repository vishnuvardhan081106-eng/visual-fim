import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/settings")({
  head: () => ({
    meta: [
      { title: "Settings — Visual FIM" },
      {
        name: "description",
        content: "Manage workspace preferences and view service connection status.",
      },
      { property: "og:title", content: "Settings — Visual FIM" },
      {
        property: "og:description",
        content: "Manage workspace preferences and view service connection status.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="settings" />,
});
