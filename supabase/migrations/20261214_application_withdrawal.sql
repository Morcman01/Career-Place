-- =====================================================
-- CareerPlace
-- Migration: Application Withdrawal and Reapply
-- =====================================================
-- DRAFT: Review sebelum dijalankan di database bersama.

BEGIN;

LOCK TABLE public.applications
IN ACCESS EXCLUSIVE MODE;

-- =====================================================
-- 1. Pemeriksaan data lama
-- =====================================================

DO $$
BEGIN
    IF EXISTS (
        SELECT 1
        FROM public.applications
        WHERE status = 'withdrawn'
    ) THEN
        RAISE EXCEPTION
            'Existing withdrawn applications require backfill review';
    END IF;
END;
$$;

-- =====================================================
-- 2. Penambahan kolom
-- =====================================================

ALTER TABLE public.applications
ADD COLUMN attempt_count INTEGER NOT NULL DEFAULT 1,
ADD COLUMN withdrawn_at TIMESTAMPTZ;

ALTER TABLE public.applications
ADD CONSTRAINT applications_attempt_count_check
CHECK (attempt_count BETWEEN 1 AND 2);

COMMENT ON COLUMN public.applications.attempt_count IS
'Jumlah percobaan melamar, maksimal dua kali per lowongan.';

COMMENT ON COLUMN public.applications.withdrawn_at IS
'Waktu pembatalan lamaran terakhir.';

ALTER TABLE public.applications
ENABLE ROW LEVEL SECURITY;

-- =====================================================
-- 3. Pengamanan hak akses kolom
-- =====================================================

REVOKE INSERT, UPDATE
ON TABLE public.applications
FROM PUBLIC, anon, authenticated;

REVOKE INSERT (
    id,
    job_id,
    applicant_id,
    message,
    status,
    created_at,
    updated_at,
    cv_url,
    accepted_at,
    attempt_count,
    withdrawn_at
)
ON TABLE public.applications
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE (
    id,
    job_id,
    applicant_id,
    message,
    status,
    created_at,
    updated_at,
    cv_url,
    accepted_at,
    attempt_count,
    withdrawn_at
)
ON TABLE public.applications
FROM PUBLIC, anon, authenticated;

-- Kolom yang boleh diisi ketika melamar pertama kali

GRANT INSERT (
    job_id,
    applicant_id,
    message,
    cv_url
)
ON TABLE public.applications
TO authenticated;

-- Pertahankan kompatibilitas API penerimaan pelamar

GRANT UPDATE (
    status,
    accepted_at
)
ON TABLE public.applications
TO authenticated;

-- =====================================================
-- 4. Validasi perubahan status oleh pemberi kerja
-- =====================================================

CREATE OR REPLACE FUNCTION
public.guard_application_status_update()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $$
BEGIN
    IF current_user IN ('authenticated', 'anon') THEN

        IF auth.uid() IS NULL
           OR public.is_current_user_banned()
           OR NOT public.is_job_employer(OLD.job_id)
        THEN
            RAISE EXCEPTION
                'APPLICATION_UPDATE_FORBIDDEN';
        END IF;

        IF OLD.status <> 'pending' THEN
            RAISE EXCEPTION
                'APPLICATION_NOT_PENDING';
        END IF;

        IF NEW.status NOT IN ('accepted', 'rejected') THEN
            RAISE EXCEPTION
                'INVALID_APPLICATION_STATUS';
        END IF;

        IF NEW.status = 'accepted' THEN
            NEW.accepted_at := now();
        ELSE
            NEW.accepted_at := NULL;
        END IF;

    END IF;

    RETURN NEW;
END;
$$;

CREATE TRIGGER applications_guard_status_update
BEFORE UPDATE ON public.applications
FOR EACH ROW
EXECUTE FUNCTION public.guard_application_status_update();

-- =====================================================
-- 5. Fungsi pembatalan lamaran
-- =====================================================

