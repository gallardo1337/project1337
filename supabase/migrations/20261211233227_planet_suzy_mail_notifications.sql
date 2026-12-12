create table public.planet_suzy_mail_notifications (
  id bigint generated always as identity primary key,
  message_hash text not null unique check (message_hash ~ '^[0-9a-f]{64}$'),
  thread_id text not null check (thread_id ~ '^[1-9][0-9]{0,19}$'),
  received_at timestamptz not null,
  is_read boolean not null default false
);

alter table public.planet_suzy_mail_notifications enable row level security;
revoke all on public.planet_suzy_mail_notifications from public, anon, authenticated;
grant select, insert, update on public.planet_suzy_mail_notifications to service_role;
grant usage on sequence public.planet_suzy_mail_notifications_id_seq to service_role;
create index planet_suzy_mail_thread_idx on public.planet_suzy_mail_notifications (thread_id, id);

create view public.planet_suzy_mail_threads with (security_invoker = true) as
select thread_id, max(received_at) as latest_received_at,
       (max(id) filter (where not is_read))::text as unread_through
from public.planet_suzy_mail_notifications
group by thread_id;
revoke all on public.planet_suzy_mail_threads from public, anon, authenticated;
grant select on public.planet_suzy_mail_threads to service_role;
