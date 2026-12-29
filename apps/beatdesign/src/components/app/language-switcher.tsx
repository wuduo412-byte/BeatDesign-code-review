import { GlassSelect } from '@/components/liquid-glass/glass-select';
import { Globe2 } from 'lucide-react';
import {
  localeNames,
  normalizeLocale,
  supportedLocales,
} from '@/config/locale';
import { m } from '@/paraglide/messages.js';
import { getLocale, setLocale } from '@/paraglide/runtime.js';

type LanguageSwitcherProps = {
  variant?: 'marketing' | 'workspace';
};

export function LanguageSwitcher({
  variant = 'marketing',
}: LanguageSwitcherProps) {
  const locale = normalizeLocale(getLocale());
  return <GlassSelect label={m['product.shell.switchLanguage']({}, {locale})} value={locale} shortLabel={locale.toUpperCase()} leading={<Globe2 size={15}/>}
   options={supportedLocales.map(value=>({value,label:localeNames[value]}))} className={variant==='workspace'?'h-9 px-2 text-xs':'h-8 px-2 text-[13px]'}
   onValueChange={next=>setLocale(normalizeLocale(next))}/>;
}
