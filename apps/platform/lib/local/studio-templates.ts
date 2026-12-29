import {getDb} from "./pg";
import {matchesParameter, type ParameterLimits, type ParameterKey} from "../model-param-limits";

export type StudioTemplate = {id:string; name:string; base:string; type:"image"|"video"; limits:ParameterLimits};

export async function studioTemplates() {
  const db=await getDb();
  const result=await db.query<{value:string}>("select value from public.app_settings where key like 'studio-template:%' order by key");
  return result.rows.map(row=>JSON.parse(row.value) as StudioTemplate);
}

export function templateLimits(model:ParameterLimits|null, template?:StudioTemplate) {
  if (!template) return model;
  const combined={...model};
  for(const key of Object.keys(template.limits) as ParameterKey[]) {
    const values=template.limits[key]!;
    combined[key]=model?.[key]?.filter(value=>matchesParameter(key,values,value)) ?? values;
  }
  return combined;
}
