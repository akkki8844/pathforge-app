import { Navigate, useParams } from "react-router-dom";
import { MotionConfig } from "framer-motion";
import { Seo } from "@/components/Seo";
import { DISCOVERY_SURFACES, type DiscoveryId } from "@/lib/discovery/surfaces";
import ActivitiesView from "@/components/explore/views/ActivitiesView";
import AidView from "@/components/explore/views/AidView";
import CareersView from "@/components/explore/views/CareersView";
import EssaysView from "@/components/explore/views/EssaysView";
import ProgramsView from "@/components/explore/views/ProgramsView";

/**
 * A discovery surface, opened.
 *
 * Every surface shares one frame with the Universities shelf: the card's own
 * photograph and live figures across the top, search and sort under it,
 * filters with counts on the left and the rows on the right, each opening in
 * place. What differs is the row, because a career, a college's price and an
 * essay prompt are read for different things. Each view lives in
 * components/explore/views.
 *
 * Universities and For you have pages of their own and are not served here.
 */

type Served = Exclude<DiscoveryId, "universities" | "foryou">;
const SERVED: Served[] = ["programs", "careers", "competitions", "summer", "internships", "research", "essays", "aid"];

function View({ id }: { id: Served }) {
  switch (id) {
    case "programs":
      return <ProgramsView />;
    case "careers":
      return <CareersView />;
    case "essays":
      return <EssaysView />;
    case "aid":
      return <AidView />;
    default:
      return <ActivitiesView key={id} surface={id} />;
  }
}

export default function Explore() {
  const { surface: raw } = useParams<{ surface: string }>();
  const id = (raw ?? "") as Served;
  if (!SERVED.includes(id)) return <Navigate to="/dashboard" replace />;
  const surface = DISCOVERY_SURFACES[id];

  return (
    <MotionConfig reducedMotion="user">
      <Seo title={surface.title} description={surface.purpose} path={surface.route} />
      <div className="px-4 pb-24 pt-5 sm:px-6 sm:pt-6 xl:px-8 2xl:px-10">
        <View id={id} />
      </div>
    </MotionConfig>
  );
}
