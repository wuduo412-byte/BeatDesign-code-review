import type { ModelKey, ModelType, RefKind, RefRole } from "@/lib/models";

// The product NEVER calls fal directly — everything goes through Provider.
// getProvider(model) returns a per-model instance so status() knows its endpoint.

export type GenStatus = "processing" | "succeeded" | "failed";

export interface GenParams {
  count?: number; // images (batch -> num_images)
  seconds?: number; // video duration
  aspect_ratio?: string;
  resolution?: string; // nano / seedance
  quality?: string; // gpt-image
  image_size?: string; // gpt-image presets
  generate_audio?: boolean; // video models
  // Kling v3 native multi-shot: [{prompt, duration}] + shot_type "customize".
  multi_prompt?: { prompt: string; duration: number }[];
  // Kling v3 motion-control: pose follows the reference "video" or "image".
  character_orientation?: "video" | "image";
  [key: string]: unknown;
}

export interface InputImage {
  url: string; // server-resolved, trusted URL
  role: RefRole; // start | end | reference (image models: always "reference")
  kind: RefKind; // image | video | audio (video/audio: seedance references only)
}

export interface GenInput {
  model: ModelKey;
  type: ModelType;
  prompt: string;
  params: GenParams;
  inputImages?: InputImage[];
}

export interface GenSubmitResult {
  providerRequestId?: string; // fal response_url; absent when result is ready now
  status: GenStatus;
  outputUrl?: string; // first output, when synchronous (mock image)
  outputUrls?: string[]; // full batch, when synchronous
  error?: string;
}

export interface GenStatusResult {
  status: GenStatus;
  outputUrl?: string; // first output
  outputUrls?: string[]; // full batch
  error?: string;
}

export interface Provider {
  submit(input: GenInput): Promise<GenSubmitResult>;
  status(requestId: string): Promise<GenStatusResult>;
}