CREATE OR REPLACE FUNCTION public.withdraw_application(
    p_application_id UUID,
    p_expected_attempt INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_application public.applications%ROWTYPE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;

    IF public.is_current_user_banned() THEN
        RAISE EXCEPTION 'USER_BANNED';
    END IF;

    SELECT *
    INTO v_application
    FROM public.applications
    WHERE id = p_application_id
      AND applicant_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPLICATION_NOT_FOUND';
    END IF;

    IF v_application.attempt_count
        IS DISTINCT FROM p_expected_attempt
    THEN
        RAISE EXCEPTION 'APPLICATION_CHANGED';
    END IF;

    IF v_application.status <> 'pending' THEN
        RAISE EXCEPTION 'APPLICATION_NOT_PENDING';
    END IF;

    UPDATE public.applications
    SET
        status = 'withdrawn',
        withdrawn_at = now()
    WHERE id = v_application.id
    RETURNING *
    INTO v_application;

    RETURN jsonb_build_object(
        'ok', true,
        'applicationId', v_application.id,
        'status', v_application.status,
        'attemptCount', v_application.attempt_count,
        'remainingAttempts', 2 - v_application.attempt_count,
        'withdrawnAt', v_application.withdrawn_at,
        'canReapply', v_application.attempt_count < 2
    );
END;
$$;

-- =====================================================
-- 6. Fungsi melamar kembali
-- =====================================================

CREATE OR REPLACE FUNCTION public.reapply_to_job(
    p_job_id UUID,
    p_message TEXT DEFAULT NULL,
    p_cv_url TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $$
DECLARE
    v_user_id UUID;
    v_application public.applications%ROWTYPE;
BEGIN
    v_user_id := auth.uid();

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;

    IF public.is_current_user_banned() THEN
        RAISE EXCEPTION 'USER_BANNED';
    END IF;

    IF NOT public.application_profile_is_complete() THEN
        RAISE EXCEPTION 'PROFILE_INCOMPLETE';
    END IF;

    IF char_length(COALESCE(p_message, '')) > 1000 THEN
        RAISE EXCEPTION 'MESSAGE_TOO_LONG';
    END IF;

    -- Memastikan CV berada pada folder pengguna sendiri

    IF NOT public.application_cv_is_valid(
        p_job_id,
        p_cv_url
    ) THEN
        RAISE EXCEPTION 'INVALID_CV_PATH';
    END IF;

    -- Pastikan lamaran sebelumnya benar-benar milik user
    -- Kunci lowongan terlebih dahulu

    PERFORM 1
    FROM public.job_listings j
    WHERE j.id = p_job_id
    AND j.status = 'open'
    AND j.moderation_status = 'active'
    AND j.employer_id <> v_user_id
    AND (
        j.expires_at IS NULL
        OR j.expires_at > now()
    )
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_AVAILABLE';
    END IF;

    -- Kemudian kunci lamaran milik pengguna

    SELECT *
    INTO v_application
    FROM public.applications
    WHERE job_id = p_job_id
    AND applicant_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPLICATION_NOT_FOUND';
    END IF;

    IF v_application.status <> 'withdrawn' THEN
        RAISE EXCEPTION 'APPLICATION_NOT_WITHDRAWN';
    END IF;

    IF v_application.attempt_count >= 2 THEN
        RAISE EXCEPTION 'APPLICATION_LIMIT_REACHED';
    END IF;

    UPDATE public.applications
    SET
        status = 'pending',
        attempt_count = attempt_count + 1,
        message = NULLIF(btrim(p_message), ''),
        cv_url = p_cv_url,
        accepted_at = NULL
    WHERE id = v_application.id
    RETURNING *
    INTO v_application;

    RETURN jsonb_build_object(
        'ok', true,
        'applicationId', v_application.id,
        'status', v_application.status,
        'attemptCount', v_application.attempt_count,
        'remainingAttempts', 2 - v_application.attempt_count
    );
END;
$$;

-- =====================================================
-- 7. Batasi akses RPC
-- =====================================================

REVOKE ALL
ON FUNCTION public.withdraw_application(UUID, INTEGER)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.withdraw_application(UUID, INTEGER)
TO authenticated;

REVOKE ALL
ON FUNCTION public.reapply_to_job(UUID, TEXT, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.reapply_to_job(UUID, TEXT, TEXT)
TO authenticated;

-- =====================================================
-- 8. Hak baca kolom tambahan
-- =====================================================

GRANT SELECT (
    attempt_count,
    withdrawn_at
)
ON TABLE public.applications
TO authenticated;

-- =====================================================
-- 9. Perhitungan jumlah pelamar
-- =====================================================

CREATE OR REPLACE FUNCTION
public.get_job_application_counts(p_job_ids UUID[])
RETURNS TABLE (
    job_id UUID,
    applicant_count BIGINT
)
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$

    SELECT
        a.job_id,
        COUNT(*)::BIGINT AS applicant_count

    FROM public.applications a

    JOIN public.job_listings j
        ON j.id = a.job_id

    WHERE a.job_id = ANY(p_job_ids)

      AND a.status <> 'withdrawn'

      AND (
          j.status = 'open'
          OR j.employer_id = auth.uid()
          OR a.applicant_id = auth.uid()
      )

    GROUP BY a.job_id;

$function$;

-- =====================================================
-- 10. Validasi ketersediaan lowongan
-- =====================================================

CREATE OR REPLACE FUNCTION
public.can_apply_to_job(p_job_id UUID)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.job_listings j

        WHERE j.id = p_job_id

          AND j.status = 'open'

          AND j.moderation_status = 'active'

          AND j.employer_id <> auth.uid()

          AND (
              j.expires_at IS NULL
              OR j.expires_at > now()
          )
    );

$function$;

-- =====================================================
-- 11. Validasi kelengkapan profil
-- =====================================================

CREATE OR REPLACE FUNCTION
public.application_profile_is_complete()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$

    SELECT EXISTS (
        SELECT 1
        FROM public.profiles p
        WHERE p.id = auth.uid()
          AND p.profile_completed IS TRUE
          AND COALESCE(p.full_name, '') ~ '[^[:space:]]'
          AND p.birth_date IS NOT NULL
          AND COALESCE(p.gender, '') <> ''
          AND COALESCE(p.province, '') ~ '[^[:space:]]'
          AND COALESCE(p.city, '') ~ '[^[:space:]]'
          AND COALESCE(p.phone, '') ~ '[^[:space:]]'
    );

$function$;

REVOKE ALL
ON FUNCTION public.application_profile_is_complete()
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.application_profile_is_complete()
TO authenticated;


-- =====================================================
-- 12. Validasi lokasi dan keberadaan CV
-- =====================================================

CREATE OR REPLACE FUNCTION
public.application_cv_is_valid(
    p_job_id UUID,
    p_cv_url TEXT
)
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = ''
AS $function$

    SELECT CASE

        WHEN auth.uid() IS NULL THEN false

        WHEN p_cv_url IS NULL THEN true

        ELSE (
            split_part(p_cv_url, '/', 1) = auth.uid()::text

            AND split_part(p_cv_url, '/', 2)
                LIKE p_job_id::text || '-%'

            AND array_length(
                string_to_array(p_cv_url, '/'), 1
            ) = 2

            AND p_cv_url ~* '\.(pdf|doc|docx)$'

            AND EXISTS (
                SELECT 1
                FROM storage.objects o
                WHERE o.bucket_id = 'cv-uploads'
                  AND o.name = p_cv_url
            )
        )

    END;

$function$;

REVOKE ALL
ON FUNCTION public.application_cv_is_valid(UUID, TEXT)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.application_cv_is_valid(UUID, TEXT)
TO authenticated;


-- =====================================================
-- 13. Pengamanan policy INSERT lamaran pertama
-- =====================================================

ALTER POLICY applications_insert
ON public.applications
WITH CHECK (
    auth.uid() IS NOT NULL

    AND applicant_id = auth.uid()

    AND NOT public.is_current_user_banned()

    AND public.application_profile_is_complete()

    AND public.can_apply_to_job(job_id)

    AND status = 'pending'

    AND attempt_count = 1

    AND accepted_at IS NULL

    AND withdrawn_at IS NULL

    AND char_length(COALESCE(message, '')) <= 1000

    AND public.application_cv_is_valid(job_id, cv_url)
);

-- =====================================================
-- 14. RPC keputusan penerimaan pelamar
-- =====================================================

CREATE OR REPLACE FUNCTION
public.decide_job_application(
    p_job_id UUID,
    p_application_id UUID,
    p_expected_attempt INTEGER,
    p_next_status TEXT,
    p_close_job BOOLEAN DEFAULT true
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$

DECLARE
    v_user_id UUID;
    v_job public.job_listings%ROWTYPE;
    v_application public.applications%ROWTYPE;
    v_accepted_count BIGINT;
    v_accepted_at TIMESTAMPTZ;

BEGIN

    v_user_id := auth.uid();

    -- Autentikasi

    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'UNAUTHENTICATED';
    END IF;

    IF public.is_current_user_banned() THEN
        RAISE EXCEPTION 'USER_BANNED';
    END IF;

    -- Validasi parameter

    IF p_next_status IS NULL
       OR p_next_status NOT IN ('accepted', 'rejected')
    THEN
        RAISE EXCEPTION 'INVALID_APPLICATION_STATUS';
    END IF;

    IF p_expected_attempt IS NULL
       OR p_expected_attempt NOT IN (1, 2)
    THEN
        RAISE EXCEPTION 'INVALID_APPLICATION_ATTEMPT';
    END IF;

    -- Pemeriksaan kepemilikan lowongan

    -- Kunci lowongan sekaligus verifikasi kepemilikan

    SELECT *
    INTO v_job
    FROM public.job_listings
    WHERE id = p_job_id
    AND employer_id = v_user_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_FOUND';
    END IF;

    -- Kemudian kunci lamaran

    SELECT *
    INTO v_application
    FROM public.applications
    WHERE id = p_application_id
    AND job_id = p_job_id
    FOR UPDATE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'APPLICATION_NOT_FOUND';
    END IF;

    -- Validasi percobaan lamaran

    IF v_application.attempt_count
    IS DISTINCT FROM p_expected_attempt
    THEN
        RAISE EXCEPTION 'APPLICATION_CHANGED';
    END IF;

    IF v_application.status = 'withdrawn' THEN
        RAISE EXCEPTION 'APPLICATION_WITHDRAWN';
    END IF;

    IF v_application.status <> 'pending' THEN
        RAISE EXCEPTION 'APPLICATION_NOT_PENDING';
    END IF;

    -- Pemeriksaan kapasitas pekerja

    IF p_next_status = 'accepted' THEN

        SELECT COUNT(*)
        INTO v_accepted_count
        FROM public.applications
        WHERE job_id = p_job_id
          AND status = 'accepted';

        IF v_accepted_count >=
            GREATEST(1, v_job.workers_needed)
        THEN
            RAISE EXCEPTION 'JOB_CAPACITY_REACHED';
        END IF;

        v_accepted_at := now();

    ELSE

        v_accepted_at := NULL;

    END IF;

    -- Update status lamaran

    UPDATE public.applications
    SET
        status = p_next_status,
        accepted_at = v_accepted_at
    WHERE id = v_application.id
    RETURNING *
    INTO v_application;

    -- Pencatatan pekerja yang diterima

    IF p_next_status = 'accepted' THEN

        INSERT INTO public.job_hires (
            job_id,
            application_id,
            employer_id,
            worker_id,
            hired_at
        )
        VALUES (
            v_job.id,
            v_application.id,
            v_user_id,
            v_application.applicant_id,
            v_accepted_at
        );

        v_accepted_count := v_accepted_count + 1;

        -- Tutup lowongan jika diminta
        -- atau kapasitas pekerja sudah terpenuhi

        IF COALESCE(p_close_job, true)
           OR v_accepted_count >=
              GREATEST(1, v_job.workers_needed)
        THEN

            IF v_job.status <> 'closed' THEN

                UPDATE public.job_listings
                SET status = 'closed'
                WHERE id = v_job.id;

                v_job.status := 'closed';

            END IF;

        END IF;

    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'applicationStatus', v_application.status,
        'jobStatus', v_job.status,
        'acceptedAt', v_accepted_at,
        'attemptCount', v_application.attempt_count
    );

END;

$function$;


-- Batasi akses RPC

REVOKE ALL
ON FUNCTION public.decide_job_application(
    UUID, UUID, INTEGER, TEXT, BOOLEAN
)
FROM PUBLIC, anon, authenticated;

GRANT EXECUTE
ON FUNCTION public.decide_job_application(
    UUID, UUID, INTEGER, TEXT, BOOLEAN
)
TO authenticated;

-- =====================================================
-- 15. Pengamanan hak akses langsung
-- =====================================================

-- Keputusan lamaran hanya melalui RPC

REVOKE UPDATE
ON TABLE public.applications
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE (status, accepted_at)
ON TABLE public.applications
FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS applications_update
ON public.applications;


-- Pencatatan pekerja hanya melalui RPC

ALTER TABLE public.job_hires
ENABLE ROW LEVEL SECURITY;

REVOKE INSERT, UPDATE, DELETE
ON TABLE public.job_hires
FROM PUBLIC, anon, authenticated;

REVOKE INSERT (
    id,
    job_id,
    application_id,
    employer_id,
    worker_id,
    hired_at
)
ON TABLE public.job_hires
FROM PUBLIC, anon, authenticated;

REVOKE UPDATE (
    id,
    job_id,
    application_id,
    employer_id,
    worker_id,
    hired_at
)
ON TABLE public.job_hires
FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS
"Employers can record hires for own jobs"
ON public.job_hires;


-- Cabut privilege yang tidak diperlukan

REVOKE TRUNCATE, TRIGGER, REFERENCES
ON TABLE public.applications, public.job_hires
FROM PUBLIC, anon, authenticated;

-- =====================================================
-- 16. Pembatasan pembacaan CV pelamar
-- =====================================================

ALTER POLICY
"Employers can read applicant CVs for own jobs"
ON storage.objects
USING (
    bucket_id = 'cv-uploads'

    AND auth.uid() IS NOT NULL

    AND NOT public.is_current_user_banned()

    AND (
        (storage.foldername(name))[1] = auth.uid()::text

        OR EXISTS (
            SELECT 1
            FROM public.applications a
            JOIN public.job_listings j
                ON j.id = a.job_id
            WHERE a.cv_url = storage.objects.name
              AND a.status <> 'withdrawn'
              AND j.employer_id = auth.uid()
        )
    )
);

-- =====================================================
-- 17. Pengamanan pengiriman lamaran pertama
-- =====================================================

CREATE OR REPLACE FUNCTION
public.guard_application_insert_job()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = ''
AS $function$

BEGIN

    -- Operasi maintenance tanpa sesi pengguna
    -- tetap mengikuti privilege database.

    IF auth.uid() IS NULL THEN
        RETURN NEW;
    END IF;

    IF NEW.applicant_id IS DISTINCT FROM auth.uid() THEN
        RAISE EXCEPTION 'APPLICATION_INSERT_FORBIDDEN';
    END IF;

    PERFORM 1
    FROM public.job_listings j
    WHERE j.id = NEW.job_id
      AND j.status = 'open'
      AND j.moderation_status = 'active'
      AND j.employer_id <> auth.uid()
      AND (
          j.expires_at IS NULL
          OR j.expires_at > now()
      )
    FOR SHARE;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'JOB_NOT_AVAILABLE';
    END IF;

    RETURN NEW;

END;

$function$;

REVOKE ALL
ON FUNCTION public.guard_application_insert_job()
FROM PUBLIC, anon, authenticated;

CREATE TRIGGER applications_guard_insert_job
BEFORE INSERT ON public.applications
FOR EACH ROW
EXECUTE FUNCTION public.guard_application_insert_job();

COMMIT;