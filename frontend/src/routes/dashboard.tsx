import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/dashboard")({
  head: () => ({
    meta: [
      { title: "Overview — Visual FIM" },
      {
        name: "description",
        content: "Protected files, baseline agreement, and recent integrity activity.",
      },
      { property: "og:title", content: "Overview — Visual FIM" },
      {
        property: "og:description",
        content: "Protected files, baseline agreement, and recent integrity activity.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="overview" />,
});
