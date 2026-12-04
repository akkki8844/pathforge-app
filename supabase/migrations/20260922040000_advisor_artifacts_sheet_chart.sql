-- Two more artifact kinds: a spreadsheet and a chart.
--
-- `advisor_artifacts.kind` is a CHECK rather than an enum, so widening it is a
-- drop and re-add of the constraint. Nothing existing changes: every value
-- already stored is still in the list, so the re-add validates against the
-- current rows without a rewrite.
--
-- Why these two and not a generic "file": the kind is what the UI renders from.
-- A spreadsheet previews as a table read from content_json, a chart previews as
-- the SVG it was generated as, and a row that only said "file" could do
-- neither. The five existing kinds earn their place the same way.

ALTER TABLE public.advisor_artifacts DROP CONSTRAINT IF EXISTS advisor_artifacts_kind_check;

ALTER TABLE public.advisor_artifacts
  ADD CONSTRAINT advisor_artifacts_kind_check
  CHECK (kind = ANY (ARRAY[
    'plan'::text,
    'document'::text,
    'pdf'::text,
    'slides'::text,
    'image'::text,
    'sheet'::text,
    'chart'::text
  ]));
