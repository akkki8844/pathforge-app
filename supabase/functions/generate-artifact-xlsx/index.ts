// Generate an .xlsx workbook from a structured table using SheetJS.
//
// Same shape as its three siblings (pdf/docx/pptx): verify the caller, render,
// upload to `advisor-artifacts` under the caller's own id, insert the row with
// the caller's JWT so RLS applies, hand the row back.
//
// `content_json` holds the same columns and rows the workbook was built from,
// not a description of it — that is what lets the chat preview a real table
// without downloading and parsing the file it just made.
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import * as XLSX from "https://esm.sh/xlsx@0.18.5";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

// Bounds, not suggestions. A model asked for "all my options" will happily
// emit a thousand rows, and this runs inside the advisor's request.
const MAX_COLUMNS = 24;
const MAX_ROWS = 500;
const MAX_CELL = 500;

async function verifyAuth(req: Request) {
  const authHeader = req.headers.get("Authorization");
  if (!authHeader?.startsWith("Bearer ")) return { authorized: false } as const;
  const supabase = createClient(
    Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const token = authHeader.replace("Bearer ", "");
  const { data: { user }, error } = await supabase.auth.getUser(token);
  if (error || !user) return { authorized: false } as const;
  return { authorized: true, userId: user.id, authHeader } as const;
}

/** A cell as the sheet should hold it: a number stays a number so it can be summed. */
function cell(raw: unknown): string | number {
  if (typeof raw === "number" && Number.isFinite(raw)) return raw;
  const text = raw === null || raw === undefined ? "" : String(raw);
  // A leading =, +, - or @ is what makes a spreadsheet cell a formula when the
  // file is opened. These values came from a model, which means they came in
  // part from whatever the student pasted into the chat, so a cell that starts
  // one is prefixed with an apostrophe and stays text.
  const trimmed = text.slice(0, MAX_CELL);
  return /^[=+\-@\t\r]/.test(trimmed) ? `'${trimmed}` : trimmed;
}

serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  try {
    const auth = await verifyAuth(req);
    if (!auth.authorized) {
      return new Response(JSON.stringify({ error: "Unauthorized" }), {
        status: 401, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const { title, columns, rows, sheetName, conversationId } = await req.json();
    if (!title || !Array.isArray(columns) || columns.length === 0 || !Array.isArray(rows)) {
      return new Response(JSON.stringify({ error: "title, columns and rows required" }), {
        status: 400, headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const safeTitle = String(title).slice(0, 120);
    const usedColumns = columns.slice(0, MAX_COLUMNS).map((c: unknown) => String(c ?? "").slice(0, 120));
    const usedRows = rows.slice(0, MAX_ROWS).map((r: unknown) =>
      (Array.isArray(r) ? r : []).slice(0, usedColumns.length).map(cell),
    );

    const matrix = [usedColumns, ...usedRows];
    const sheet = XLSX.utils.aoa_to_sheet(matrix);

    // Column widths from the content. The default is 8 characters, which turns
    // every university name in the first column into "Massachu…".
    sheet["!cols"] = usedColumns.map((header, i) => {
      const longest = usedRows.reduce(
        (max, row) => Math.max(max, String(row[i] ?? "").length),
        header.length,
      );
      return { wch: Math.min(Math.max(longest + 2, 10), 60) };
    });
    // Freeze the header, so scrolling a 200-row sheet does not lose the labels.
    sheet["!freeze"] = { xSplit: "0", ySplit: "1", topLeftCell: "A2", activePane: "bottomLeft", state: "frozen" };

    const book = XLSX.utils.book_new();
    // Excel rejects a sheet name over 31 characters or containing : \ / ? * [ ]
    const tab = String(sheetName || safeTitle).replace(/[:\\/?*[\]]/g, " ").slice(0, 31).trim() || "Sheet1";
    XLSX.utils.book_append_sheet(book, sheet, tab);

    const bytes = new Uint8Array(XLSX.write(book, { bookType: "xlsx", type: "array" }));

    const path = `${auth.userId}/${crypto.randomUUID()}/${safeTitle.replace(/[^a-z0-9-_ ]/gi, "").trim() || "sheet"}.xlsx`;
    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_ANON_KEY")!,
      { global: { headers: { Authorization: auth.authHeader } } },
    );
    const mime = "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet";
    const { error: upErr } = await supabase.storage.from("advisor-artifacts").upload(path, bytes, {
      contentType: mime, upsert: false,
    });
    if (upErr) throw upErr;

    const { data: row, error: insErr } = await supabase.from("advisor_artifacts").insert({
      user_id: auth.userId, conversation_id: conversationId || null,
      kind: "sheet", title: safeTitle,
      content_json: { columns: usedColumns, rows: usedRows },
      file_path: path, file_mime: mime,
    }).select().single();
    if (insErr) throw insErr;

    return new Response(JSON.stringify({ artifact: row }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e) {
    console.error("generate-artifact-xlsx error", e);
    return new Response(JSON.stringify({ error: (e as Error).message }), {
      status: 500, headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
