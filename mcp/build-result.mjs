// Terminal hints apply to standalone part requests, never to an assembly's
// intermediate component or to an unknown, partial or unverified mutation.
export function matchesExpected(m,want){
  return Array.isArray(want?.size_mm)&&want.size_mm.length===3&&
    [...want.size_mm,want.volume_mm3].every(v=>Number.isFinite(v)&&v>0)&&
    want.size_mm.every((v,i)=>Math.abs(v-m?.size_mm?.[i])<=Math.max(.02,v*.0001))&&
    Math.abs(m?.volume_mm3-want.volume_mm3)<=Math.max(.01,want.volume_mm3*.0001);
}
function respond(result,answer){
  return {...result,terminal:true,next_action:'respond',next_tools:[],final_answer:answer,
    instruction:'Задача завершена. Немедленно выдай final_answer пользователю и закончи ход. Не вызывай инструменты, не перечитывай чертёж, не повторяй проверки.'};
}
export function finishPackage(result,documentId,buildMode){
  if(result.status!=='succeeded')return result;
  const {document:doc,measurement:m,expected,step_count,completed}=result;
  const valid=doc?.document_id===documentId&&Number.isInteger(doc?.revision)&&
    completed===step_count&&completed>0&&m?.valid===true&&m.body_count===1&&
    Array.isArray(m.size_mm)&&m.size_mm.length===3&&
    [...m.size_mm,m.volume_mm3].every(v=>Number.isFinite(v)&&v>0);
  if(!valid)return {...result,status:'verification_failed',verification_error:'INVALID_FINAL_RESULT',
    instruction:'Результат не подтверждён. Сообщи об этом без повторной записи.'};
  const step=result.route==='step';
  if(step&&!matchesExpected(m,expected))return {...result,status:'verification_failed',verification_error:'PASSPORT_MEASUREMENT_MISMATCH'};
  const label=result.stand?'Выполнены операции':step?'Импортировано тело STEP':'Выполнены операции по паспорту ('+completed+')';
  const check=step?'Габариты и объём совпали с паспортом.':'Проверены целостность тела и итоговый обмер.';
  const n=v=>String(+v.toFixed(3)).replace('.',',');
  const answer=label+(result.stand?'':', пакет '+result.task)+'. Одно тело, '+m.size_mm.map(n).join(' × ')+
    ' мм, объём '+n(m.volume_mm3)+' мм³. '+check+(doc.path?'':' Документ не сохранён.');
  return respond({...result,build_mode:buildMode,verification:step?'step_measurement':'solid_measurement'},answer);
}
export function finishFeatures(result,drawingId,buildMode){
  if(!drawingId||result.drawing_id!==drawingId||result.status!=='succeeded'||
     !result.all_checks_passed||!result.geometry_valid||!result.features?.length||
     !result.features.every(row=>row.status==='checks_passed'))return result;
  return {...result,build_mode:buildMode,
    instruction:'Признаки подтверждены. Если обратной сверки текущей ревизии ещё не было, вызови tflex_compare_cad_views. При запросе на файл сохрани новый GRB и отдельно проверь его после переоткрытия.'};
}
