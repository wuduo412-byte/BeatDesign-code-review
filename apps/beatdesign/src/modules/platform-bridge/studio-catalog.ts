import { ACTIVE_GENERATION_PROVIDER_ID } from '@/config/generation-providers';
import type { WorkspaceModelOption } from '@/core/effects/workspace-models';

export type StudioParameterLimits = { aspect_ratio?: string[]; resolution?: string[]; count?: number[]; seconds?: number[] };
export type StudioCatalogModel = { prices?:Record<string,number>;channelModel?:boolean; key: string; label: string; type: string; creditsPerUnit: number; estimatedSeconds?: number; beatTemplate?: string; supportsReferenceImage?: boolean; maxReferenceImages?: number; pricingOptions?: {resolution?: string[]; seconds?: number[]; quality?: string[]}; inputRoles?: string[]; allowed?: StudioParameterLimits };

function cropOptions<T extends string>(options: T[] | undefined, current: T | undefined, allowed: (value: T) => boolean) {
  const values = options?.filter(allowed) ?? [];
  return { values, defaultValue: current && values.includes(current) ? current : values[0] };
}

export function cropStudioModel(model: WorkspaceModelOption, limits?: StudioParameterLimits): WorkspaceModelOption {
  if (!limits) return model;
  const result = { ...model, parameterLimits: limits };
  if (limits.aspect_ratio) {
    const matches = (value: string) => limits.aspect_ratio!.includes(value);
    const aspect = cropOptions(model.supportedAspectRatios, model.defaultAspectRatio, matches);
    result.supportedAspectRatios = aspect.values;
    result.defaultAspectRatio = aspect.defaultValue;
    result.referenceOnlyAspectRatios = model.referenceOnlyAspectRatios?.filter(matches);
  }
  if (limits.resolution) {
    const allowed = limits.resolution.map((value) => value.toLowerCase().replace(/^2160p$/, '4k'));
    const quality = cropOptions(model.supportedOutputQualities, model.defaultOutputQuality, (value) => allowed.includes(value.toLowerCase()));
    result.supportedOutputQualities = quality.values;
    result.defaultOutputQuality = quality.defaultValue;
  }
  if (limits.seconds) {
    const duration = cropOptions(model.supportedDurations, model.defaultDuration, (value) => limits.seconds!.includes(parseInt(value, 10)));
    result.supportedDurations = duration.values;
    result.defaultDuration = duration.defaultValue;
  }
  return result;
}

export function platformTemplateId(entry: StudioCatalogModel, available: (id: string) => boolean): string {
  if (entry.beatTemplate && available(entry.beatTemplate)) return entry.beatTemplate;
  if (available(entry.key)) return entry.key;
  return entry.type === 'video' ? 'seedance-2-fast' : 'gpt-image-2';
}

export function mergeStudioCatalog(
  templates: WorkspaceModelOption[],
  models: StudioCatalogModel[] | undefined,
  type: 'image' | 'video'
): WorkspaceModelOption[] {
  const visible = templates.filter((model) => model.available !== false);
  if (ACTIVE_GENERATION_PROVIDER_ID !== 'platform') return visible;
  const templatesById = new Map(visible.map((model) => [model.id, model]));
  const catalog = new Map(models?.filter((entry) => entry.type === type).map((entry) => [entry.key, entry]));
  return [...catalog.values()].flatMap((entry) => {
    const beatTemplate = platformTemplateId(entry, (id) => templatesById.has(id));
    const template = templatesById.get(beatTemplate);
    if (!template) return [];
    // The connection's validated options override the template's controls, never the route ID.
    const controls:Partial<WorkspaceModelOption> = entry.channelModel && entry.allowed ? {
      supportedAspectRatios:entry.allowed.aspect_ratio as WorkspaceModelOption["supportedAspectRatios"],
      supportedOutputQualities:entry.allowed.resolution?.map(v=>v.toLowerCase().replace(/^2160p$/, "4k")) as WorkspaceModelOption["supportedOutputQualities"],
      supportedDurations:entry.allowed.seconds?.map(n=>`${n}s` as const),
      defaultAudioSetting:undefined, audioSettingOptions:undefined, qualityOptions:undefined, defaultQuality:undefined,
      referenceOnlyAspectRatios:[],supportsReferenceAudio:false,supportsSourceVideo:false, supportsFramePair:!!entry.inputRoles?.includes('end') && entry.inputRoles.includes('start'),
      maxSourceVideos:0,maxReferenceAudios:0,
    } : {};
    return [cropStudioModel({ ...template,...controls, id: entry.key, name: entry.label, beatTemplate, inputRoles: entry.inputRoles, supportsReferenceImage:entry.supportsReferenceImage,
      ...(type==="image" ? {maxReferenceImages:entry.maxReferenceImages ?? (entry.supportsReferenceImage ? 1 : 0)} : {}),
      ...(type==='video' && entry.inputRoles ? {maxReferenceImages:entry.inputRoles.includes('reference') ? entry.maxReferenceImages ?? (template.maxReferenceImages || 1) : 0} : {}),
      estimatedSeconds: entry.estimatedSeconds, creditPrice: { amount: entry.creditsPerUnit, type, prices:entry.prices },
    }, entry.allowed)];
  });
}
