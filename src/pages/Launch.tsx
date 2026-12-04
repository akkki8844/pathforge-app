import { Seo } from "@/components/Seo";
import { LaunchHero } from "@/components/launch/LaunchHero";

export default function Launch() {
  return (
    <>
      <Seo
        title="Pathforge - find your way in"
        description="College prep in one workspace: essays, test prep, universities, financial aid, scholarships, an advisor and a planner."
        path="/launch"
        noindex
      />
      <LaunchHero />
    </>
  );
}
