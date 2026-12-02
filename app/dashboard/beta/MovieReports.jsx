import { useEffect, useRef, useState } from "react";

export function useMovieReports(enabled) {
  const [reports, setReports] = useState(null);
  const [error, setError] = useState("");
  const [revision, setRevision] = useState(0);
  const pendingRequest = useRef(null);

  useEffect(() => {
    if (!enabled) {
      setReports(null);
      setError("");
      return;
    }
    const controller = new AbortController();
    pendingRequest.current = controller;
    let timer;
    async function refresh() {
      try {
        const response = await fetch("/api/movie-reports", { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error();
        const body = await response.json();
        if (!controller.signal.aborted) {
          setReports(body.reports);
          setError("");
        }
      } catch {
        if (!controller.signal.aborted) setError("Filmmeldungen konnten nicht geladen werden.");
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh, 30000);
      }
    }
    refresh();
    return () => {
      controller.abort();
      clearTimeout(timer);
    };
  }, [enabled, revision]);

  function afterSave(movieID, closedAt) {
    // An older poll must not put a closed report back into the list.
    pendingRequest.current?.abort();
    if (closedAt) {
      setReports(current => current?.filter(report =>
        report.movie_id !== movieID || report.reported_at !== closedAt
      ) ?? null);
    }
    setRevision(current => current + 1);
  }

  return { reports, error, afterSave };
}

export function ReportedMovies({ reports, error, onEditMovie }) {
  return (
    <section className="adminOverviewPanel" aria-labelledby="reported-movies-heading">
      <div className="adminPanelHeading">
        <h2 id="reported-movies-heading">Gemeldete Filme</h2>
      </div>
      <div className="adminReportList">
        {error && <p role="alert">{error}</p>}
        {!error && reports === null && <p>Meldungen werden geladen…</p>}
        {!error && reports?.length === 0 && <p>Keine gemeldeten Filme.</p>}
        {reports?.length > 0 && (
          <ul>
            {reports.map((report) => {
              const movie = report.movies;
              return (
                <li key={report.movie_id}>
                  <span><strong>{movie?.title || report.movie_id}</strong>{movie?.year && ` (${movie.year})`}</span>
                  {movie && <button type="button" onClick={() => onEditMovie(movie)}>Bearbeiten</button>}
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </section>
  );
}
