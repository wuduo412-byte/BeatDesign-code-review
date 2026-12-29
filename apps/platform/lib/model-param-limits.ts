export const parameterLabels = {
  aspect_ratio: "宽高比", resolution: "尺寸或分辨率", count: "数量", seconds: "时长",
};
export type ParameterKey = keyof typeof parameterLabels;
export type ParameterLimits = Partial<Record<ParameterKey, (string | number)[]>>;

const ratios = ["auto", "1:1", "1:2", "2:1", "1:3", "3:1", "1:4", "4:1", "1:8", "8:1", "2:3", "3:2", "3:4", "4:3", "4:5", "5:4", "9:16", "16:9", "21:9", "9:21"];
export function parameterOptions(type: "image" | "video"): ParameterLimits {
  return type === "image"
    ? { aspect_ratio: ratios, resolution: ["0.5K", "1K", "2K", "4K", "8K"], count: [1, 2, 3, 4] }
    : { aspect_ratio: ratios, resolution: ["480p", "720p", "1080p", "2160p"], seconds: Array.from({ length: 15 }, (_, index) => index + 1) };
}

function normalize(key: string, value: unknown) {
  if (key === "resolution" && typeof value === "string") {
    const lower = value.toLowerCase();
    return lower === "2160p" ? "4k" : lower;
  }
  if ((key === "count" || key === "seconds") && typeof value === "string" && /^[0-9]+$/.test(value)) return Number(value);
  return value;
}

export function matchesParameter(key: string, choices: (string | number)[], value: unknown) {
  return choices.some((choice) => normalize(key, choice) === normalize(key, value));
}
