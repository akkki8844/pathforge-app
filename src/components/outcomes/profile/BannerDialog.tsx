import { useRef, useState } from "react";
import { motion } from "framer-motion";
import { Check, ImageUp, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { photoUrlOf } from "@/lib/avatars";
import { PhotoError, PHOTO_TYPES, uploadBannerPhoto } from "@/lib/profilePhoto";
import { BannerArt, BANNER_PRESETS } from "./banners";

const TILE =
  "relative block aspect-[4/1] w-full overflow-hidden rounded-xl ring-1 ring-black/5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 focus-visible:ring-offset-background disabled:opacity-50";

function Picked() {
  return (
    <span className="absolute right-2 top-2 grid h-6 w-6 place-items-center rounded-full bg-white text-[#1d1d1f] shadow-sm">
      <Check className="h-3.5 w-3.5" strokeWidth={3} />
    </span>
  );
}

/**
 * Choosing the profile's cover: a shelf of ready-made covers, as LinkedIn
 * offers, or a photo of your own. A pick shows on the profile behind the
 * dialog at once and is saved straight away.
 */
export function BannerDialog({
  open,
  onOpenChange,
  value,
  onChange,
  userId,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  value: string;
  onChange: (next: string) => Promise<boolean>;
  userId: string;
}) {
  const reduced = useReducedMotion();
  const input = useRef<HTMLInputElement>(null);
  const [uploading, setUploading] = useState(false);
  const photo = photoUrlOf(value);

  const pick = async (next: string) => {
    const saved = await onChange(next);
    if (!saved) toast.error("Your cover is kept on this device, but could not be saved to your account.");
  };

  const upload = async (file: File | undefined) => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      await pick(await uploadBannerPhoto(userId, file));
    } catch (e) {
      toast.error(e instanceof PhotoError ? e.message : "The photo could not be uploaded. Try again.");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <Dialog open={open} onOpenChange={(o) => !uploading && onOpenChange(o)}>
      <DialogContent className="rec-scope max-h-[92svh] overflow-y-auto sm:max-w-2xl">
        <DialogHeader>
          <DialogTitle>Cover</DialogTitle>
          <DialogDescription>Pick a cover for the top of your profile, or use a photo of your own.</DialogDescription>
        </DialogHeader>

        <input
          ref={input}
          type="file"
          accept={PHOTO_TYPES.join(",")}
          className="sr-only"
          tabIndex={-1}
          aria-hidden
          onChange={(e) => void upload(e.target.files?.[0])}
        />

        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3" aria-label="Covers">
          {photo && (
            <li>
              <button type="button" aria-pressed className={cn(TILE, "ring-[3px] ring-foreground")}>
                <img src={photo} alt="" className="h-full w-full object-cover" />
                <Picked />
              </button>
              <span className="mt-1.5 block text-[13px] font-medium">Your photo</span>
            </li>
          )}
          {BANNER_PRESETS.map((preset, i) => {
            const on = value === preset.id;
            return (
              <motion.li
                key={preset.id}
                initial={reduced ? false : { opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ duration: 0.3, delay: Math.min(i * 0.025, 0.25), ease: [0.2, 0, 0, 1] }}
              >
                <motion.button
                  type="button"
                  aria-pressed={on}
                  aria-label={preset.name}
                  disabled={uploading}
                  onClick={() => void pick(preset.id)}
                  whileHover={reduced ? undefined : { y: -2 }}
                  whileTap={reduced ? undefined : { scale: 0.97 }}
                  transition={{ type: "spring", stiffness: 500, damping: 32 }}
                  className={cn(TILE, on && "ring-[3px] ring-foreground")}
                >
                  <BannerArt preset={preset} className="h-full w-full" />
                  {on && <Picked />}
                </motion.button>
                <span className="mt-1.5 block text-[13px] font-medium">{preset.name}</span>
              </motion.li>
            );
          })}
        </ul>

        <DialogFooter className="gap-2 sm:items-center sm:justify-between sm:gap-2">
          <Button
            type="button"
            variant="outline"
            onClick={() => input.current?.click()}
            disabled={uploading}
            className="gap-2"
          >
            {uploading ? <Loader2 className="animate-spin" /> : <ImageUp />}
            {uploading ? "Uploading" : photo ? "Replace photo" : "Upload a photo"}
          </Button>
          <Button type="button" onClick={() => onOpenChange(false)} disabled={uploading}>
            Done
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
