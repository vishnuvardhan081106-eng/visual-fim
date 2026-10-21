import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/policies")({
  head: () => ({
    meta: [
      { title: "Policies — Visual FIM" },
      { name: "description", content: "Configure hashing preferences and file monitoring rules." },
      { property: "og:title", content: "Policies — Visual FIM" },
      {
        property: "og:description",
        content: "Configure hashing preferences and file monitoring rules.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="policy" />,
});
