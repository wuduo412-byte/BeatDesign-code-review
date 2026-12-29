import { notFound } from "next/navigation";
import { AppBar } from "@/components/app/app-bar";
import { FilmConsole } from "@/components/film/film-console";

// Dev-only preview of the Film Studio console (no auth). Hard 404 in production.
export default async function DevFilmConsolePreview({
  searchParams,
}: {
  searchParams: Promise<{ project?: string }>;
}) {
  if (process.env.NODE_ENV === "production") notFound();
  const { project } = await searchParams;
  return (
    <div className="flex h-dvh flex-col">
      <AppBar email="dev@example.com" balance={2350} isAdmin plan="plus" />
      <FilmConsole
        projectId={project ?? "dev-project"}
        balance={2350}
        plan="plus"
      />
    </div>
  );
}
