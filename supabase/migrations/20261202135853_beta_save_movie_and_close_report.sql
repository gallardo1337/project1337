-- Only the beta film editor calls this function. Thumbnail and metadata jobs
-- may also update movies and must leave the report open.
create function public.beta_save_movie_and_close_report(
  p_movie_id uuid, p_movie jsonb, p_reported_at timestamptz
) returns jsonb language plpgsql security invoker set search_path = '' as $$
declare
  edited public.movies;
  saved public.movies;
  closed_at timestamptz;
begin
  if not (p_movie ?& array['title','year','studio_id','file_url','resolution_id',
      'thumbnail_url','main_actor_ids','supporting_actor_ids','tag_ids']) then
    raise exception 'Incomplete movie edit' using errcode = '22023';
  end if;
  edited := jsonb_populate_record(null::public.movies, p_movie);
  if nullif(trim(edited.title), '') is null or nullif(trim(edited.file_url), '') is null
      or edited.resolution_id is null or edited.year not between 1900 and 2100 then
    raise exception 'Invalid movie edit' using errcode = '22023';
  end if;

  update public.movies set
    title = edited.title, year = edited.year, studio_id = edited.studio_id,
    file_url = edited.file_url, resolution_id = edited.resolution_id,
    thumbnail_url = edited.thumbnail_url, main_actor_ids = edited.main_actor_ids,
    supporting_actor_ids = edited.supporting_actor_ids, tag_ids = edited.tag_ids
  where id = p_movie_id returning * into strict saved;

  delete from public.beta_movie_reports
  where movie_id = p_movie_id and (p_reported_at is null or reported_at = p_reported_at)
  returning reported_at into closed_at;
  return jsonb_build_object('movie', to_jsonb(saved), 'closed_reported_at', closed_at);
end;
$$;

grant delete on public.beta_movie_reports to service_role;
revoke all on function public.beta_save_movie_and_close_report(uuid, jsonb, timestamptz)
  from public, anon, authenticated;
grant execute on function public.beta_save_movie_and_close_report(uuid, jsonb, timestamptz)
  to service_role;
