import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/alerts/$id")({
  head: () => ({
    meta: [
      { title: "Alert investigation — Visual FIM" },
      {
        name: "description",
        content: "Investigate a file integrity alert and compare baseline changes.",
      },
      { property: "og:title", content: "Alert investigation — Visual FIM" },
      {
        property: "og:description",
        content: "Investigate a file integrity alert and compare baseline changes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="diff" />,
});
