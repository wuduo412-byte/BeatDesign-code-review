'use client'

// Based on bilalgursen/liquid-glass, eb79ea775f. See adjacent MIT LICENSE.
// Keep the SDK focus/keyboard/listbox and the upstream GlassPopup optics together.
import { Select, SelectContent, SelectItem, SelectList, SelectTrigger } from '@ui-sdk/react/select'
import { Children, Fragment, isValidElement, useEffect, useRef, useState, type CSSProperties, type ReactNode, type ComponentProps } from 'react'
import { GlassPopupAnchor, GlassPopupSurface, useGlassPopup } from './glass-popup'

export type GlassOption = {
  value: string
  label: string
  description?: string
  leading?: ReactNode
  detail?: ReactNode
  disabled?: boolean
}

export function RatioMark({ value }: { value: string }) {
  if (/^auto$/i.test(value)) return <span aria-hidden="true" className="glass-auto">A</span>
  const pair = /^(\d+):(\d+)$/.exec(value)
  if (!pair || !+pair[1] || !+pair[2]) return null
  const ratio = +pair[1] / +pair[2]
  const width = 18 * Math.min(ratio, 1), height = 18 / Math.max(ratio, 1)
  return <svg aria-hidden="true" width="22" height="22" viewBox="0 0 22 22" data-ratio={value}>
    <rect x={(22-width)/2} y={(22-height)/2} width={width} height={height} rx="0.8"
      fill="none" stroke="currentColor" strokeWidth="1.25" />
  </svg>
}

type Props = {
  label?: string
  value: string
  options: GlassOption[]
  onValueChange: (value: string) => void
  disabled?: boolean
  placeholder?: string
  className?: string
  leading?: ReactNode
  shortLabel?: string
  onOpenChange?: (open:boolean) => void
  open?: boolean
  id?: string
  invalid?: boolean
  onBlur?: ComponentProps<'button'>['onBlur']
}
export function GlassSelect({label, options, value, onValueChange, disabled, placeholder, className='', leading, shortLabel, onOpenChange, open, id, invalid, onBlur}: Props) {
  const popup = useGlassPopup({ matchWidth: false, tempo:'quick' })
  const current = options.find(o=>o.value===value)
  const text = current?.label ?? placeholder ?? ''
  return <Select modal={false} items={options.map(({label,value,disabled})=>({label,value,disabled}))}
      value={current?.value ?? null} disabled={disabled || !options.length}
      open={open} onOpenChange={onOpenChange}
      onValueChange={next => {if(next!=null)onValueChange(next)}}>
    <SelectTrigger data-glass-host="" type="button" id={id} aria-label={label}
        aria-invalid={invalid || undefined} title={text} onBlur={onBlur}
        className={'glass-select nodrag nopan '+className}>
      <GlassPopupAnchor popup={popup}/>
      {current?.leading ?? leading ?? <RatioMark value={value}/>}
      <span className="glass-current">{shortLabel ?? text}</span>
      <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="m6 9 6 6 6-6"/></svg>
    </SelectTrigger>
    <SelectContent data-glass-popup="" data-glass-skip="" sideOffset={7} collisionPadding={8}
        alignItemWithTrigger={false} className="glass-picker nodrag nopan nowheel"
        onWheel={event=>event.stopPropagation()} onPointerDown={event=>event.stopPropagation()}>
      <GlassPopupSurface popup={popup}/>
      <SelectList className="glass-options" aria-label={label}>
        {options.map((o,i)=><SelectItem key={o.value} value={o.value} disabled={o.disabled}
          title={o.label} style={{'--glass-i':i} as CSSProperties} className="glass-option">
          {o.leading ?? <RatioMark value={o.value}/>}
          <span className="glass-label">{o.label}{o.description && <small className="block font-normal opacity-80">{o.description}</small>}</span>
          {o.detail && <span className="glass-detail">{o.detail}</span>}
          <span className="glass-check" aria-hidden="true">{value===o.value?'✓':''}</span>
        </SelectItem>)}
      </SelectList>
    </SelectContent>
  </Select>
}

function readOptions(children:ReactNode): GlassOption[] {
  const options:GlassOption[]=[]
  Children.forEach(children, child=>{
    if(!isValidElement<ComponentProps<'option'>>(child))return
    const {value, children:content, disabled}=child.props
    if(child.type===Fragment || child.type==='optgroup')options.push(...readOptions(content))
    else {
      const label=Children.toArray(content).join('')
      options.push({value:String(value ?? label),label,disabled})
    }
  })
  return options
}

// Retain native FormData, validity, reset and existing React change handlers on both apps.
export function GlassField({children, className, id, ...props}:ComponentProps<'select'>) {
  const options=readOptions(children)
  const initial=String(props.defaultValue ?? options.find(o=>!o.disabled)?.value ?? '')
  const [chosen, setChosen]=useState(initial)
  const [invalid,setInvalid]=useState(false)
  const input=useRef<HTMLSelectElement>(null)
  useEffect(() => {
    const field=input.current
    const form=field?.form
    if (!field || !form) return
    const reset=()=>queueMicrotask(()=>{setChosen(field.value);setInvalid(false)})
    form.addEventListener('reset',reset)
    return ()=>form.removeEventListener('reset',reset)
  }, [])
  const value=String(props.value ?? (options.some(item=>item.value===chosen) ? chosen : initial))
  return <>
    <GlassSelect id={id} label={props['aria-label']} className={className} disabled={props.disabled}
      options={options} invalid={invalid} value={value} onValueChange={next=>{
        const field=input.current
        if(!field || field.value===next)return
        field.value=next
        setChosen(next)
        setInvalid(!field.validity.valid)
        field.dispatchEvent(new Event('change',{bubbles:true}))
      }}/>
    <select {...props} ref={input} className="glass-form-source" aria-hidden="true" tabIndex={-1}
      onInvalid={e=>{e.preventDefault();setInvalid(true);(e.currentTarget.parentElement?.querySelector('.glass-select') as HTMLElement)?.focus();props.onInvalid?.(e)}}>
      {children}
    </select>
  </>
}
