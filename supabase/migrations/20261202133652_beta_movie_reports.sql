create table public.beta_movie_reports (
  movie_id uuid primary key references public.movies(id) on delete cascade,
  reported_at timestamptz not null default now()
);

alter table public.beta_movie_reports enable row level security;
revoke all on public.beta_movie_reports from public, anon, authenticated;
grant select, insert on public.beta_movie_reports to service_role;
