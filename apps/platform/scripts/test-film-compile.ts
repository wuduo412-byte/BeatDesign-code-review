// Sanity checks for the Film Studio v3 prompt engine (no network, no server).
// Run: npx tsx scripts/test-film-compile.ts
import { compileFilm, FILM_MODEL } from "@/lib/film/prompt";
import { defaultDraft } from "@/lib/film/projects-store";
import type { FilmDraft } from "@/lib/film/types";

let failures = 0;
function check(name: string, cond: boolean, detail?: string) {
  console.log(`${cond ? "✅" : "❌"} ${name}${!cond && detail ? ` — ${detail}` : ""}`);
  if (!cond) failures++;
}

const start = { url: "https://example.com/f.png", jobId: "job_start" };

// ---- Single shot ----
{
  const d: FilmDraft = {
    ...defaultDraft(),
    scene: "A detective steps out of a taxi into the rain and looks up at the tower",
    startFrame: start,
    cameraId: "push-in",
    gradeId: "tungsten-noir",
    quality: "1080p",
    seconds: 8,
  };
  const c = compileFilm(d);
  check("single: model is seedance-2", FILM_MODEL === "seedance-2");
  check("single: FORMAT header present", c.prompt.startsWith("FORMAT: 1 continuous shot, 8 seconds total"));
  check("single: grade injected", c.prompt.includes("COLOR GRADE:") && c.prompt.includes("tungsten"));
  check("single: camera language present", c.prompt.includes("dolly push-in"));
  check("single: SHOT timeline present", c.prompt.includes("SHOT 1 [0-8 seconds]"));
  check("single: audio direction present", c.prompt.includes("AUDIO:"));
  check("single: logic anti-drift", c.prompt.includes("identity drift"));
  check("single: start ref role", c.inputRefs[0]?.role === "start" && c.inputRefs[0]?.jobId === "job_start");
  check("single: params", c.params.seconds === 8 && c.params.resolution === "1080p" && c.params.generate_audio);
  check("single: durationOk", c.durationOk);
  check("single: cost > 0", c.cost > 0);
}

// ---- Auto multi-shot + 4k ----
{
  const d: FilmDraft = {
    ...defaultDraft(),
    scene: "A chase across rooftops at dawn ends with a leap between buildings",
    startFrame: start,
    quality: "4k",
    seconds: 12,
    mode: "auto",
    audio: false,
  };
  const c = compileFilm(d);
  check("auto: multi-shot FORMAT", c.prompt.includes("multi-shot sequence"));
  check("auto: editor direction", c.prompt.includes("Direct the cuts like a film editor"));
  check("auto: 4k resolution", c.params.resolution === "4k");
  check("auto: audio off", c.params.generate_audio === false && !c.prompt.includes("AUDIO:"));
  const c720 = compileFilm({ ...d, quality: "720p" });
  check("auto: 4k costs ~5.1x 720p", Math.abs(c.cost / c720.cost - 5.1) < 0.15, `${c.cost} vs ${c720.cost}`);
}

// ---- Manual shots ----
{
  const d: FilmDraft = {
    ...defaultDraft(),
    startFrame: start,
    endFrame: { url: "https://example.com/e.png", path: "u1/inputs/e.png" },
    mode: "manual",
    shots: [
      { id: "a", prompt: "She walks toward the vault door", cameraId: "tracking", seconds: 5 },
      { id: "b", prompt: "Close on her hand entering the code", cameraId: "push-in", seconds: 4 },
      { id: "c", prompt: "The door swings open onto darkness", cameraId: "low-angle", seconds: 6 },
    ],
  };
  const c = compileFilm(d);
  check("manual: 3 shots header", c.prompt.includes("FORMAT: 3 shots, 15 seconds total"));
  check("manual: timeline ranges", c.prompt.includes("SHOT 1 [0-5 seconds]") && c.prompt.includes("SHOT 2 [5-9 seconds]") && c.prompt.includes("SHOT 3 [9-15 seconds]"));
  check("manual: per-shot cameras", c.prompt.includes("tracking shot") && c.prompt.includes("low camera angle"));
  check("manual: seconds = sum", c.params.seconds === 15 && c.durationOk);
  check("manual: end ref present", c.inputRefs.some((r) => r.role === "end" && r.path === "u1/inputs/e.png"));

  const over = compileFilm({ ...d, shots: [...d.shots, { id: "d", prompt: "x", cameraId: "static", seconds: 3 }] });
  check("manual: >15s flagged", !over.durationOk && over.warnings.length > 0);
}

// ---- Reference mode + extend ----
{
  const d: FilmDraft = {
    ...defaultDraft(),
    scene: "The same character now sprints through a neon market",
    startFrame: start,
    startMode: "reference",
    endFrame: { url: "https://example.com/e.png", jobId: "job_end" },
    extendFromJobId: "job_prev",
  };
  const c = compileFilm(d);
  check("reference: start role reference", c.inputRefs.some((r) => r.role === "reference" && r.jobId === "job_start"));
  check("reference: end frame dropped + warned", !c.inputRefs.some((r) => r.role === "end") && c.warnings.length > 0);
  check("extend: video ref included", c.inputRefs.some((r) => r.jobId === "job_prev" && r.role === "reference"));
  check("extend: continuation language", c.prompt.includes("Continue seamlessly"));
}

// ---- Movie panel references (model-capped) ----
{
  const imgs = Array.from({ length: 7 }, (_, i) => ({
    url: `https://example.com/${i}.png`, jobId: `img_${i}`, kind: "image" as const,
  }));
  const d: FilmDraft = {
    ...defaultDraft(),
    scene: "The crew gathers around the hologram table",
    startFrame: start,
    refs: [...imgs, { url: "https://example.com/v.mp4", jobId: "vid_1", kind: "video" }],
  };
  const c = compileFilm(d);
  const refRoles = c.inputRefs.filter((r) => r.role === "reference");
  check("refs: REFERENCES section present", c.prompt.includes("REFERENCES:"));
  check("refs: capped to 6 images + 1 video", refRoles.length === 7, String(refRoles.length));
  check("refs: over-cap warning", c.warnings.some((w) => w.includes("Movie panel")));
  check("refs: start frame still start role", c.inputRefs.some((r) => r.role === "start"));
}

console.log(failures === 0 ? "\nAll film compile checks passed." : `\n${failures} CHECK(S) FAILED`);
process.exit(failures === 0 ? 0 : 1);
