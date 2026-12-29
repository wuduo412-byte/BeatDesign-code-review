import { GlassSelect } from '@/components/liquid-glass/glass-select';
import type { ReactNode } from 'react';
import { composerFieldButtonClassName } from './composer-styles';
import { cn } from '@/lib/utils';
export type WorkspaceSelectOption = {
  value: string;
  label: string;
  detail?: string;
  /** Optional leading mark: model icon, media glyph, ratio preview… */
  leading?: ReactNode;
};

export function WorkspaceSelect({
  value,
  options,
  onChange,
  ariaLabel,
  leadingIcon,
  triggerClassName,
  disabled = false,
  placeholder,
  onOpen,
}: {
  value: string;
  options: WorkspaceSelectOption[];
  onChange: (value: string) => void;
  ariaLabel: string;
  /** Icon shown on the trigger when the selected option has none. */
  leadingIcon?: ReactNode;
  /** Extra trigger classes, e.g. a per-type fixed width. */
  triggerClassName?: string;
  disabled?: boolean;
  placeholder?: string;
  onOpen?: () => void;
}) {
  return <div className="relative min-w-0"><GlassSelect value={value} options={options} label={ariaLabel} disabled={disabled}
   onValueChange={onChange} leading={leadingIcon} placeholder={placeholder} onOpenChange={open=>{if(open)onOpen?.()}}
   className={cn(composerFieldButtonClassName,"justify-center px-2.5",triggerClassName)} /></div>;
}
