import type {
  GenInput,
  GenStatusResult,
  GenSubmitResult,
  Provider,
} from "./types";

// Placeholder assets served from /public (see public/mock/).
export const MOCK_IMAGE_URL = "/mock/placeholder-image.png";
export const MOCK_VIDEO_URL = "/mock/placeholder-video.mp4";

const VIDEO_PROCESS_MS = 6000;
const IMAGE_DELAY_MS = 1500;

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

// No network. The anti-spend insurance used through Phase 6.
//  - image: synchronous success after a short simulated delay.
//  - video: async — submit returns `processing` + a requestId that encodes the
//    ready time, so status() reports processing for ~6s then succeeded. Stateless
//    across separate polling requests (no in-memory state to lose).
export class MockProvider implements Provider {
  constructor(private type: "image" | "video") {}

  async submit(_input: GenInput): Promise<GenSubmitResult> {
    if (this.type === "image") {
      await sleep(IMAGE_DELAY_MS);
      return { status: "succeeded", outputUrl: MOCK_IMAGE_URL };
    }
    const readyAt = Date.now() + VIDEO_PROCESS_MS;
    return { status: "processing", providerRequestId: `mock:${readyAt}` };
  }

  async status(requestId: string): Promise<GenStatusResult> {
    const readyAt = Number(requestId.split(":")[1] ?? 0);
    if (Date.now() >= readyAt) {
      return { status: "succeeded", outputUrl: MOCK_VIDEO_URL };
    }
    return { status: "processing" };
  }
}
