import { Seo } from "@/components/Seo";
import { useAuth } from "@/contexts/AuthContext";
import { LandingNav } from "@/components/landing/LandingNav";
import { Hero } from "@/components/landing/Hero";
import { MaxView } from "@/components/landing/maxView";
import { ChatDemo } from "@/components/landing/ChatDemo";
import { DreamNote } from "@/components/landing/DreamNote";
import { HAS_REAL_REVIEWS, ReviewWall } from "@/components/landing/ReviewWall";
import { FaqSection } from "@/components/landing/FaqSection";
import { LandingFooter } from "@/components/landing/LandingFooter";

export default function Index() {
  // A signed-out visitor is being invited in; a returning one is being sent
  // back to work. While auth is still resolving we show the signed-out
  // wording. It is the safe guess for a landing page, and it stops the label
  // flickering for first-time visitors.
  const { user, loading: authLoading } = useAuth();
  const isReturning = !authLoading && !!user;
  const workspaceHref = isReturning ? "/dashboard" : "/auth?role=student&view=signup";

  return (
    // `.lp` pins the landing palette, its typefaces and the grey desk
    // (see index.css). The page carries its own footer.
    <div className="lp relative overflow-x-clip antialiased">
      <Seo
        title={"Pathforge — AI College Application Guide"}
        description={
          "Build a standout college application profile, one clear next step at a time — for students applying to selective global universities."
        }
        path="/"
      />

      <a
        href="#lp-main"
        className="sr-only focus:not-sr-only focus:fixed focus:left-1/2 focus:top-3 focus:z-[60] focus:-translate-x-1/2 focus:rounded-full focus:bg-[#050506] focus:px-4 focus:py-3 focus:text-sm focus:font-semibold focus:text-white"
      >
        Skip to content
      </a>

      <LandingNav workspaceHref={workspaceHref} isReturning={isReturning} />

      <main id="lp-main">
        <Hero workspaceHref={workspaceHref} isReturning={isReturning} />
        <MaxView />
        <ChatDemo />
        <DreamNote />
        {/* Shown once real reviews are in src/data/landingReviews.ts; never with placeholders. */}
        {HAS_REAL_REVIEWS && (
          <>
            <div aria-hidden="true" className="mx-auto h-0 w-[min(1090px,calc(100%-2.5rem))] border-t-2 border-dotted border-black/15" />
            <ReviewWall workspaceHref={workspaceHref} />
          </>
        )}
        <FaqSection />
      </main>

      <LandingFooter />
    </div>
  );
}
