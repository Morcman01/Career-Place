-- ============================================================
-- CAREERPLACE - USER SKILLS CATALOG & PROFILE LINKING
-- Migration: 20261217000000_user_skills
--
-- Objectives:
-- 1. Create normalized public.skills catalog seeded with 50 skills.
-- 2. Create public.user_skills join table linked to public.profiles(id).
-- 3. Enforce optional 0-5 skills per user at the database level.
-- 4. Provide atomic replace_my_skills(smallint[]) RPC for onboarding & profile edits.
-- 5. Apply least-privilege grants and RLS consistent with privacy hardening.
-- ============================================================

BEGIN;

SET LOCAL lock_timeout = '5s';

-- ============================================================
-- 1. Skills catalog table
-- ============================================================

CREATE TABLE IF NOT EXISTS public.skills (
    id smallint PRIMARY KEY,
    slug text NOT NULL UNIQUE,
    name text NOT NULL UNIQUE,
    category text NOT NULL,
    sort_order smallint NOT NULL,
    created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.skills (id, slug, name, category, sort_order) VALUES
    -- 1. Kuliner, Kafe & F&B
    (1,  'memasak',                         'Memasak',                                  'Kuliner, Kafe & F&B',               1),
    (2,  'barista-racik-minuman',           'Barista & Racik Minuman',                  'Kuliner, Kafe & F&B',               2),
    (3,  'baking-pastry',                   'Baking & Pastry',                          'Kuliner, Kafe & F&B',               3),
    (4,  'persiapan-bahan-dapur',           'Persiapan Bahan Dapur (Kitchen Prep)',     'Kuliner, Kafe & F&B',               4),
    (5,  'pramusaji',                       'Pramusaji (Waiter/Waitress)',              'Kuliner, Kafe & F&B',               5),
    (6,  'cuci-piring-kebersihan-dapur',    'Cuci Piring & Kebersihan Dapur',           'Kuliner, Kafe & F&B',               6),
    (7,  'pengemasan-makanan-minuman',      'Pengemasan Makanan & Minuman',             'Kuliner, Kafe & F&B',               7),
    (8,  'keamanan-higiene-pangan',         'Keamanan & Higiene Pangan',                'Kuliner, Kafe & F&B',               8),
    (9,  'manajemen-bahan-stok-dapur',      'Manajemen Bahan & Stok Dapur',             'Kuliner, Kafe & F&B',               9),

    -- 2. Ritel, Penjualan & Pelayanan
    (10, 'pelayanan-pelanggan',             'Pelayanan Pelanggan (Customer Service)',   'Ritel, Penjualan & Pelayanan',     10),
    (11, 'kasir-mesin-pos',                 'Kasir & Mesin POS',                        'Ritel, Penjualan & Pelayanan',     11),
    (12, 'penjualan-promosi-spg-spb',       'Penjualan & Promosi (SPG/SPB)',            'Ritel, Penjualan & Pelayanan',     12),
    (13, 'jaga-toko-display',               'Jaga Toko & Penataan Barang (Display)',    'Ritel, Penjualan & Pelayanan',     13),
    (14, 'live-streaming-jualan',           'Live Streaming Jualan',                    'Ritel, Penjualan & Pelayanan',     14),
    (15, 'penanganan-komplain-pelanggan',   'Penanganan Komplain Pelanggan',            'Ritel, Penjualan & Pelayanan',     15),
    (16, 'packing-pengiriman-online',       'Packing & Pengiriman Pesanan Online',      'Ritel, Penjualan & Pelayanan',     16),
    (17, 'negosiasi-komunikasi-persuasif',  'Negosiasi & Komunikasi Persuasif',         'Ritel, Penjualan & Pelayanan',     17),

    -- 3. Administrasi, Keuangan & Operasional UMKM
    (18, 'pembukuan-bookkeeping',           'Pembukuan (Bookkeeping)',                  'Administrasi & Operasional UMKM',  18),
    (19, 'microsoft-excel-spreadsheet',     'Microsoft Excel / Spreadsheet',            'Administrasi & Operasional UMKM',  19),
    (20, 'input-olah-data',                 'Input & Olah Data (Data Entry)',           'Administrasi & Operasional UMKM',  20),
    (21, 'administrasi-umum-pengarsipan',   'Administrasi Umum & Pengarsipan',          'Administrasi & Operasional UMKM',  21),
    (22, 'admin-marketplace',               'Admin Marketplace (Shopee/Tokopedia)',     'Administrasi & Operasional UMKM',  22),
    (23, 'admin-chat-whatsapp',             'Admin Chat & Pemesanan WhatsApp',          'Administrasi & Operasional UMKM',  23),
    (24, 'manajemen-kas-laporan-harian',    'Manajemen Kas & Laporan Harian',           'Administrasi & Operasional UMKM',  24),

    -- 4. Event, Kreatif & Digital/Freelance
    (25, 'kru-event-logistik-acara',        'Kru Event & Logistik Acara',               'Event, Kreatif & Digital',         25),
    (26, 'usher-registrasi-tamu',           'Usher & Registrasi Tamu',                  'Event, Kreatif & Digital',         26),
    (27, 'fotografi',                       'Fotografi',                                'Event, Kreatif & Digital',         27),
    (28, 'videografi',                      'Videografi',                               'Event, Kreatif & Digital',         28),
    (29, 'editing-video',                   'Editing Video (CapCut/Premiere)',          'Event, Kreatif & Digital',         29),
    (30, 'desain-grafis',                   'Desain Grafis (Canva/Photoshop)',          'Event, Kreatif & Digital',         30),
    (31, 'admin-media-sosial',              'Admin Media Sosial',                       'Event, Kreatif & Digital',         31),
    (32, 'penulisan-konten-copywriting',    'Penulisan Konten & Copywriting',           'Event, Kreatif & Digital',         32),
    (33, 'operator-sound-pencahayaan',      'Operator Sound & Pencahayaan',             'Event, Kreatif & Digital',         33),

    -- 5. Logistik, Gudang & Pengantaran
    (34, 'kurir-pengantaran-barang',        'Kurir & Pengantaran Barang',               'Logistik, Gudang & Pengantaran',   34),
    (35, 'mengemudi-motor-sim-c',           'Mengemudi Motor (SIM C)',                  'Logistik, Gudang & Pengantaran',   35),
    (36, 'mengemudi-mobil-sim-a',           'Mengemudi Mobil (SIM A)',                  'Logistik, Gudang & Pengantaran',   36),
    (37, 'bongkar-muat-angkut-barang',      'Bongkar Muat & Angkut Barang',             'Logistik, Gudang & Pengantaran',   37),
    (38, 'manajemen-gudang-stock-opname',   'Manajemen Gudang & Stock Opname',          'Logistik, Gudang & Pengantaran',   38),
    (39, 'sortir-cek-kualitas-qc',          'Sortir & Cek Kualitas Barang (QC)',        'Logistik, Gudang & Pengantaran',   39),

    -- 6. Teknis, Kebersihan, Jasa & Lapangan
    (40, 'kebersihan-housekeeping',         'Kebersihan & Housekeeping',                'Teknis, Kebersihan & Lapangan',    40),
    (41, 'laundry-setrika',                 'Laundry & Setrika',                        'Teknis, Kebersihan & Lapangan',    41),
    (42, 'perbaikan-listrik-dasar',         'Perbaikan Listrik Dasar',                  'Teknis, Kebersihan & Lapangan',    42),
    (43, 'perbaikan-ac-elektronik-ringan',  'Perbaikan AC & Elektronik Ringan',         'Teknis, Kebersihan & Lapangan',    43),
    (44, 'tukang-bangunan-pertukangan',     'Tukang Bangunan & Pertukangan',            'Teknis, Kebersihan & Lapangan',    44),
    (45, 'mekanik-motor-bengkel',           'Mekanik Motor / Bengkel',                  'Teknis, Kebersihan & Lapangan',    45),
    (46, 'penjagaan-keamanan',              'Penjagaan & Keamanan (Satpam/Parkir)',     'Teknis, Kebersihan & Lapangan',    46),
    (47, 'perawatan-taman-kebun',           'Perawatan Taman & Kebun',                  'Teknis, Kebersihan & Lapangan',    47),

    -- 7. Pendidikan, Perawatan & Jasa Personal
    (48, 'mengajar-les-privat',             'Mengajar & Les Privat',                    'Pendidikan & Jasa Personal',       48),
    (49, 'pengasuhan-anak-babysitting',     'Pengasuhan Anak (Babysitting)',            'Pendidikan & Jasa Personal',       49),
    (50, 'perawatan-lansia-caregiver',      'Perawatan Lansia (Caregiver)',             'Pendidikan & Jasa Personal',       50)
ON CONFLICT (id) DO UPDATE
SET
    slug = EXCLUDED.slug,
    name = EXCLUDED.name,
    category = EXCLUDED.category,
    sort_order = EXCLUDED.sort_order;

-- ============================================================
-- 2. User skills join table linked to public.profiles(id)
-- ============================================================

CREATE TABLE IF NOT EXISTS public.user_skills (
    user_id uuid NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    skill_id smallint NOT NULL REFERENCES public.skills(id) ON DELETE CASCADE,
    created_at timestamptz NOT NULL DEFAULT now(),
    PRIMARY KEY (user_id, skill_id)
);

CREATE INDEX IF NOT EXISTS idx_user_skills_skill_id
    ON public.user_skills (skill_id);

-- ============================================================
-- 3. Trigger enforcing maximum 5 skills per user
-- ============================================================

CREATE OR REPLACE FUNCTION public.enforce_user_skills_limit()
RETURNS trigger
LANGUAGE plpgsql
SET search_path = ''
AS $function$
DECLARE
    v_count integer;
BEGIN
    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext('user_skills:' || NEW.user_id::text)
    );

    IF EXISTS (
        SELECT 1
        FROM public.user_skills
        WHERE user_id = NEW.user_id
          AND skill_id = NEW.skill_id
    ) THEN
        RETURN NEW;
    END IF;

    SELECT count(*)
    INTO v_count
    FROM public.user_skills
    WHERE user_id = NEW.user_id;

    IF v_count >= 5 THEN
        RAISE EXCEPTION 'Maksimal 5 keahlian per pengguna.'
            USING ERRCODE = '23514',
                  DETAIL = 'USER_SKILLS_LIMIT_EXCEEDED';
    END IF;

    RETURN NEW;
