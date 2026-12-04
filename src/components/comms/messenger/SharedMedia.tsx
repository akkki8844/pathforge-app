import { useQuery } from "@tanstack/react-query";
import { FileText, Image as ImageIcon, Mic } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { fileSize, listTimestamp } from "@/lib/comms/format";
import { useAttachmentUrl } from "@/hooks/comms/useMessages";
import type { MessageAttachment } from "@/lib/comms/types";

// eslint-disable-next-line @typescript-eslint/no-explicit-any
const table = (name: string): any => (supabase as unknown as { from: (t: string) => unknown }).from(name);

/**
 * "Media and files" in contact / group info, as WhatsApp lays it out: photos
 * as a grid, then documents and voice messages as a list. Read straight from
 * `message_attachments` (members only, by row-level security), so it covers
 * the whole chat rather than only the messages loaded in the thread. Clicking
 * one jumps to the message it came with.
 */
export function SharedMedia({
  conversationId,
  onJumpToMessage,
}: {
  conversationId: string;
  onJumpToMessage: (messageId: string) => void;
}) {
  const { data = [], isLoading } = useQuery({
    queryKey: ["comms", "shared-media", conversationId],
    queryFn: async (): Promise<MessageAttachment[]> => {
      const { data: rows, error } = await table("message_attachments")
        .select("*")
        .eq("conversation_id", conversationId)
        .order("created_at", { ascending: false })
        .limit(60);
      if (error) return [];
      return Array.isArray(rows) ? (rows as MessageAttachment[]) : [];
    },
  });

  const images = data.filter((a) => a.mime_type.startsWith("image/"));
  const others = data.filter((a) => !a.mime_type.startsWith("image/"));

  return (
    <section className="space-y-2">
      <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">
        <ImageIcon className="h-3 w-3" />
        Media and files{data.length ? ` (${data.length})` : ""}
      </h3>
      {isLoading ? (
        <p className="text-xs text-muted-foreground">Loading&hellip;</p>
      ) : data.length === 0 ? (
        <p className="text-xs text-muted-foreground">Photos, documents and voice messages shared here show up here.</p>
      ) : (
        <>
          {images.length > 0 && (
            <ul className="grid grid-cols-3 gap-1.5">
              {images.slice(0, 9).map((a) => (
                <li key={a.id}>
                  <Thumb attachment={a} onOpen={() => onJumpToMessage(a.message_id)} />
                </li>
              ))}
            </ul>
          )}
          {others.length > 0 && (
            <ul className="space-y-1">
              {others.slice(0, 12).map((a) => {
                const voice = a.mime_type.startsWith("audio/");
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      onClick={() => onJumpToMessage(a.message_id)}
                      className="flex w-full items-center gap-2.5 rounded-md px-2 py-1.5 text-left transition-colors hover:bg-accent"
                    >
                      <span className="grid h-8 w-8 shrink-0 place-items-center rounded-md border border-border text-muted-foreground">
                        {voice ? <Mic className="h-4 w-4" /> : <FileText className="h-4 w-4" />}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-xs font-medium text-foreground">
                          {voice ? "Voice message" : a.file_name}
                        </span>
                        <span className="block text-[10px] text-muted-foreground">
                          {fileSize(a.file_size)} &middot; {listTimestamp(a.created_at)}
                        </span>
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </>
      )}
    </section>
  );
}

function Thumb({ attachment, onOpen }: { attachment: MessageAttachment; onOpen: () => void }) {
  const { data: url } = useAttachmentUrl(attachment.storage_path);
  return (
    <button
      type="button"
      onClick={onOpen}
      aria-label={`Open ${attachment.file_name}`}
      className="block aspect-square w-full overflow-hidden rounded-md bg-muted"
    >
      {url ? <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" /> : null}
    </button>
  );
}
