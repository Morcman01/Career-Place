BEGIN;

SET LOCAL lock_timeout = '5s';

CREATE TABLE IF NOT EXISTS public.job_payments (
    id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
    application_id uuid NOT NULL REFERENCES public.applications(id) ON DELETE CASCADE,
    job_id uuid NOT NULL REFERENCES public.job_listings(id) ON DELETE CASCADE,
    employer_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    worker_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    order_id text NOT NULL UNIQUE,
    amount integer NOT NULL CHECK (amount >= 10000 AND amount <= 100000000),
    note text CHECK (note IS NULL OR char_length(note) <= 300),
    status text NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending', 'paid', 'failed', 'expired', 'cancelled', 'refunded')),
    snap_token text,
    snap_redirect_url text,
    payment_type text,
    midtrans_transaction_id text,
    midtrans_transaction_status text,
    paid_at timestamptz,
    created_at timestamptz NOT NULL DEFAULT now(),
    updated_at timestamptz NOT NULL DEFAULT now(),
    CHECK (employer_id <> worker_id)
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_job_payments_one_paid_per_application
    ON public.job_payments (application_id)
    WHERE status = 'paid';

CREATE INDEX IF NOT EXISTS idx_job_payments_employer_created
    ON public.job_payments (employer_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_job_payments_worker_created
    ON public.job_payments (worker_id, created_at DESC);

CREATE INDEX IF NOT EXISTS idx_job_payments_application_created
    ON public.job_payments (application_id, created_at DESC);

CREATE OR REPLACE FUNCTION public.touch_job_payments_updated_at()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
BEGIN
    NEW.updated_at := now();
    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_touch_job_payments_updated_at ON public.job_payments;
CREATE TRIGGER trg_touch_job_payments_updated_at
    BEFORE UPDATE ON public.job_payments
    FOR EACH ROW
    EXECUTE FUNCTION public.touch_job_payments_updated_at();

REVOKE EXECUTE
ON FUNCTION public.touch_job_payments_updated_at()
FROM PUBLIC, anon, authenticated, service_role;

-- Hanya employer terkait, worker terkait, atau staff yang boleh membaca transaksi.
-- Insert dan update dilakukan lewat server route menggunakan service_role setelah validasi.

ALTER TABLE public.job_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "job_payments: baca transaksi sendiri" ON public.job_payments;
CREATE POLICY "job_payments: baca transaksi sendiri"
    ON public.job_payments
    FOR SELECT
    TO authenticated
    USING (
        auth.uid() = employer_id
        OR auth.uid() = worker_id
        OR public.is_staff()
    );

REVOKE ALL ON TABLE public.job_payments FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.job_payments TO authenticated;
GRANT ALL ON TABLE public.job_payments TO service_role;

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1
        FROM pg_class
        WHERE oid = 'public.job_payments'::regclass
          AND relrowsecurity = true
    ) THEN
        RAISE EXCEPTION 'JOB_PAYMENTS_RLS_DISABLED';
    END IF;

    IF has_table_privilege('anon', 'public.job_payments', 'SELECT')
       OR has_table_privilege('anon', 'public.job_payments', 'INSERT')
       OR has_table_privilege('anon', 'public.job_payments', 'UPDATE')
       OR has_table_privilege('anon', 'public.job_payments', 'DELETE') THEN
        RAISE EXCEPTION 'ANONYMOUS_JOB_PAYMENTS_ACCESS';
    END IF;

    IF has_table_privilege('authenticated', 'public.job_payments', 'INSERT')
       OR has_table_privilege('authenticated', 'public.job_payments', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.job_payments', 'DELETE')
       OR has_table_privilege('authenticated', 'public.job_payments', 'TRUNCATE')
       OR has_table_privilege('authenticated', 'public.job_payments', 'TRIGGER') THEN
        RAISE EXCEPTION 'UNSAFE_JOB_PAYMENTS_PRIVILEGES';
    END IF;

    RAISE NOTICE 'Job payments table, indexes, trigger, and RLS verified.';
END;
$$;

COMMIT;