END;
$function$;

DROP TRIGGER IF EXISTS trg_enforce_user_skills_limit ON public.user_skills;
CREATE TRIGGER trg_enforce_user_skills_limit
    BEFORE INSERT ON public.user_skills
    FOR EACH ROW
    EXECUTE FUNCTION public.enforce_user_skills_limit();

REVOKE EXECUTE
ON FUNCTION public.enforce_user_skills_limit()
FROM PUBLIC, anon, authenticated, service_role;

-- ============================================================
-- 4. Atomic RPC for replacing the current user's 0-5 skills
-- ============================================================

CREATE OR REPLACE FUNCTION public.replace_my_skills(p_skill_ids smallint[])
RETURNS TABLE (
    id smallint,
    slug text,
    name text,
    category text,
    sort_order smallint
)
LANGUAGE plpgsql
SECURITY INVOKER
SET search_path = ''
AS $function$
DECLARE
    v_user_id uuid;
    v_unique_ids smallint[];
    v_requested_count integer;
    v_valid_count integer;
BEGIN
    v_user_id := auth.uid();
    IF v_user_id IS NULL THEN
        RAISE EXCEPTION 'Silakan login terlebih dahulu.'
            USING ERRCODE = '42501',
                  DETAIL = 'UNAUTHENTICATED';
    END IF;

    IF public.is_current_user_banned() THEN
        RAISE EXCEPTION 'Akun dibatasi oleh moderasi.'
            USING ERRCODE = '42501',
                  DETAIL = 'ACCOUNT_BANNED';
    END IF;

    SELECT COALESCE(array_agg(DISTINCT s ORDER BY s), ARRAY[]::smallint[])
    INTO v_unique_ids
    FROM unnest(COALESCE(p_skill_ids, ARRAY[]::smallint[])) AS s
    WHERE s IS NOT NULL;

    v_requested_count := COALESCE(array_length(v_unique_ids, 1), 0);

    IF v_requested_count > 5 THEN
        RAISE EXCEPTION 'Maksimal pilih 5 keahlian.'
            USING ERRCODE = '23514',
                  DETAIL = 'USER_SKILLS_LIMIT_EXCEEDED';
    END IF;

    IF v_requested_count > 0 THEN
        SELECT count(*)
        INTO v_valid_count
        FROM public.skills sk
        WHERE sk.id = ANY(v_unique_ids);

        IF v_valid_count <> v_requested_count THEN
            RAISE EXCEPTION 'Salah satu keahlian yang dipilih tidak valid.'
                USING ERRCODE = '23503',
                      DETAIL = 'INVALID_SKILL_ID';
        END IF;
    END IF;

    PERFORM pg_catalog.pg_advisory_xact_lock(
        pg_catalog.hashtext('user_skills:' || v_user_id::text)
    );

    IF v_requested_count = 0 THEN
        DELETE FROM public.user_skills
        WHERE user_id = v_user_id;
    ELSE
        DELETE FROM public.user_skills
        WHERE user_id = v_user_id
          AND NOT (skill_id = ANY(v_unique_ids));

        INSERT INTO public.user_skills (user_id, skill_id)
        SELECT v_user_id, s
        FROM unnest(v_unique_ids) AS s
        WHERE NOT EXISTS (
            SELECT 1
            FROM public.user_skills existing
            WHERE existing.user_id = v_user_id
              AND existing.skill_id = s
        )
        ON CONFLICT (user_id, skill_id) DO NOTHING;
    END IF;

    RETURN QUERY
    SELECT sk.id, sk.slug, sk.name, sk.category, sk.sort_order
    FROM public.user_skills us
    JOIN public.skills sk ON sk.id = us.skill_id
    WHERE us.user_id = v_user_id
    ORDER BY sk.sort_order ASC;
