import { NextResponse } from "next/server";
import { createServerSupabase, hasLibrarySession } from "../../../../lib/serverSupabase";

export async function PATCH(request, { params }) {
  if (!(await hasLibrarySession())) {
    return NextResponse.json({ error: "Bitte erneut anmelden." }, { status: 401 });
  }

  const { id } = await params;
  const body = await request.json().catch(() => null);
  if (!body?.movie || typeof body.movie !== "object" || Array.isArray(body.movie)) {
    return NextResponse.json({ error: "Ungültige Filmdaten." }, { status: 400 });
  }

  try {
    const { data, error } = await createServerSupabase().rpc("beta_save_movie_and_close_report", {
      p_movie_id: id,
      p_movie: body.movie,
      p_reported_at: body.reported_at ?? null,
    });
    if (error?.code === "P0002") {
      return NextResponse.json({ error: "Film nicht gefunden." }, { status: 404 });
    }
    if (error) throw error;
    return NextResponse.json(data);
  } catch (error) {
    console.error("Film konnte nicht gespeichert werden.", error);
    return NextResponse.json({ error: "Film konnte nicht gespeichert werden." }, { status: 500 });
  }
}
