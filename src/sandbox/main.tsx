/**
 * Entry of the counsellor sandbox page (/sandbox/): the real student app,
 * signed in as a made-up student, on in-memory data. Built separately by
 * vite.sandbox.config.mts, which swaps the Supabase client, auth, usage and
 * admin modules for the ones in this folder. isolation must load first.
 */
import { passValid } from "./isolation";
import "@fontsource/plus-jakarta-sans/400.css";
import "@fontsource/plus-jakarta-sans/500.css";
import "@fontsource/plus-jakarta-sans/600.css";
import "@fontsource/plus-jakarta-sans/700.css";
import "@fontsource/sora/500.css";
import "@fontsource/sora/600.css";
import "@fontsource/sora/700.css";
import "@fontsource/sora/800.css";
import { createRoot } from "react-dom/client";
import { HelmetProvider } from "react-helmet-async";
import "@/index.css";
import ErrorBoundary from "@/components/ErrorBoundary";
import { SandboxBar, SandboxGate } from "./SandboxBar";

const root = createRoot(document.getElementById("root")!);

async function start() {
  if (!passValid) {
    root.render(<SandboxGate />);
    return;
  }
  // Open on the student dashboard (the app's "/" is the public landing page).
  if (!window.location.hash || window.location.hash === "#/" || window.location.hash === "#") {
    window.history.replaceState(null, "", "/sandbox/#/dashboard");
  }
  const [{ readySandboxAuth }, { default: App }] = await Promise.all([
    import("./AuthContext"),
    import("@/App"),
  ]);
  await readySandboxAuth();
  root.render(
    <HelmetProvider>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
      <SandboxBar />
    </HelmetProvider>,
  );
}

void start();
