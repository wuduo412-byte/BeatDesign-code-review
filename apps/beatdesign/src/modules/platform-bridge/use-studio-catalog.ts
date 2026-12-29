import { useQuery } from '@tanstack/react-query';
import { ApiError, apiJsonGet } from '@/lib/api-client';
import type { StudioMe } from './server';

export const platformAccountKey = ['platform-account'] as const;

export function usePlatformAccount() {
  return useQuery({
    queryKey: platformAccountKey,
    queryFn: async ({ signal }) => {
      try {
        return await apiJsonGet<StudioMe>('/api/platform/me', { signal });
      } catch (error) {
        if (error instanceof ApiError && error.code === 401) return null;
        throw error;
      }
    },
    refetchIntervalInBackground: true,
    refetchOnReconnect: 'always',
    refetchOnWindowFocus: 'always',
    refetchInterval: (query) => query.state.data ? 5000 : false,
  });
}

export function useStudioCatalog() {
  const query = usePlatformAccount();
  return { models: query.isError ? undefined : query.data?.models, unavailable: query.isError || query.data === null };
}
