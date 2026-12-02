-- Exercise the film editor transaction with a disposable film.
begin;
set local role service_role;
do $$
declare
  film public.movies;
  payload jsonb;
  result jsonb;
  first_report timestamptz := clock_timestamp();
  second_report timestamptz := first_report + interval '1 second';
begin
  insert into public.movies (title, year, file_url, resolution_id)
    values ('Report test', 2026, 'https://example.invalid/report.mp4',
      (select id from public.resolutions limit 1))
    returning * into film;
  payload := to_jsonb(film) || '{"title":"Edited report test"}';
  insert into public.beta_movie_reports values (film.id, first_report);

  begin
    perform public.beta_save_movie_and_close_report(film.id, payload || '{"year":0}', first_report);
    raise exception 'Invalid save succeeded';
  exception when invalid_parameter_value then null;
  end;
  if not exists (select from public.beta_movie_reports where movie_id = film.id)
      or (select title from public.movies where id = film.id) <> film.title then
    raise exception 'Failed save changed the film or report';
  end if;

  result := public.beta_save_movie_and_close_report(film.id, payload, first_report);
  if (result->>'closed_reported_at')::timestamptz is distinct from first_report
      or (result#>>'{movie,title}') is distinct from 'Edited report test'
      or exists (select from public.beta_movie_reports where movie_id = film.id) then
    raise exception 'Successful save did not update the film and close its report';
  end if;

  insert into public.beta_movie_reports values (film.id, second_report);
  perform public.beta_save_movie_and_close_report(film.id, payload, first_report);
  if not exists (select from public.beta_movie_reports where movie_id = film.id and reported_at = second_report) then
    raise exception 'Retry of an earlier save closed a later report';
  end if;
  perform public.beta_save_movie_and_close_report(film.id, payload, second_report);
  if exists (select from public.beta_movie_reports where movie_id = film.id) then
    raise exception 'Reopened report could not be closed';
  end if;
end;
$$;
rollback;
