import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/visual-diff")({
  head: () => ({
    meta: [
      { title: "Visual diff — Visual FIM" },
      {
        name: "description",
        content: "Compare trusted baseline content against current file changes.",
      },
      { property: "og:title", content: "Visual diff — Visual FIM" },
      {
        property: "og:description",
        content: "Compare trusted baseline content against current file changes.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="diff" />,
});
