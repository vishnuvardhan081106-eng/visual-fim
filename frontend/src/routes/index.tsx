import { createFileRoute, redirect } from "@tanstack/react-router";
export const Route = createFileRoute("/")({
  head: () => ({
    meta: [
      { title: "Visual FIM — File Integrity Monitor" },
      {
        name: "description",
        content: "Protected files, trusted baselines and visual change investigation.",
      },
      { property: "og:title", content: "Visual FIM — File Integrity Monitor" },
      {
        property: "og:description",
        content: "Protected files, trusted baselines and visual change investigation.",
      },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary_large_image" },
    ],
  }),
  beforeLoad: () => {
    throw redirect({ to: "/dashboard" });
  },
});
