-- Account deletion fails for any admin who has ever sent an email campaign.
--
-- email_campaigns.created_by was declared
--
--   created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE SET NULL
--
-- (20260513041244_97f850ff-829d-463f-afe2-2850e1ff215f.sql:5), which is self
-- contradictory: when the referenced auth user is deleted, Postgres tries to
-- write NULL into a NOT NULL column and raises 23502. That aborts the whole
-- auth.admin.deleteUser() transaction, so BOTH deletion paths break --
-- `delete-account` (an admin deleting their own account) and `admin-delete-user`
-- (an admin deleting another). Neither can succeed while such a row exists.
--
-- The FK's intent is the one to keep: a campaign is an audit record and should
-- outlive the account that sent it, with the author's identity released. So the
-- column becomes nullable rather than the FK becoming CASCADE -- deleting an
-- admin must not silently erase the history of what they broadcast.
--
-- This is the only FK to auth.users in the schema that is neither CASCADE nor
-- nullable; every other one already deletes cleanly.

ALTER TABLE public.email_campaigns
  ALTER COLUMN created_by DROP NOT NULL;
