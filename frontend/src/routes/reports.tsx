import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/reports")({
  head: () => ({
    meta: [
      { title: "Reports — Visual FIM" },
      {
        name: "description",
        content: "Summarize file integrity and export investigation evidence.",
      },
      { property: "og:title", content: "Reports — Visual FIM" },
      {
        property: "og:description",
        content: "Summarize file integrity and export investigation evidence.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="reports" />,
});
