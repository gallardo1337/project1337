import { NextResponse } from "next/server";
import { createServerSupabase, hasLibrarySession } from "../../../../lib/serverSupabase";

export async function PUT(_request, { params }) {
  if (!(await hasLibrarySession())) {
    return NextResponse.json({ error: "Bitte erneut anmelden." }, { status: 401 });
  }

  const { id } = await params;
  if (!/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i.test(id)) {
    return NextResponse.json({ error: "Ungültige Film-ID." }, { status: 400 });
  }

  try {
    const { error } = await createServerSupabase().from("beta_movie_reports")
      .upsert({ movie_id: id }, { onConflict: "movie_id", ignoreDuplicates: true });
    if (error?.code === "23503") {
      return NextResponse.json({ error: "Film nicht gefunden." }, { status: 404 });
    }
    if (error) throw error;
    return new Response(null, { status: 204 });
  } catch (error) {
    console.error("Filmmeldung konnte nicht gespeichert werden.", error);
    return NextResponse.json({ error: "Fehler beim Senden der Meldung." }, { status: 500 });
  }
}
