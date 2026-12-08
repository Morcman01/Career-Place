create table if not exists public.chat_conversations (
    id uuid primary key default gen_random_uuid(),
    job_id uuid not null references public.job_listings (id) on delete cascade,
    employer_id uuid not null references public.profiles (id) on delete cascade,
    applicant_id uuid not null references public.profiles (id) on delete cascade,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    constraint chat_conversations_unique_job_applicant unique (job_id, applicant_id),
    constraint chat_conversations_distinct_users check (employer_id <> applicant_id)
);

create index if not exists idx_chat_conversations_employer_updated
    on public.chat_conversations (employer_id, updated_at desc);

create index if not exists idx_chat_conversations_applicant_updated
    on public.chat_conversations (applicant_id, updated_at desc);

create table if not exists public.chat_messages (
    id uuid primary key default gen_random_uuid(),
    conversation_id uuid not null references public.chat_conversations (id) on delete cascade,
    sender_id uuid not null references public.profiles (id) on delete cascade,
    content text not null check (char_length(trim(content)) between 1 and 1000),
    is_read boolean not null default false,
    created_at timestamptz not null default now()
);

create index if not exists idx_chat_messages_conversation_created
    on public.chat_messages (conversation_id, created_at asc);

create index if not exists idx_chat_messages_unread
    on public.chat_messages (conversation_id, is_read)
    where is_read = false;

create or replace function public.touch_chat_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
    update public.chat_conversations
    set updated_at = new.created_at
    where id = new.conversation_id;
    return new;
end;
$$;

drop trigger if exists trg_touch_chat_conversation on public.chat_messages;
create trigger trg_touch_chat_conversation
    after insert on public.chat_messages
    for each row
    execute function public.touch_chat_conversation();

alter table public.chat_conversations enable row level security;
alter table public.chat_messages enable row level security;

grant select, insert, update on public.chat_conversations to authenticated;
grant select, insert, update on public.chat_messages to authenticated;

drop policy if exists "chat_conversations_select_participant" on public.chat_conversations;
create policy "chat_conversations_select_participant"
    on public.chat_conversations
    for select
    to authenticated
    using (auth.uid() = employer_id or auth.uid() = applicant_id);

drop policy if exists "chat_conversations_insert_applicant" on public.chat_conversations;
create policy "chat_conversations_insert_applicant"
    on public.chat_conversations
    for insert
    to authenticated
    with check (
        auth.uid() = applicant_id
        and employer_id <> applicant_id
        and exists (
            select 1
            from public.job_listings j
            where j.id = job_id
              and j.employer_id = chat_conversations.employer_id
        )
    );

drop policy if exists "chat_conversations_update_participant" on public.chat_conversations;
create policy "chat_conversations_update_participant"
    on public.chat_conversations
    for update
    to authenticated
    using (auth.uid() = employer_id or auth.uid() = applicant_id)
    with check (auth.uid() = employer_id or auth.uid() = applicant_id);

drop policy if exists "chat_messages_select_participant" on public.chat_messages;
create policy "chat_messages_select_participant"
    on public.chat_messages
    for select
    to authenticated
    using (
        exists (
            select 1
            from public.chat_conversations c
            where c.id = conversation_id
              and (c.employer_id = auth.uid() or c.applicant_id = auth.uid())
        )
    );

drop policy if exists "chat_messages_insert_participant" on public.chat_messages;
create policy "chat_messages_insert_participant"
    on public.chat_messages
    for insert
    to authenticated
    with check (
        sender_id = auth.uid()
        and exists (
            select 1
            from public.chat_conversations c
            where c.id = conversation_id
              and (c.employer_id = auth.uid() or c.applicant_id = auth.uid())
        )
    );

drop policy if exists "chat_messages_update_read_participant" on public.chat_messages;
create policy "chat_messages_update_read_participant"
    on public.chat_messages
    for update
    to authenticated
    using (
        sender_id <> auth.uid()
        and exists (
            select 1
            from public.chat_conversations c
            where c.id = conversation_id
              and (c.employer_id = auth.uid() or c.applicant_id = auth.uid())
        )
    )
    with check (
        sender_id <> auth.uid()
        and exists (
            select 1
            from public.chat_conversations c
            where c.id = conversation_id
              and (c.employer_id = auth.uid() or c.applicant_id = auth.uid())
        )
    );
