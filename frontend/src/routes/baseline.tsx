import { createFileRoute } from "@tanstack/react-router";
import { FimScreen } from "@/components/fim/workspace";
export const Route = createFileRoute("/baseline")({
  head: () => ({
    meta: [
      { title: "Monitored files — Visual FIM" },
      {
        name: "description",
        content: "Search protected files and inspect trusted baseline fingerprints.",
      },
      { property: "og:title", content: "Monitored files — Visual FIM" },
      {
        property: "og:description",
        content: "Search protected files and inspect trusted baseline fingerprints.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  component: () => <FimScreen view="files" />,
});