END;
$function$;

REVOKE EXECUTE
ON FUNCTION public.replace_my_skills(smallint[])
FROM PUBLIC, anon, service_role;

GRANT EXECUTE
ON FUNCTION public.replace_my_skills(smallint[])
TO authenticated;

-- ============================================================
-- 5. Row-Level Security & least-privilege grants
-- ============================================================

ALTER TABLE public.skills ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_skills ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "skills: baca daftar skill" ON public.skills;
CREATE POLICY "skills: baca daftar skill"
    ON public.skills
    FOR SELECT
    TO authenticated
    USING (true);

DROP POLICY IF EXISTS "user_skills: baca skill profil publik atau sendiri" ON public.user_skills;
CREATE POLICY "user_skills: baca skill profil publik atau sendiri"
    ON public.user_skills
    FOR SELECT
    TO authenticated
    USING (
        user_id = auth.uid()
        OR EXISTS (
            SELECT 1
            FROM public.public_profiles pp
            WHERE pp.id = user_skills.user_id
        )
    );

DROP POLICY IF EXISTS "user_skills: tambah skill sendiri" ON public.user_skills;
CREATE POLICY "user_skills: tambah skill sendiri"
    ON public.user_skills
    FOR INSERT
    TO authenticated
    WITH CHECK (
        user_id = auth.uid()
        AND NOT public.is_current_user_banned()
    );

