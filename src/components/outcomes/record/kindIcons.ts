import {
  Award,
  BookOpen,
  Briefcase,
  FlaskConical,
  FolderGit2,
  HandHeart,
  Palette,
  ScrollText,
  Trophy,
  Users,
  Volleyball,
  type LucideIcon,
} from "lucide-react";
import type { RecordKind } from "@/lib/outcomesRecord";

/** The outline that stands for each kind of entry. */
export const KIND_ICON: Record<RecordKind, LucideIcon> = {
  project: FolderGit2,
  work: Briefcase,
  leadership: Users,
  activity: Volleyball,
  service: HandHeart,
  competition: Trophy,
  award: Award,
  research: FlaskConical,
  publication: BookOpen,
  portfolio: Palette,
  certification: ScrollText,
};
