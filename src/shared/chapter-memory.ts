export type MemoryRequest = {
  op:'scan'|'status'|'start'|'pause'|'cancel'|'detail'|'accept'|'reject'|'enable'|'disable'|'export'|'import'
  n?:number
  version?:string
  index?:number
}
export type MemoryFact = {
  kind:string; statement:string; evidence:string; entities:string[]; names:string[]; state:string
  offset:number; refs:{characterId:string;displayNameSnapshot:string}[]; issue:string; decision?:string
}
export type MemoryEntry = {
  n:number; reason:string; state:string; selected:number; approved:number; total:number; exact:number
  call?:string
}
export interface MemoryReport {
  entries:MemoryEntry[]
  enabled:boolean
  running:boolean
  model:string
  message?:string
  usage:{calls:number;input:number|null;output:number|null}
  detail?:{n:number;version:string;body:string;previous:string;notes:string;facts:MemoryFact[];bound:boolean}
}
