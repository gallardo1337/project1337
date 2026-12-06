"use client";

import { useMemo, useState } from "react";
import AdminMovieMetadataPicker from "../AdminMovieMetadataPicker";
import { statisticGroups, emptyCastFilters, rankMovies, statisticsCatalog } from "../../../lib/castStatistics.mjs";

export default function AdminCastStatistics({ movies, mainActors, supportActors, tags, studios, resolutions }) {
  const [group, setGroup] = useState("main_actor_ids");
  const [filters, setFilters] = useState(emptyCastFilters);
  const [openFilter, setOpenFilter] = useState(null);
  const catalog = useMemo(() => statisticsCatalog(movies, studios), [movies, studios]);
  const options = {
    main_actor_ids: mainActors,
    supporting_actor_ids: supportActors,
    studio_id: catalog.studios,
    year: catalog.years,
  }[group];
  const { rows, matchingMovies } = useMemo(
    () => rankMovies(catalog.movies, options, group, filters),
    [catalog, options, group, filters]
  );
  const showYearChart = group === "year";
  const missingCount = group === "studio_id" || group === "year"
    ? matchingMovies - rows.reduce((total, row) => total + row.count, 0)
    : 0;

  const fields = [
    ["tag_ids", "Tags", tags],
    ["main_actor_ids", "Hauptdarsteller", mainActors],
    ["supporting_actor_ids", "Nebendarsteller", supportActors],
  ];

  function toggle(field, id) {
    setFilters((current) => {
      const ids = current[field];
      return { ...current, [field]: ids.includes(id) ? ids.filter((item) => item !== id) : [...ids, id] };
    });
  }

  return (
    <div className="space-y-5">
      <section className="rounded border border-white/10 bg-neutral-950">
        <div className="adminPanelHeading">
          <h2>Filter</h2>
          <div>
            <button type="button" className="adminWorkspaceHeader__secondary" onClick={() => {
              setFilters(emptyCastFilters);
              setOpenFilter(null);
            }}>
              Filter zurücksetzen
            </button>
          </div>
        </div>
        <div className="space-y-3 p-4 md:p-6">
          <p className="text-sm text-neutral-400">Ein Film zählt, wenn alle ausgewählten Merkmale zutreffen.</p>
          {fields.map(([field, label, items]) => {
            const names = items.filter((item) => filters[field].includes(item.id)).map((item) => item.name);
            const open = openFilter === field;
            return (
              <div key={field}>
                <button type="button" aria-expanded={open} aria-controls={`filter-${field}`}
                  className="flex w-full items-baseline gap-3 border border-white/15 px-3 py-2 text-left text-sm hover:border-orange-400"
                  onClick={() => setOpenFilter(open ? null : field)}>
                  <strong>{label}</strong>
                  <span className="flex-1 text-neutral-400">{names.join(", ") || "Alle"}</span>
                  <span aria-hidden="true">{open ? "−" : "+"}</span>
                </button>
                <div id={`filter-${field}`} hidden={!open}>
                  {open && <AdminMovieMetadataPicker label={label} items={items} selectedIds={filters[field]}
                    onToggle={(item) => toggle(field, item.id)} placeholder={`${label} suchen …`}
                    emptyMessage="Keine Einträge vorhanden." />}
                </div>
              </div>
            );
          })}
          <div className="grid gap-3 sm:grid-cols-3">
            {[
              ["studio_id", "Studio", catalog.studios],
              ["year", "Erscheinungsjahr", catalog.years],
              ["resolution_id", "Auflösung", resolutions],
            ].map(([field, label, options]) => (
              <label key={field} className="grid min-w-0 gap-1 text-sm text-neutral-300">
                {label}
                <select aria-label={label} value={filters[field]} className="min-w-0 border border-white/15 bg-neutral-900 p-2"
                  onChange={(event) => setFilters({ ...filters, [field]: event.target.value })}>
                  <option value="">Alle</option>
                  {options.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}
                </select>
              </label>
            ))}
          </div>
        </div>
      </section>
      <section className="rounded border border-white/10 bg-neutral-950">
        <div className="adminPanelHeading">
          <div>
            <span aria-live="polite">{matchingMovies} {matchingMovies === 1 ? "passender Film" : "passende Filme"}</span>
            <h2>{showYearChart ? "Filme nach Erscheinungsjahr" : "Rangliste nach Filmzahl"}</h2>
          </div>
        </div>
        <div className="p-4 md:p-6">
          <div role="group" aria-label="Auswertung nach" className="mb-4 flex flex-wrap gap-2">
            {Object.entries(statisticGroups).map(([field, label]) => (
              <button type="button" key={field} aria-pressed={field === group} onClick={() => setGroup(field)}
                className={`rounded border px-3 py-2 text-sm ${field === group ? "border-orange-400 bg-orange-400/10 text-orange-300" : "border-white/15 text-neutral-300"}`}>
                {label}
              </button>
            ))}
          </div>
          {missingCount > 0 && (
            <p className="mb-3 text-sm text-neutral-400">
              {group === "studio_id" ? "Ohne Studioangabe" : "Ohne Jahresangabe"}: {missingCount}
            </p>
          )}
          {rows.length ? (
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{statisticGroups[group]} nach Anzahl der passenden Filme</caption>
              <thead className="text-neutral-400"><tr>
                <th scope="col" className="pb-2">{statisticGroups[group]}</th>
                <th scope="col" className="pb-2 text-right" aria-sort="descending">Filme</th>
              </tr></thead>
              <tbody>{rows.map(({ id, name, count }) => (
                <tr key={id} className="border-t border-white/10">
                  <th scope="row" className={showYearChart ? "w-full py-2 pr-4 font-normal" : "py-2 font-normal"}>
                    {showYearChart ? (
                      <div className="flex items-center gap-3">
                        <span className="min-w-[4ch] tabular-nums">{name}</span>
                        <div aria-hidden="true" className="h-3 flex-1 overflow-hidden rounded-sm bg-neutral-800">
                          <div className="h-full rounded-sm bg-orange-400"
                            style={{ width: `${100 * count / rows[0].count}%` }} />
                        </div>
                      </div>
                    ) : name}
                  </th>
                  <td className="py-2 text-right font-semibold tabular-nums">{count}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm text-neutral-400" role="status">{matchingMovies
            ? `Für die passenden Filme sind keine ${statisticGroups[group]} hinterlegt.`
            : "Kein Film passt zu diesen Filtern."}</p>}
        </div>
      </section>
    </div>
  );
}
