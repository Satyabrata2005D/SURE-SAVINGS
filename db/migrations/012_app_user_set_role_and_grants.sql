-- =============================================================================
-- Migration 012: PostgreSQL 16+ Managed Hosting Compatibility for app_user RLS
-- On managed Postgres (Neon/Supabase/RDS, PostgreSQL 16+), a non-superuser
-- role with CREATEROLE receives admin_option=true, set_option=false when it
-- creates `app_user`, causing `SET LOCAL ROLE app_user` to fail with
-- "permission denied to set role app_user".
-- Granting `app_user` to CURRENT_USER WITH SET TRUE restores strict RLS
-- switching on every customer transaction without elevating app_user.
-- =============================================================================

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_user') THEN
    IF current_user <> 'app_user' THEN
      EXECUTE format('GRANT app_user TO %I WITH SET TRUE', current_user);
    END IF;
  END IF;
END $$;

GRANT USAGE ON SCHEMA public TO app_user;
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO app_user;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO app_user;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO app_user;
