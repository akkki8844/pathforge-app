import { useEffect, useRef, useState, type DragEvent } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { ImageUp, Loader2, RotateCcw, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { cn } from "@/lib/utils";
import { avatarChoice, colorFor, lettersValue, resolveAvatar, serializeAvatar } from "@/lib/avatars";
import { PhotoError, PHOTO_TYPES, uploadProfilePhoto } from "@/lib/profilePhoto";
import { AvatarPicker } from "./AvatarPicker";
import { PathforgeAvatar } from "./PathforgeAvatar";

type Mode = "photo" | "character";

interface Props {
  /** What `profiles.avatar_url` holds now (or the unsaved draft of it). */
  value: string | null;
  onChange: (next: string) => void;
  userId: string;
  name: string | null | undefined;
  disabled?: boolean;
}

/**
 * Choosing a profile picture: a photo of your own or a Pathforge character.
 * Until either is picked, everyone shows their initials on a colour taken from
 * their user id, so there is nothing to set up for that. Each change goes to
 * `onChange` at once; whoever renders this decides when it is saved.
 */
export function ProfilePhotoPicker({ value, onChange, userId, name, disabled }: Props) {
  const reduced = useReducedMotion();
  const choice = avatarChoice(value, userId);
  const [mode, setMode] = useState<Mode>(choice.kind === "character" ? "character" : "photo");
  const [uploading, setUploading] = useState(false);
  const [dragging, setDragging] = useState(false);
  const input = useRef<HTMLInputElement>(null);

  // Follow the value when it changes from outside (Settings loads it after the
  // first paint).
  useEffect(() => {
    if (choice.kind !== "letters") setMode(choice.kind);
  }, [choice.kind]);

  /** Back to initials, on the colour the user id picks. */
  const resetToInitials = () => onChange(lettersValue(colorFor(userId)));

  const upload = async (file: File | undefined) => {
    if (!file || uploading) return;
    setUploading(true);
    try {
      onChange(await uploadProfilePhoto(userId, file));
    } catch (e) {
      toast.error(e instanceof PhotoError ? e.message : "The photo could not be uploaded. Try again.");
    } finally {
      setUploading(false);
      if (input.current) input.current.value = "";
    }
  };

  const onDrop = (e: DragEvent) => {
    e.preventDefault();
    setDragging(false);
    if (!disabled) void upload(e.dataTransfer.files?.[0]);
  };

  return (
    <div className="grid gap-6 sm:grid-cols-[8.5rem_minmax(0,1fr)] sm:items-start">
      <div className="flex flex-col items-center gap-2.5 text-center">
        <AnimatePresence mode="popLayout" initial={false}>
          <motion.div
            key={value ?? "none"}
            initial={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.86 }}
            animate={reduced ? { opacity: 1 } : { opacity: 1, scale: 1 }}
            exit={reduced ? { opacity: 0 } : { opacity: 0, scale: 0.94 }}
            transition={{ type: "spring", stiffness: 420, damping: 30 }}
          >
            <PathforgeAvatar
              stored={value}
              seed={userId}
              name={name}
              size={112}
              className="shadow-[0_10px_24px_-12px_rgba(15,23,42,0.45)] ring-4 ring-card"
            />
          </motion.div>
        </AnimatePresence>
        <p className="text-[12px] leading-snug text-muted-foreground">
          {choice.kind === "letters" ? "Your initials show until you pick a photo or an avatar" : "What everyone sees beside your name"}
        </p>
        {choice.kind !== "letters" && (
          <Button
            type="button"
            variant="ghost"
            size="sm"
            onClick={resetToInitials}
            disabled={disabled || uploading}
            className="h-8 gap-1.5 text-[13px] text-muted-foreground hover:text-foreground"
          >
            <RotateCcw className="!size-3.5" />
            Use my initials
          </Button>
        )}
      </div>

      <Tabs value={mode} onValueChange={(m) => setMode(m as Mode)} className="min-w-0">
        <TabsList className="w-full sm:w-auto">
          <TabsTrigger value="photo" className="flex-1 sm:flex-none">Photo</TabsTrigger>
          <TabsTrigger value="character" className="flex-1 sm:flex-none">Avatar</TabsTrigger>
        </TabsList>

        <TabsContent value="photo" className="mt-4">
          <input
            ref={input}
            type="file"
            accept={PHOTO_TYPES.join(",")}
            className="sr-only"
            tabIndex={-1}
            aria-hidden
            onChange={(e) => void upload(e.target.files?.[0])}
          />
          <div
            onDragOver={(e) => {
              e.preventDefault();
              if (!disabled) setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={onDrop}
            className={cn(
              "flex flex-col items-center gap-3 rounded-2xl border-2 border-dashed border-border px-5 py-7 text-center transition-colors",
              dragging && "border-primary bg-primary/5",
            )}
          >
            <span className="grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary">
              {uploading ? <Loader2 className="h-5 w-5 animate-spin" /> : <ImageUp className="h-5 w-5" />}
            </span>
            <div>
              <p className="text-[15px] font-semibold">
                {uploading ? "Uploading" : choice.kind === "photo" ? "Replace your photo" : "Upload a photo"}
              </p>
              <p className="mt-1 text-[13px] leading-snug text-muted-foreground">
                Drop an image here or choose one. JPG, PNG, WebP or GIF, up to 10 MB. It is cut to a square
                from the middle.
              </p>
            </div>
            <div className="flex flex-wrap justify-center gap-2">
              <Button type="button" onClick={() => input.current?.click()} disabled={disabled || uploading} className="gap-2">
                <ImageUp />
                Choose a photo
              </Button>
              {choice.kind === "photo" && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={resetToInitials}
                  disabled={disabled || uploading}
                  className="gap-2"
                >
                  <Trash2 />
                  Remove photo
                </Button>
              )}
            </div>
          </div>
          <p className="mt-2.5 text-[12px] leading-snug text-muted-foreground">
            Your photo is shown to anyone you chat with on Pathforge. Use a picture of yourself you are happy for others to see.
          </p>
        </TabsContent>

        <TabsContent value="character" className="mt-4">
          <AvatarPicker
            value={resolveAvatar(choice.kind === "character" ? value : null, userId)}
            onChange={(next) => onChange(serializeAvatar(next))}
            disabled={disabled}
          />
        </TabsContent>
      </Tabs>
    </div>
  );
}
