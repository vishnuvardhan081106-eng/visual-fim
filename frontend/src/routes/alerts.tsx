import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/alerts")({
  head: () => ({
    meta: [
      { title: "Integrity events — Visual FIM" },
      { name: "description", content: "Filter file changes by severity and search event paths." },
      { property: "og:title", content: "Integrity events — Visual FIM" },
      {
        property: "og:description",
        content: "Filter file changes by severity and search event paths.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="events" />,
});
