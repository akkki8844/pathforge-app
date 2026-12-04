import { useRef } from "react";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { cn } from "@/lib/utils";
import { closeMax, useMax, type MaxItem } from "./maxStore";

/** The page's one maximized-video viewer (see maxStore.ts). */
export function MaxView() {
  const item = useMax();
  // Keep the last item on screen while the dialog plays its closing animation.
  const last = useRef<MaxItem | null>(null);
  if (item) last.current = item;
  const shown = item ?? last.current;
  return (
    <Dialog open={!!item} onOpenChange={(o) => !o && closeMax()}>
      {shown ? <MaxContent item={shown} /> : null}
    </Dialog>
  );
}

function MaxContent({ item }: { item: MaxItem }) {
  const startAt = item.kind === "film" ? item.startAt ?? 0 : 0;

  return (
    <DialogContent
      className={cn(
        "max-w-none gap-0 overflow-hidden rounded-2xl border-0 bg-black p-0 [&>button]:z-10 [&>button]:rounded-full [&>button]:bg-black/60 [&>button]:p-1.5 [&>button]:text-white [&>button]:opacity-90",
        item.kind === "clip" ? "w-[min(92vw,560px)]" : item.kind === "node" ? "w-[min(94vw,1100px)]" : "w-[min(94vw,1280px)]",
      )}
      // The app's dialog look adds padding; a video fills the whole panel.
      style={{ padding: 0 }}
    >
      <DialogTitle className="sr-only">{item.title}</DialogTitle>
      {item.kind === "film" ? (
        <video
          // A film opened from the playing loop carries on from the same moment.
          onLoadedMetadata={(e) => {
            const v = e.currentTarget;
            if (startAt > 0 && startAt < v.duration - 0.5) v.currentTime = startAt;
          }}
          src={item.src}
          poster={item.poster}
          controls
          autoPlay
          playsInline
          preload="auto"
          className="aspect-video w-full bg-black"
        />
      ) : item.kind === "clip" ? (
        <div className="relative">
          <video
            src={item.src}
            poster={item.poster}
            autoPlay
            loop
            muted
            playsInline
            preload="auto"
            aria-hidden="true"
            className="block h-auto w-full bg-black"
          />
          {item.caption ? (
            <p
              aria-hidden="true"
              className="pointer-events-none absolute inset-x-3 bottom-3 text-balance text-center text-[clamp(1.4rem,5vw,2.25rem)] uppercase leading-[1.05] text-white"
              style={{
                fontFamily: 'Impact, "Arial Black", "Helvetica Neue", sans-serif',
                fontFeatureSettings: "normal",
                textShadow: "2px 2px 0 #000, -2px -2px 0 #000, 2px -2px 0 #000, -2px 2px 0 #000, 0 2px 6px rgba(0,0,0,0.6)",
              }}
            >
              {item.caption}
            </p>
          ) : null}
        </div>
      ) : (
        <div className="relative aspect-[800/440] w-full">{item.node}</div>
      )}
    </DialogContent>
  );
}
