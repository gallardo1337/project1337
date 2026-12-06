export const castStatisticRoles = {
  main_actor_ids: "Hauptdarsteller",
  supporting_actor_ids: "Nebendarsteller",
};

export const emptyCastFilters = {
  tag_ids: [],
  main_actor_ids: [],
  supporting_actor_ids: [],
  studio_id: "",
  resolution_id: "",
  year: "",
};

export function rankCast(movies, actors, role, filters) {
  const counts = new Map();
  let matchingMovies = 0;
  const criteria = Object.entries(filters).filter(([, value]) =>
    Array.isArray(value) ? value.length > 0 : value !== ""
  );

  for (const movie of movies) {
    const matches = criteria.every(([field, value]) => {
      if (!Array.isArray(value)) return String(movie[field] ?? "") === String(value);
      if (!Array.isArray(movie[field])) return false;
      const ids = movie[field].map(String);
      return value.every((id) => ids.includes(String(id)));
    });
    if (!matches) continue;
    matchingMovies++;
    if (!Array.isArray(movie[role])) continue;
    for (const id of new Set(movie[role].map(String))) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }

  const rows = actors
    .filter((actor) => counts.has(String(actor.id)))
    .map(({ id, name }) => ({ id, name, count: counts.get(String(id)) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "de"));
  return { matchingMovies, rows };
}
