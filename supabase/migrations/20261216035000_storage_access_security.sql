
-- ============================================================
-- CAREERPLACE - STORAGE ACCESS SECURITY
-- Migration: 20261216035000_storage_access_security
--
-- Phase 1:
-- 1. Prevent banned users from authorized Storage operations.
-- 2. Restrict avatar listing to the owner's folder.
-- 3. Prevent unnecessary file overwrite operations.
-- 4. Preserve employer access to eligible application CVs.
-- 5. Preserve bucket configuration and existing files.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';


-- ============================================================
-- 1. VERIFY EXISTING STORAGE SECURITY
-- ============================================================

DO $preflight$
BEGIN

    IF NOT EXISTS (
        SELECT 1
        FROM pg_class c
        JOIN pg_namespace n
            ON n.oid = c.relnamespace
        WHERE n.nspname = 'storage'
          AND c.relname = 'objects'
          AND c.relrowsecurity = true
    ) THEN
        RAISE EXCEPTION 'Storage objects RLS is not enabled';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM storage.buckets
        WHERE id = 'avatars'
          AND public = true
          AND file_size_limit = 2097152
    ) THEN
        RAISE EXCEPTION 'Unexpected avatars bucket configuration';
    END IF;

    IF (
        SELECT COUNT(*)
        FROM storage.buckets
        WHERE id IN ('cv-uploads', 'profile-cvs')
          AND public = false
          AND file_size_limit = 5242880
    ) <> 2 THEN
        RAISE EXCEPTION 'Unexpected CV bucket configuration';
    END IF;

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname =
              'Employers can read applicant CVs for own jobs'
    ) THEN
        RAISE EXCEPTION 'Employer CV access policy missing';
    END IF;

    RAISE NOTICE 'Storage preflight checks passed';

END;
$preflight$;


-- ============================================================
-- 2. GLOBAL NON-BANNED STORAGE GUARD
--
-- Restrictive policies are combined with permissive policies
-- using AND instead of OR.
--
-- This guard does not grant new access by itself.
-- ============================================================

DROP POLICY IF EXISTS
    "CareerPlace storage requires non-banned user"
ON storage.objects;

CREATE POLICY
    "CareerPlace storage requires non-banned user"

ON storage.objects

AS RESTRICTIVE

FOR ALL

TO authenticated

USING (

    bucket_id NOT IN (
        'avatars',
        'profile-cvs',
        'cv-uploads'
    )

    OR (

        (SELECT auth.uid()) IS NOT NULL

        AND (
            SELECT public.is_current_user_banned()
        ) IS FALSE

    )

)

WITH CHECK (

    bucket_id NOT IN (
        'avatars',
        'profile-cvs',
        'cv-uploads'
    )

    OR (

        (SELECT auth.uid()) IS NOT NULL

        AND (
            SELECT public.is_current_user_banned()
        ) IS FALSE

    )

);


-- ============================================================
-- 3. RESTRICT AVATAR OBJECT LISTING
--
-- Public URL downloads remain available because the
-- avatars bucket itself is still public.
-- ============================================================

DROP POLICY IF EXISTS
    "Public read avatars"
ON storage.objects;

DROP POLICY IF EXISTS
    "Users can read own avatar objects"
ON storage.objects;

CREATE POLICY
    "Users can read own avatar objects"

ON storage.objects

FOR SELECT

TO authenticated

USING (

    bucket_id = 'avatars'

    AND (SELECT auth.uid()) IS NOT NULL

    AND (storage.foldername(name))[1]
        = (SELECT auth.uid())::text

);


-- ============================================================
-- 4. REMOVE UNNECESSARY OVERWRITE PERMISSIONS
--
-- Application routes already upload new files using
-- upsert: false and remove older files afterward.
-- ============================================================

DROP POLICY IF EXISTS
    "Users can update own avatar"
ON storage.objects;

DROP POLICY IF EXISTS
    "Users can update own profile CV"
ON storage.objects;


-- ============================================================
-- 5. PRESERVE EXISTING EMPLOYER AND OWNER ACCESS
--
-- Existing CV SELECT and INSERT policies are retained.
--
-- Existing avatar/profile CV DELETE policies are retained.
--
-- Application CV DELETE remains unavailable until
-- reference integrity and cleanup behavior are secured.
-- ============================================================


-- ============================================================
-- 6. VERIFY POLICY CONFIGURATION
-- ============================================================

DO $checks$
DECLARE
    v_count integer;
BEGIN

    -- Verify restrictive guard.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname =
              'CareerPlace storage requires non-banned user'
          AND permissive = 'RESTRICTIVE'
          AND cmd = 'ALL'
          AND roles = ARRAY['authenticated']::name[]
          AND qual IS NOT NULL
          AND with_check IS NOT NULL
    ) THEN
        RAISE EXCEPTION 'Restrictive storage guard missing';
    END IF;


    -- Verify public avatar listing policy is removed.

    IF EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname = 'Public read avatars'
    ) THEN
        RAISE EXCEPTION 'Public avatar listing still enabled';
    END IF;


    -- Verify owner-only avatar metadata access.

    IF NOT EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname =
              'Users can read own avatar objects'
          AND cmd = 'SELECT'
          AND roles = ARRAY['authenticated']::name[]
    ) THEN
        RAISE EXCEPTION 'Avatar owner access policy missing';
    END IF;


    -- Verify unnecessary overwrite policies removed.

    IF EXISTS (
        SELECT 1
        FROM pg_policies
        WHERE schemaname = 'storage'
          AND tablename = 'objects'
          AND policyname IN (
              'Users can update own avatar',
              'Users can update own profile CV'
          )
    ) THEN
        RAISE EXCEPTION 'Unexpected storage overwrite policy';
    END IF;


    -- Verify existing required policies preserved.

    SELECT COUNT(*)
    INTO v_count
    FROM pg_policies
    WHERE schemaname = 'storage'
      AND tablename = 'objects'
      AND policyname IN (
          'Users can delete own avatar',
          'Users can delete own profile CV',
          'Users can upload own avatar',
          'Users can upload own profile CV',
          'cv: upload ke folder sendiri',
          'Employers can read applicant CVs for own jobs',
          'Users can read own profile CV',
          'cv: baca punya sendiri'
      );

    IF v_count <> 8 THEN
        RAISE EXCEPTION
            'Required storage policies missing: % of 8',
            v_count;
    END IF;

    RAISE NOTICE 'Restrictive storage guard verified';
    RAISE NOTICE 'Avatar listing protection verified';
    RAISE NOTICE 'Overwrite protection verified';
    RAISE NOTICE 'Existing access policies preserved: 8/8';

    RAISE NOTICE
        'STORAGE ACCESS SECURITY HARDENING PASSED';

END;
$checks$;

COMMIT;
