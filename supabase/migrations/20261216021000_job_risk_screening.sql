
-- ============================================================
-- CAREERPLACE - DATABASE JOB RISK SCREENING
-- Migration: 20261216021000_job_risk_screening
--
-- Port existing TypeScript risk screening to PostgreSQL.
-- This migration only creates the internal screening function.
-- It does not change existing job listings or attach triggers.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE OR REPLACE FUNCTION public.job_listing_risk_reasons(
    p_title text,
    p_description text,
    p_salary_min bigint,
    p_salary_max bigint,
    p_salary_period text
)

RETURNS text[]

LANGUAGE plpgsql
IMMUTABLE
SECURITY INVOKER
SET search_path = ''

AS $function$

DECLARE

    v_text text;
    v_reasons text[] := ARRAY[]::text[];

    v_mentions_identity boolean;
    v_mentions_external_chat boolean;
    v_mentions_send_or_hold boolean;

    v_max_pay bigint;
    v_period text;
    v_threshold bigint;

    v_unicode_whitespace text :=
        U&'\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF';

BEGIN

    v_text :=
        COALESCE(p_title, '') ||
        chr(10) ||
        COALESCE(p_description, '');

    -- Normalize Unicode whitespace used by JavaScript regex.

    v_text := translate(
        v_text,
        v_unicode_whitespace,
        repeat(' ', char_length(v_unicode_whitespace))
    );

    -- ========================================================
    -- 1. UPFRONT FEE DETECTION
    -- ========================================================

    IF
        v_text COLLATE pg_catalog."C" ~*
        $rx$\mbiaya\s*(admin|administrasi|pendaftaran|registrasi|pelatihan|training|seragam|masuk)\M$rx$

        OR v_text COLLATE pg_catalog."C" ~*
        $rx$\muang\s*(jaminan|pendaftaran|muka|deposit|admin|pangkal)\M$rx$

        OR v_text COLLATE pg_catalog."C" ~*
        $rx$\mtransfer\s*(dulu|terlebih\s*dahulu|awal|biaya|dp)\M$rx$

        OR v_text COLLATE pg_catalog."C" ~*
        $rx$\mbayar\s*(di\s*awal|dulu|sebelum\s*(kerja|interview|wawancara))\M$rx$

        OR v_text COLLATE pg_catalog."C" ~*
        $rx$\m(upfront\s*fee|registration\s*fee|deposit\s*required|pay\s*before\s*starting)\M$rx$

    THEN

        v_reasons := array_append(
            v_reasons,
            'Terdeteksi indikasi permintaan biaya pendaftaran / transfer di muka.'
        );

    END IF;


    -- ========================================================
    -- 2. IDENTITY DOCUMENT DETECTION
    -- ========================================================

    v_mentions_identity :=
        v_text COLLATE pg_catalog."C" ~*
        $rx$\m(ktp|e-ktp|nik|paspor|passport|kk|kartu\s*keluarga|sim)\M$rx$;

    v_mentions_external_chat :=
        v_text COLLATE pg_catalog."C" ~*
        $rx$\m(wa|whatsapp|whats\s*app|telegram|tele|dm|japri|chat\s*pribadi|inbox)\M$rx$

        OR v_text COLLATE pg_catalog."C" ~
        $rx$\m(62|0)8[0-9]{7,12}\M$rx$;

    v_mentions_send_or_hold :=
        v_text COLLATE pg_catalog."C" ~*
        $rx$\m(kirim|foto|fotokan|lampirkan|send|upload|serahkan|tahan|titip)\M$rx$;

    IF v_mentions_identity
       AND (
           v_mentions_external_chat
           OR v_mentions_send_or_hold
       )

    THEN

        v_reasons := array_append(
            v_reasons,
            'Terdeteksi permintaan pengiriman atau penahanan KTP/paspor/dokumen identitas.'
        );

    END IF;


    -- ========================================================
    -- 3. SALARY ANOMALY DETECTION
    -- ========================================================

    v_max_pay := GREATEST(
        COALESCE(p_salary_min, 0),
        COALESCE(p_salary_max, 0)
    );

    v_period := COALESCE(
        NULLIF(p_salary_period, ''),
        'month'
    );

    v_threshold := CASE v_period

        WHEN 'hour' THEN 500000
        WHEN 'day' THEN 5000000
        WHEN 'week' THEN 25000000
        WHEN 'month' THEN 50000000
        WHEN 'project' THEN 100000000

        ELSE 50000000

    END;

    IF v_max_pay > 0
       AND v_max_pay > v_threshold

    THEN

        v_reasons := array_append(
            v_reasons,
            format(
                'Nominal gaji sangat tidak wajar (%s / %s).',
                v_max_pay,
                v_period
            )
        );

    END IF;


    -- Empty array means no risk detected.

    RETURN v_reasons;

END;

$function$;


-- ============================================================
-- 4. RESTRICT DIRECT FUNCTION ACCESS
-- ============================================================

REVOKE ALL ON FUNCTION
    public.job_listing_risk_reasons(
        text,
        text,
        bigint,
        bigint,
        text
    )
FROM PUBLIC, anon, authenticated, service_role;


COMMENT ON FUNCTION
    public.job_listing_risk_reasons(
        text,
        text,
        bigint,
        bigint,
        text
    )
IS
    'Internal job listing risk screening. Returns an array of detected risk reasons.';


-- ============================================================
-- 5. VERIFY SECURITY
-- ============================================================

DO $checks$

BEGIN

    IF has_function_privilege(
        'anon',
        'public.job_listing_risk_reasons(text,text,bigint,bigint,text)',
        'EXECUTE'
    )

    THEN

        RAISE EXCEPTION
            'Anonymous execution must be blocked';

    END IF;


    IF has_function_privilege(
        'authenticated',
        'public.job_listing_risk_reasons(text,text,bigint,bigint,text)',
        'EXECUTE'
    )

    THEN

        RAISE EXCEPTION
            'Direct authenticated execution must be blocked';

    END IF;


    IF has_function_privilege(
        'service_role',
        'public.job_listing_risk_reasons(text,text,bigint,bigint,text)',
        'EXECUTE'
    )

    THEN

        RAISE EXCEPTION
            'Direct service role execution must be blocked';

    END IF;


    RAISE NOTICE
        'Database risk screening security checks passed';

END;

$checks$;

COMMIT;
