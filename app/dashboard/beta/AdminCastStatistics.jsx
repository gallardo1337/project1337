"use client";

import { useMemo, useState } from "react";
import AdminMovieMetadataPicker from "../AdminMovieMetadataPicker";
import { castStatisticRoles, emptyCastFilters, rankCast } from "../../../lib/castStatistics.mjs";

export default function AdminCastStatistics({ movies, mainActors, supportActors, tags, studios, resolutions }) {
  const [role, setRole] = useState("main_actor_ids");
  const [filters, setFilters] = useState(emptyCastFilters);
  const [openFilter, setOpenFilter] = useState(null);
  const actors = role === "main_actor_ids" ? mainActors : supportActors;
  const { rows, matchingMovies } = useMemo(
    () => rankCast(movies, actors, role, filters),
    [movies, actors, role, filters]
  );
  const years = useMemo(() => [...new Set(movies.filter((m) => m.year).map((m) => String(m.year)))]
    .sort((a, b) => b.localeCompare(a, "de", { numeric: true }))
    .map((year) => ({ id: year, name: year })), [movies]);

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
              ["studio_id", "Studio", studios],
              ["year", "Erscheinungsjahr", years],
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
            <h2>Besetzung nach Filmzahl</h2>
          </div>
        </div>
        <div className="p-4 md:p-6">
          <div role="group" aria-label="Ausgewertete Rolle" className="mb-4 flex flex-wrap gap-2">
            {Object.entries(castStatisticRoles).map(([field, label]) => (
              <button type="button" key={field} aria-pressed={field === role} onClick={() => setRole(field)}
                className={`rounded border px-3 py-2 text-sm ${field === role ? "border-orange-400 bg-orange-400/10 text-orange-300" : "border-white/15 text-neutral-300"}`}>
                {label}
              </button>
            ))}
          </div>
          {rows.length ? (
            <table className="w-full text-left text-sm">
              <caption className="sr-only">{castStatisticRoles[role]} nach Anzahl der passenden Filme</caption>
              <thead className="text-neutral-400"><tr>
                <th scope="col" className="pb-2">{castStatisticRoles[role]}</th>
                <th scope="col" className="pb-2 text-right" aria-sort="descending">Filme</th>
              </tr></thead>
              <tbody>{rows.map(({ id, name, count }) => (
                <tr key={id} className="border-t border-white/10">
                  <th scope="row" className="py-2 font-normal">{name}</th>
                  <td className="py-2 text-right font-semibold tabular-nums">{count}</td>
                </tr>
              ))}</tbody>
            </table>
          ) : <p className="text-sm text-neutral-400" role="status">{matchingMovies
            ? `Für die passenden Filme sind keine ${castStatisticRoles[role]} hinterlegt.`
            : "Kein Film passt zu diesen Filtern."}</p>}
        </div>
      </section>
    </div>
  );
}
