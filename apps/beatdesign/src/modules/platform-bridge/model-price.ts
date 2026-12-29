import { useTranslations } from '@/core/workspace-lib/shims/next-intl';
import type { WorkspaceModelOption } from '@/core/effects/workspace-models';

export function useModelPriceText() {
  const t = useTranslations('AppShell.studio.messages');
  return (model: WorkspaceModelOption) => {
    const price = model.creditPrice;
    if(price?.prices && Object.keys(price.prices).length){
      const amounts=[price.amount,...Object.values(price.prices)];
      return (price.type==="image"?t("imageModelPrice",{amount:Math.min(...amounts)}):t("videoModelUnitPrice",{amount:Math.min(...amounts)}))+" 起";
    }
    if (!price || !Number.isSafeInteger(price.amount) || price.amount <= 0) return '';
    return price.type === 'image'
      ? t('imageModelPrice', { amount: price.amount })
      : t('videoModelUnitPrice', { amount: price.amount });
  };
}
