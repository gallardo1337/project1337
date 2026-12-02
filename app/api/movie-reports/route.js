import { NextResponse } from "next/server";
import { createServerSupabase, hasLibrarySession } from "../../../lib/serverSupabase";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await hasLibrarySession())) {
    return NextResponse.json({ error: "Bitte erneut anmelden." }, { status: 401 });
  }

  try {
    const supabase = createServerSupabase();
    const reports = [];
    let lastID;
    const pageSize = 500;
    while (true) {
      let query = supabase.from("beta_movie_reports")
        .select("movie_id,reported_at,movies(title,year)")
        .order("movie_id").limit(pageSize);
      if (lastID) query = query.gt("movie_id", lastID);
      const { data, error } = await query;
      if (error) throw error;
      reports.push(...data);
      if (data.length < pageSize) break;
      lastID = data[data.length - 1].movie_id;
    }
    reports.sort((a, b) => b.reported_at.localeCompare(a.reported_at));
    return NextResponse.json({ reports }, { headers: { "Cache-Control": "no-store" } });
  } catch (error) {
    console.error("Filmmeldungen konnten nicht geladen werden.", error);
    return NextResponse.json({ error: "Filmmeldungen konnten nicht geladen werden." }, { status: 500 });
  }
}
