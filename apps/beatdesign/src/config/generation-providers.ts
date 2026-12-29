import type { GenerationProviderRegistrar } from '@/core/generation-providers/contracts';
import { platformGenerationProvider } from '@/core/generation-providers/platform-provider';

/**
 * Source-level extension point for open-source forks.
 *
 * 本体验版把生成入口接到 Platform：登录、扣费、任务与退款都由 Platform 负责。
 * upstream/beatdesign 保持原样，BeatAPI 仍作为备用实现保留在核心中。
 */
export const ACTIVE_GENERATION_PROVIDER_ID = 'platform';

export function registerProjectGenerationProviders(
  register: GenerationProviderRegistrar
) {
  register(platformGenerationProvider);
}
