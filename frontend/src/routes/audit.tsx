import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/audit")({
  head: () => ({
    meta: [
      { title: "Audit history — Visual FIM" },
      {
        name: "description",
        content: "Review the evidence trail of detected changes and analyst decisions.",
      },
      { property: "og:title", content: "Audit history — Visual FIM" },
      {
        property: "og:description",
        content: "Review the evidence trail of detected changes and analyst decisions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="audit" />,
});
