export const statisticGroups = {
  main_actor_ids: "Hauptdarsteller",
  supporting_actor_ids: "Nebendarsteller",
  studio_id: "Studios",
  year: "Erscheinungsjahre",
};

export const emptyCastFilters = {
  tag_ids: [],
  main_actor_ids: [],
  supporting_actor_ids: [],
  studio_id: "",
  resolution_id: "",
  year: "",
};

// Older records may store a studio name directly on the movie.
export function statisticsCatalog(movies, studios) {
  const studioOptions = new Map();
  const studioByName = new Map();
  for (const studio of studios) {
    const name = studio.name?.trim();
    if (!name) continue;
    const id = String(studio.id);
    studioOptions.set(id, { id, name });
    studioByName.set(name.toLowerCase(), id);
  }
  const years = new Set();

  const records = movies.map((movie) => {
    const rawYear = String(movie.year ?? "").trim();
    const year = /^[1-9]\d{3}$/.test(rawYear) ? rawYear : "";
    if (year) years.add(year);
    let studioId = String(movie.studio_id ?? "");
    if (!studioOptions.has(studioId)) {
      const name = String(movie.studio || movie.studio_name || "").trim();
      studioId = "";
      if (name) {
        const key = name.toLowerCase();
        studioId = studioByName.get(key) ?? `name:${key}`;
        if (!studioOptions.has(studioId)) studioOptions.set(studioId, { id: studioId, name });
      }
    }
    return { ...movie, studio_id: studioId, year };
  });

  return {
    movies: records,
    studios: [...studioOptions.values()].sort((a, b) => a.name.localeCompare(b.name, "de")),
    years: [...years].sort((a, b) => b.localeCompare(a, "de", { numeric: true }))
      .map((year) => ({ id: year, name: year })),
  };
}

export function rankMovies(movies, options, group, filters) {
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
    const value = movie[group];
    if (value == null || value === "") continue;
    const ids = Array.isArray(value) ? new Set(value.map(String)) : [String(value)];
    for (const id of ids) {
      counts.set(id, (counts.get(id) || 0) + 1);
    }
  }

  if (group === "year" && counts.size > 0) {
    const years = [...counts.keys()].map(Number).sort((a, b) => a - b);
    const rows = [];
    for (let year = years[0]; year <= years[years.length - 1]; year++) {
      const name = String(year);
      rows.push({ id: name, name, count: counts.get(name) || 0 });
    }
    return { matchingMovies, rows };
  }

  const rows = options
    .filter(({ id }) => counts.has(String(id)))
    .map(({ id, name }) => ({ id, name, count: counts.get(String(id)) }))
    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name, "de"));
  return { matchingMovies, rows };
}
