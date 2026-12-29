import { redirect } from "next/navigation";

// The UGC Lab is a single screen now — old studio links land there.
export default function UgcStudioRedirect() {
  redirect("/ugc");
}
