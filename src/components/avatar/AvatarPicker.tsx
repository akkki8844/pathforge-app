import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, Wand2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { cn } from "@/lib/utils";
import { AvatarImage } from "./AvatarImage";
import { AVATAR_PRESETS } from "@/lib/avatar/presets";
import { encodeAvatar, type AvatarConfig } from "@/lib/avatar/schema";
import { LiveAvatar, type LiveAvatarHandle } from "./LiveAvatar";
import { AvatarStudio } from "./AvatarStudio";

interface Props {
  value: AvatarConfig;
  onChange: (next: AvatarConfig) => void;
  disabled?: boolean;
}

/**
 * The avatar block in Settings: your whole character, live, with the
 * profile picture it makes in the corner, beside a shelf of ready-made ones
 * to pick from, and a way into the full editor.
 *
 * Picking is one tap and builds nothing, which is what most people want.
 * Anyone who wants more opens the editor, which starts from whatever they
 * have now, preset or not.
 */
export function AvatarPicker({ value, onChange, disabled }: Props) {
  const [studioOpen, setStudioOpen] = useState(false);
  const live = useRef<LiveAvatarHandle>(null);
  const current = encodeAvatar(value);

  const choose = (next: AvatarConfig) => {
    onChange(next);
    live.current?.react("joy");
  };

  return (
    <div className="grid gap-6 md:grid-cols-[12.5rem_minmax(0,1fr)] md:items-start">
      <div className="flex flex-col items-center gap-4">
        <div className="relative">
          <LiveAvatar
            ref={live}
            config={value}
            figure="full"
            paused={studioOpen}
            className="h-[20rem] w-[11rem] rounded-[1.75rem] shadow-[0_22px_44px_-22px_rgba(20,20,40,0.55)]"
          />
          {/* What everyone else sees: the head-and-shoulders crop. */}
          <AvatarImage
            config={value}
            cssPx={56}
            fixed
            className="pointer-events-none absolute -bottom-3 -right-3 rounded-full ring-4 ring-card"
          />
        </div>
        <Button type="button" onClick={() => setStudioOpen(true)} disabled={disabled} className="gap-2">
          <Wand2 className="h-4 w-4" />
          Edit your avatar
        </Button>
      </div>

      <div className="min-w-0">
        <p className="mb-2.5 text-sm font-medium text-foreground">Or pick a character</p>
        <div className="grid grid-cols-4 gap-2.5 sm:grid-cols-6 lg:grid-cols-8">
          {AVATAR_PRESETS.map((p, i) => {
            const selected = encodeAvatar(p.config) === current;
            return (
              <motion.button
                key={p.id}
                type="button"
                disabled={disabled}
                aria-pressed={selected}
                aria-label={p.name}
                title={p.name}
                onClick={() => choose(p.config)}
                initial={{ opacity: 0, scale: 0.9 }}
                animate={{ opacity: 1, scale: 1 }}
                transition={{ delay: Math.min(i * 0.012, 0.24), type: "spring", stiffness: 420, damping: 28 }}
                className={cn(
                  "group relative aspect-square rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50",
                  selected && "ring-[3px] ring-foreground ring-offset-2 ring-offset-card",
                )}
              >
                {/* Hover tilt as a CSS transform on its own layer, so the
                    avatar image is not redrawn on every frame of it. */}
                <AvatarImage
                  config={p.config}
                  cssPx={80}
                  className={cn(
                    "h-full w-full rounded-full will-change-transform transition-transform duration-200 ease-out",
                    "group-hover:-translate-y-[3px] group-active:scale-95 motion-reduce:transform-none motion-reduce:transition-none",
                    i % 2 ? "group-hover:rotate-3" : "group-hover:-rotate-3",
                  )}
                />
                {selected && (
                  <span className="absolute -right-0.5 -top-0.5 grid h-5 w-5 place-items-center rounded-full bg-foreground text-background">
                    <Check className="h-3 w-3" strokeWidth={3} />
                  </span>
                )}
              </motion.button>
            );
          })}
        </div>
      </div>

      <AvatarStudio
        open={studioOpen}
        onOpenChange={setStudioOpen}
        value={value}
        onSave={(next) => {
          onChange(next);
          // The new character says hi once the editor has closed.
          window.setTimeout(() => live.current?.react("wave"), 260);
        }}
      />
    </div>
  );
}
