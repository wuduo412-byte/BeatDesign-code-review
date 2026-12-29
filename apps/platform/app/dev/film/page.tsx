import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { FilmHome } from "@/components/film/film-home";

// Dev-only preview of the Film Studio home (no auth). Hard 404 in production.
export default function DevFilmHomePreview() {
  if (process.env.NODE_ENV === "production") notFound();
  return (
    <div className="flex min-h-dvh flex-col">
      <AppBar email="dev@example.com" balance={2350} isAdmin plan="starter" />
      <main className="flex-1">
        <FilmHome plan="starter" isAdmin />
      </main>
    </div>
  );
}
