import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/review")({
  head: () => ({
    meta: [
      { title: "Review queue — Visual FIM" },
      {
        name: "description",
        content: "Triage unresolved integrity findings and record review decisions.",
      },
      { property: "og:title", content: "Review queue — Visual FIM" },
      {
        property: "og:description",
        content: "Triage unresolved integrity findings and record review decisions.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="review" />,
});
