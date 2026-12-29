"use client";
import {GlassSelect} from "@/src/components/liquid-glass/glass-select";
export function Dropdown({
  label, value,
  options,
  onChange,
  disabled,
  format,
}: {
  label?: string; value: string;
  options: readonly string[];
  onChange: (v: string) => void;
  disabled?: boolean;
  format?: (v: string) => string;
}) {
  return <GlassSelect label={label} value={value} options={options.map(v=>({value:v,label:format?format(v):v}))} onValueChange={onChange} disabled={disabled} className="w-full px-3 py-2.5 text-[13px]" />;
}