DROP POLICY IF EXISTS "user_skills: hapus skill sendiri" ON public.user_skills;
CREATE POLICY "user_skills: hapus skill sendiri"
    ON public.user_skills
    FOR DELETE
    TO authenticated
    USING (
        user_id = auth.uid()
        AND NOT public.is_current_user_banned()
    );

REVOKE ALL ON TABLE public.skills FROM PUBLIC, anon, authenticated;
GRANT SELECT ON TABLE public.skills TO authenticated;

REVOKE ALL ON TABLE public.user_skills FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON TABLE public.user_skills TO authenticated;

-- ============================================================
-- 6. Verification checks
-- ============================================================

DO $$
DECLARE
    v_skill_count integer;
BEGIN
    SELECT count(*) INTO v_skill_count FROM public.skills;
    IF v_skill_count <> 50 THEN
        RAISE EXCEPTION 'UNEXPECTED_SKILLS_COUNT: %', v_skill_count;
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid = 'public.skills'::regclass AND relrowsecurity = true
    ) OR NOT EXISTS (
        SELECT 1 FROM pg_class
        WHERE oid = 'public.user_skills'::regclass AND relrowsecurity = true
    ) THEN
        RAISE EXCEPTION 'SKILLS_RLS_DISABLED';
    END IF;

    IF has_table_privilege('anon', 'public.skills', 'SELECT')
       OR has_table_privilege('anon', 'public.user_skills', 'SELECT') THEN
        RAISE EXCEPTION 'ANONYMOUS_SKILLS_ACCESS';
    END IF;

    IF has_table_privilege('authenticated', 'public.skills', 'INSERT')
       OR has_table_privilege('authenticated', 'public.skills', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.skills', 'DELETE')
       OR has_table_privilege('authenticated', 'public.skills', 'TRUNCATE')
       OR has_table_privilege('authenticated', 'public.skills', 'TRIGGER') THEN
        RAISE EXCEPTION 'UNSAFE_SKILLS_CATALOG_PRIVILEGES';
    END IF;

    IF has_table_privilege('authenticated', 'public.user_skills', 'UPDATE')
       OR has_table_privilege('authenticated', 'public.user_skills', 'TRUNCATE')
       OR has_table_privilege('authenticated', 'public.user_skills', 'TRIGGER') THEN
        RAISE EXCEPTION 'UNSAFE_USER_SKILLS_PRIVILEGES';
    END IF;

    RAISE NOTICE 'User skills tables, 50 seeded skills, trigger, RPC, and RLS verified.';
END;
$$;

COMMIT;
