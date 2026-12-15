// استمارة سحب الدم (A4) — الاستمارة تُفتح تلقائياً عند حفظ أول متبرع، وتتراكم فيها الأسماء حتى 10 ثم تُغلق وتُفتح غيرها.
// الاستمارة نفسها هي ما يظهر في وحدات العمل (السحب...) — راجع forms-view.js. تبقى مفتوحة للتعبئة حتى تكتمل بعشرة أسماء حتى لو طُبعت ناقصة.
// ثلاث قوائم منفصلة: T = تريما، R = ريفيوس، B = بقية الأنواع. A = رمز قديم يبقى لاسم الأرشيف فقط.
const COLLECTION_SIZE = 10;
const COL_GROUPS = { T:{ name:'تريما' }, R:{ name:'ريفيوس' }, B:{ name:'بقية الأنواع' }, A:{ name:'تريما وريفيوس (قديمة)' } };
const COL_LISTS = ['T','R','B'];   // (قديم) القوائم الفعلية من bbFormGroupIds()
const colGName = id => (typeof bbFormGroupName==='function' ? bbFormGroupName(id) : ((COL_GROUPS[id]||{}).name||''));
function colTabsRender(){
  const bar=G('colTabsBar'); if(!bar) return;
  const ids=bbFormGroupIds(); const order=['B'].concat(ids.filter(x=>x!=='B'));
  const css='flex:1;justify-content:center;font-size:12px;padding:8px 4px;min-width:'+(order.length>4?'72':'0')+'px';
  bar.innerHTML=order.map(g=>'<button class="btn'+(_colTab===g?' btn-p':'')+'" id="colTab'+g+'" onclick="colTab(\''+g+'\')" style="'+css+'">'+esc(colGName(g))+'</button>').join('')+'<button class="btn'+(_colTab==='arc'?' btn-p':'')+'" id="colTabArc" onclick="colTab(\'arc\')" style="'+css+'">الأرشيف</button>';
}
let _colTab = 'B', _colBusy = false, _colPopupTimer = null;

const _colDate = v => (typeof bbDmy==='function' ? bbDmy(v) : '');   // DD/MM/YYYY
async function _colRpc(fn,args){ const r=await db.rpc(fn,args||{}); if(r.error) throw r.error; return r.data; }
let _colSweepT=0;
async function colForms(groups,limit){
  // شبكة أمان: أي قنينة سُجّلت اليوم وبقيت بلا استمارة تُلحق بها قبل عرض القائمة (مرة كل دقيقة كحد أقصى)
  if(Date.now()-_colSweepT>60000){ _colSweepT=Date.now(); try{ await db.rpc('assign_orphan_donations'); }catch(e){} }
  return await _colRpc('forms_recent',{p_groups:groups,p_limit:limit||60}) || []; }
async function colMembers(ids){
  if(!ids.length) return {};
  const rows = await _colRpc('form_members',{p_forms:ids}) || [], by = {};
  rows.forEach(m=>{ (by[m.form_id]=by[m.form_id]||[]).push(m); });
  return by;
}

// ── الاستمارات المحلية (بدون نت): تُدمج مع استمارات السيرفر بالعرض والطباعة (الحالة بـ bbofLoad في index.html) ──
function colOffFind(id){
  if(!id || typeof bbofLoad!=='function') return null;
  return bbofLoad().forms.find(x=>('lf:'+x.lid)===id || (x.server_id && x.server_id===id && (x.printed_at||x.waiting_print_at||x.members.some(m=>!m.synced)))) || null;
}
async function _colLocalStatus(ids){   // حالة سجلات محلية (رفض طبي...) من النسخة المحلية
  const out={}; if(!ids.length || !window.bbm) return out;
  try{
    const r=await bbm.runQuery('blood_donations',[['select',['id,is_deleted,exit_reason']],['in',['id',ids]]]);
    ((r&&r.data)||[]).forEach(x=>{ out[x.id]=x; });
  }catch(e){}
  return out;
}
async function colOffMembers(lf){
  let base=lf.base||[];
  if(IS_ONLINE && lf.server_id){ try{ const by=await colMembers([lf.server_id]); if((by[lf.server_id]||[]).length) base=by[lf.server_id]; }catch(e){} }
  const mine=lf.members.filter(m=>!m.synced || !(IS_ONLINE && lf.server_id));
  const st=await _colLocalStatus(mine.map(m=>m.did));
  const loc=mine.map(m=>({id:m.did,form_id:lf.server_id||('lf:'+lf.lid),full_name:m.full_name,bottle_number:m.bottle_number,bottle_type:m.bottle_type,hospital_name:m.hospital_name,patient_name:m.patient_name,
    exit_reason:(st[m.did]&&st[m.did].exit_reason)||null}));
  return base.concat(loc);
}
// دمج الاستمارات المحلية بقائمة السيرفر: يرجع نسخة جديدة من (forms, by)
function colOverlay(forms, by, groups){
  const s=bbofLoad(), out=forms.map(f=>Object.assign({},f)), b=Object.assign({},by||{});
  s.forms.filter(lf=>groups.includes(lf.group)).forEach(lf=>{
    const unsynced=lf.members.filter(m=>!m.synced);
    const flags={status:lf.status,printed_at:lf.printed_at||null,waiting_print_at:lf.waiting_print_at||null,last_name_at:lf.last_name_at,__off:true};
    let f=out.find(x=>x.id===(lf.server_id||('lf:'+lf.lid)));
    const loc=unsynced.map(m=>({id:m.did,form_id:lf.server_id||('lf:'+lf.lid),full_name:m.full_name,bottle_number:m.bottle_number,bottle_type:m.bottle_type,hospital_name:m.hospital_name,patient_name:m.patient_name,exit_reason:null}));
    if(f){
      const have=(b[f.id]&&b[f.id].length)?b[f.id]:(lf.base||[]), seen=new Set(have.map(x=>x.id));
      Object.assign(f,flags); b[f.id]=have.concat(loc.filter(x=>!seen.has(x.id))); f.names_count=b[f.id].length;
    } else {
      f=Object.assign({id:lf.server_id||('lf:'+lf.lid),form_no:lf.form_no,form_group:lf.group},flags);
      b[f.id]=(lf.base||[]).concat(loc); f.names_count=b[f.id].length; out.push(f);
    }
  });
  return {forms:out,by:b};
}
function _colMetaFor(rows, formNo, dateStr){
  const bags = [...new Set(rows.map(r=>r.bagType).filter(Boolean))].join(' / ');
  const d = new Date();
  return { batch: '', formNo: formNo!=null ? String(formNo) : '', date: dateStr || (d.getFullYear()+'/'+String(d.getMonth()+1).padStart(2,'0')+'/'+String(d.getDate()).padStart(2,'0')), bagTypes: bags };
}
function _colRow(x){
  // لا نملأ نتائج الفحوصات: الاستمارة تُعبّأ يدوياً بعد الفحص
  const nm = x.full_name!=null ? x.full_name : (x.donors&&x.donors.full_name)||'';
  return { donorName: bbTa(nm||''), donorNo: x.bottle_number!=null?String(x.bottle_number):'', bagType: x.bottle_type||'', hospitalName: bbTa(x.hospital_name||''), patientName: bbTa(x.patient_name||'') };
}

async function colPrintRows(items, formNo, dateStr){
  if(window.nativePrint && !window.nativePrint.supportsForm){ toast('نسخة برنامج الكمبيوتر قديمة — أعد تشغيل Install-BloodBank.bat لتفعيل طباعة الاستمارة A4','error',8000); return false; }
  await loadOneScript('collection-template.js');
  const rows = items.map(_colRow), meta = _colMetaFor(rows, formNo, dateStr);
  if(isIOSDevice()){
    const blob = await collectionToPdfBlob(rows, meta);
    await shareOrDownloadFile(blob, 'collection-form-'+formNo+'.pdf');
    return true;
  }
  printHtmlDocument(buildCollectionHtml(rows, meta), { kind:'form' });
  return true;
}

// اطبع استمارة (تُغلق وتُسجَّل مطبوعة). المرفوض طبياً يبقى بالاستمارة ويُحسب ضمن العشرة.
async function colPrintForm(formId, formNo, dateStr, alreadyPrinted){
  if(_colBusy) return; _colBusy = true;
  try{
    const lf = colOffFind(formId);
    load(true);
    let items;
    if(lf) items = (await colOffMembers(lf));
    else { const by = await colMembers([formId]); items = (by[formId]||[]); }
    load(false);
    if(!items.length){ toast('لا توجد أسماء بهذه الاستمارة','info'); return; }
    const ok = await colPrintRows(items, lf?lf.form_no:formNo, dateStr);
    if(ok && !alreadyPrinted){
      if(lf){
        const s=bbofLoad(), x=s.forms.find(y=>y.lid===lf.lid);
        if(x){ const _was=!!(x.printed_at||x.waiting_print_at); x.printed_at=new Date().toISOString(); x.waiting_print_at=null; if(x.status==='open') x.status='closed'; if(!_was){ try{ bbofApplyCut(x); }catch(e){} } bbofSave(s); }
        if(lf.guessed) toast('⚠️ رقم الاستمارة '+(lf.form_no!=null?lf.form_no:'—')+' مؤقت (طُبعت بدون نت) — يُؤكَّد عند عودة الإنترنت','warning',7000);
        if(IS_ONLINE){ try{ await bbofFinalize(); }catch(e){} }
      } else await _colRpc('form_set_state',{p_form:formId,p_action:'printed'});
    }
    try{ await colRender(); }catch(e){}
    try{ refreshExpiryNotifications(); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',6000); }
  finally{ _colBusy = false; }
}
// معاينة الاستمارة قبل الطباعة (لا تغيّر حالتها)
async function colPreviewForm(formId, formNo, dateStr, printed){
  try{
    load(true);
    const _lf = colOffFind(formId);
    let items;
    if(_lf){ items=(await colOffMembers(_lf)); formNo=_lf.form_no; }
    else { const by = await colMembers([formId]); items = (by[formId]||[]); }
    await loadOneScript('collection-template.js');
    load(false);
    if(!items.length){ toast('لا توجد أسماء بهذه الاستمارة','info'); return; }
    const rows = items.map(_colRow), meta = _colMetaFor(rows, formNo, dateStr);
    const html = buildCollectionHtml(rows, meta).replace('setTimeout(printCollectionForm,350)','void 0'); // معاينة فقط: بدون طباعة تلقائية
    let ov = document.getElementById('colPrevOv'); if(ov) ov.remove();
    ov = document.createElement('div'); ov.id='colPrevOv';
    ov.style.cssText='position:fixed;inset:0;z-index:99999;background:rgba(0,0,0,.75);display:flex;flex-direction:column;padding:10px;gap:8px';
    ov.innerHTML='<div style="display:flex;gap:8px"><button class="btn btn-p" id="colPrevPrint" style="flex:1;justify-content:center">🖨️ طباعة</button><button class="btn" id="colPrevClose" style="flex:1;justify-content:center">إغلاق</button></div><iframe id="colPrevFrame" style="flex:1;width:100%;border:0;background:#fff;border-radius:8px"></iframe>';
    document.body.appendChild(ov);
    document.getElementById('colPrevFrame').srcdoc = html;
    document.getElementById('colPrevClose').onclick=()=>ov.remove();
    document.getElementById('colPrevPrint').onclick=()=>{ ov.remove(); colPrintForm(formId, formNo, dateStr, !!printed); };
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',5000); }
}
async function colMoveWaiting(formId){
  try{
    const _lf=colOffFind(formId);
    if(_lf){ const st=bbofLoad(), x=st.forms.find(y=>y.lid===_lf.lid); if(x){ const _was=!!(x.printed_at||x.waiting_print_at); x.waiting_print_at=new Date().toISOString(); if(x.status==='open') x.status='closed'; if(!_was){ try{ bbofApplyCut(x); }catch(e){} } bbofSave(st); } if(IS_ONLINE){ try{ await bbofFinalize(); }catch(e){} } }
    else await _colRpc('form_set_state',{p_form:formId,p_action:'waiting'});
    toast('⏳ نُقلت الاستمارة للانتظار — تجدها بالأرشيف وسيصلك تنبيه','success',4000);
    try{ refreshExpiryNotifications(); }catch(e){}
    G('collectionModal').classList.remove('on');
    await colRender();
  }catch(e){ toast('خطأ: '+(e.message||e),'error',5000); }
}

// استمارة فارغة (10 صفوف) للمعاينة أو للتعبئة اليدوية — لا تمس أي اسم
async function colPrintBlank(){
  try{
    if(window.nativePrint && !window.nativePrint.supportsForm){ toast('نسخة برنامج الكمبيوتر قديمة — أعد تشغيل Install-BloodBank.bat','error',8000); return; }
    await loadOneScript('collection-template.js');
    const meta=_colMetaFor([], null);
    if(isIOSDevice()){ await shareOrDownloadFile(await collectionToPdfBlob([],meta),'collection-form-blank.pdf'); return; }
    printHtmlDocument(buildCollectionHtml([],meta),{kind:'form'});
  }catch(e){ toast('خطأ: '+e.message,'error'); }
}

// تعديل اسم/تفاصيل متبرع من داخل الاستمارة (نفس شاشة تعديل المتبرعين). بعد الحفظ تُحدَّث الاستمارة تلقائياً (راجع saveDonorEdit).
let _colEditBusy=false;
async function colEditMember(donationId){
  if(_colEditBusy) return; _colEditBusy=true;
  try{
    if(!donationId){ toast('تعذّر تحديد السجل','error'); return; }
    if(String(donationId).startsWith('local-')){ toast('هذا الاسم لم يصل للسيرفر بعد — يُعدَّل بعد المزامنة','warning'); return; }
    await openEditDonation(donationId,{edit:true});
  }catch(e){ toast('تعذّر فتح التعديل: '+(e.message||e),'error',5000); }
  finally{ _colEditBusy=false; }
}

// فلتر الأرشيف: افتراضياً اليوم فقط؛ يمكن اختيار من/إلى لعرض أيام أو أشهر سابقة
const _colLocalDay = v => { if(!v) return ''; const d=new Date(v); if(isNaN(d)) return String(v).slice(0,10); const z=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate()); };
// فاصل يومي: «استمارات يوم DD/MM/YYYY» + خط، ثم استمارات ذلك اليوم (الأحدث أولاً)
const _colDayOf = f => _colLocalDay(f.last_name_at||f.printed_at||f.waiting_print_at||f.created_at||'');
function _colDayHdr(day,n){
  const p=String(day||'').split('-'); const t=p.length===3?(p[2]+'/'+p[1]+'/'+p[0]):'بدون تاريخ';
  return '<div style="display:flex;align-items:center;gap:8px;margin:16px 0 10px;padding-bottom:6px;border-bottom:2px solid #1E1B4B"><b style="font-size:15px;color:#1E1B4B">📅 استمارات '+t+'</b><span style="font-size:12px;color:#6B7280">'+n+'</span></div>';
}
function _colGroupByDay(forms, render){
  const m=new Map(); forms.forEach(f=>{ const d=_colDayOf(f); (m.get(d)||m.set(d,[]).get(d)).push(f); });
  const days=[...m.keys()].sort((a,b)=>String(b).localeCompare(String(a)));
  const ORD=Object.assign({R:0,T:1,B:2,A:3},...bbFormGroupIds().filter(x=>!'RTBA'.includes(x)).map((x,i)=>({[x]:4+i})));
  return days.map(d=>{ const fs=m.get(d).sort((a,b)=>((ORD[a.form_group]??9)-(ORD[b.form_group]??9))||((+b.form_no||0)-(+a.form_no||0)));
    const gs=[]; fs.forEach(f=>{ const l=gs[gs.length-1]; if(l&&l.g===f.form_group) l.f.push(f); else gs.push({g:f.form_group,f:[f]}); });
    return _colDayHdr(d,fs.length)+gs.map(x=>'<div style="margin:10px 0 6px;font-weight:800;color:#BE123C;font-size:14px">🩸 '+colGName(x.g)+' <span style="color:#6B7280;font-weight:600">· '+x.f.length+'</span></div>'+render(x.f)).join(''); });
}
let _colArcFrom='', _colArcTo='';
function colArcSet(){ _colArcFrom=G('colArcFrom').value; _colArcTo=G('colArcTo').value; colRender(); }
function colArcToday(){ _colArcFrom=_colArcTo=''; colRender(); }
function colTab(t){ _colTab = t; colRender(); }
async function openCollectionModal(t){ _colTab = t||'B'; G('collectionModal').classList.add('on'); await colRender(); }

// الاستمارات تظهر كسطور (التاريخ + الرقم + عدد الأسماء)؛ الضغط على السطر يفتح الأسماء وأزرار المعاينة والطباعة بداخله.
// الاستمارات المفتوحة بيد المستخدم تبقى مفتوحة بعد أي تحديث للقائمة (مثلاً بعد تعديل اسم).
const _colOpen = new Set();
function colToggle(id, isOpen){ if(isOpen) _colOpen.add(id); else _colOpen.delete(id); }
// طباعة سجل واحد من داخل الاستمارة: نفس نافذة خيارات الطباعة الأربعة (كارت/ملصق/كلاهما/ملصق بدون نفاذ)
const _colMem = new Map();
function colPrintMember(id){
  const m=_colMem.get(String(id)); if(!m){ toast('تعذّر تحديد السجل','error'); return; }
  if(typeof printDonorFromList!=='function'||typeof storeDonorForPrint!=='function'){ toast('تعذّر فتح الطباعة','error'); return; }
  printDonorFromList(storeDonorForPrint(Object.assign({},m,{id:m.id,donor_name:m.full_name,bottle_number:m.bottle_number,bottle_type:m.bottle_type})));
}
function _colRangeTxt(ms){
  const n=(ms||[]).map(m=>parseInt(m&&m.bottle_number)).filter(x=>x>0); if(!n.length) return '';
  const lo=Math.min(...n), hi=Math.max(...n); return lo===hi?('رقم '+lo):('من '+lo+' إلى '+hi);
}
function _colFormBlock(f, members, mode){
  members.forEach(m=>{ if(m&&m.id) _colMem.set(String(m.id),m); });
  const act = members;
  const names = members.map((m,i)=>`<div style="display:flex;align-items:center;gap:8px;padding:6px 10px;border-bottom:1px solid #F3F4F6;font-size:14px"><b style="width:22px">${i+1}</b><span style="flex:1;${m.exit_reason==='medical_reject'?'color:#B91C1C':''}">${esc(bbTa(m.full_name||''))}</span><span style="color:#6B7280">${esc(m.bottle_type||'')} ${esc(m.bottle_number||'')}</span>${m.exit_reason==='medical_reject'?'<span style="color:#B91C1C;font-size:12px;font-weight:700">⛔ قنينة تالفة أثناء السحب</span>':''}${(m.id && !String(m.id).startsWith('local-') && !m.is_deleted && m.exit_reason!=='medical_reject')?`<button class="ibtn" title="طباعة (كارت / ملصق)" onclick="colPrintMember('${esc(m.id)}')" style="color:#0F766E;flex-shrink:0"><i class="ti ti-printer"></i></button>`:''}${(m.id && !m.is_deleted && m.exit_reason!=='medical_reject')?`<button class="ibtn" title="تعديل الاسم / التفاصيل" onclick="colEditMember('${esc(m.id)}')" style="color:#BE123C;flex-shrink:0"><i class="ti ti-edit"></i></button>`:''}</div>`).join('');
  const dt = _colDate(f.last_name_at);
  const full = f.status==='closed';
  const pill = f.printed_at ? '<span style="background:#DBEAFE;color:#1E40AF;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:700">مطبوعة</span>' : (f.waiting_print_at ? '<span style="background:#FEF3C7;color:#92400E;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:700">بانتظار الطباعة</span>' : f.status==='open' ? '<span style="background:#DCFCE7;color:#166534;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:700">مفتوحة</span>' : '<span style="background:#FEF3C7;color:#92400E;border-radius:10px;padding:1px 8px;font-size:12px;font-weight:700">مكتملة</span>');
  const head = `<summary style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:8px;padding:12px 12px;list-style:none"><span style="display:flex;flex-direction:column;gap:3px"><span style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="font-size:16px">استمارة رقم (${f.form_no})</b>${_colRangeTxt(members)?'<span style="font-size:14px;font-weight:700;color:#374151">'+_colRangeTxt(members)+'</span>':''}${pill}</span><span style="color:#9CA3AF;font-size:11.5px">${esc(dt||'—')}</span></span><span style="font-size:13.5px;color:#374151;font-weight:700">${members.length} ${members.length===1?'اسم':'أسماء'} <span style="color:#9CA3AF">▾</span></span></summary>`;
  const args = `'${f.id}',${f.form_no},'${dt}',${f.printed_at?'true':'false'}`;
  const btns = `<div style="display:flex;gap:6px;margin-top:8px"><button class="btn" style="flex:1;justify-content:center" ${act.length?'':'disabled'} onclick="colPreviewForm('${f.id}',${f.form_no},'${dt}',${f.printed_at?'true':'false'})">👁 معاينة</button><button class="btn btn-p" style="flex:1;justify-content:center" ${act.length?'':'disabled'} onclick="colPrintForm(${args})">🖨️ طباعة (${act.length})</button>`
    + (mode==='print' && !f.printed_at && !f.waiting_print_at ? `<button class="btn" style="flex:1;justify-content:center" onclick="colMoveWaiting('${f.id}')">⏳ نقل للانتظار</button>` : '') + `</div>`;
  return `<details ${_colOpen.has(f.id)?'open':''} ontoggle="colToggle('${f.id}',this.open)" style="border:1px solid ${full?'#FDE68A':'#E5E7EB'};border-radius:10px;margin-bottom:10px;background:#fff">${head}<div style="padding:0 10px 10px"><div style="max-height:30vh;overflow:auto;border:1px solid #F3F4F6;border-radius:8px">${names||'<div style="padding:10px;color:#6B7280;text-align:center">لا توجد أسماء</div>'}</div>${btns}</div></details>`;
}

async function colRender(){
  const box = G('colBody'); if(!box) return;
  colTabsRender();
  box.innerHTML = '<div style="text-align:center;padding:20px;color:#6B7280">جاري التحميل...</div>';
  try{
    if(bbFormGroupIds().includes(_colTab)){
      const g=_colTab, _pred=f=>f.status==='open' || (f.status==='closed' && !f.printed_at && !f.waiting_print_at);
      let _raw=[]; try{ _raw=await colForms([g],30); }catch(e){ if(IS_ONLINE && !bbofHasPending()) throw e; }
      let forms=_raw.filter(_pred), by={};
      try{ by=await colMembers(forms.map(f=>f.id)); }catch(e){ if(IS_ONLINE && !bbofHasPending()) throw e; }
      { const o=colOverlay(forms,by,[g]); forms=o.forms.filter(_pred); by=o.by; }
      forms.sort((a,b)=>(+b.form_no||0)-(+a.form_no||0));
      let h = `<div style="font-size:13px;color:#374151;margin-bottom:8px">استمارة <b>${esc(colGName(g))}</b>: تُفتح تلقائياً مع أول متبرع، وتغطي أرقام عشرة تنتهي بصفر (1 إلى 10). «ريفيوس» و«تريما»: تُقفل عند الصفر أو عند أمر الطباعة ولا يدخلها اسم جديد، وتبدأ استمارة جديدة بعد آخر رقم. «بقية الأنواع»: تبقى تمتلئ حتى لو طُبعت ناقصة. أي قنينة يرجع رقمها تدخل استمارتها حتى لو مقفلة وتعود للطباعة.</div>`;
      h += forms.length ? _colGroupByDay(forms,fs=>fs.map(f=>_colFormBlock(f,by[f.id]||[],'print')).join('')).join('') : '<div style="text-align:center;padding:18px;color:#6B7280">لا توجد استمارة مفتوحة — تُفتح عند تسجيل أول متبرع</div>';
      h += `<button class="btn" onclick="colPrintBlank()" style="width:100%;justify-content:center;margin-top:4px">📄 طباعة استمارة فارغة (معاينة)</button>`;
      box.innerHTML = h;
    } else {
      const _td=_colLocalDay(new Date()), _f=_colArcFrom||_colArcTo||_td, _t=_colArcTo||_colArcFrom||_td;
      const _from=_f<=_t?_f:_t, _to=_f<=_t?_t:_f, _isToday=(_from===_td && _to===_td);
      let forms=[]; try{ forms = await colForms(bbFormGroupIds().concat(['A']),_isToday?80:1000); }catch(e){ if(IS_ONLINE && !bbofHasPending()) throw e; }
      forms = colOverlay(forms,{},bbFormGroupIds()).forms;
      const waiting = forms.filter(f=>f.waiting_print_at && !f.printed_at), printed = forms.filter(f=>{ if(!f.printed_at) return false; const d=_colLocalDay(f.last_name_at||f.printed_at); return d>=_from && d<=_to; });
      // الأرشيف: كل استمارة تُفتح كالمفتوحة — الأسماء + تعديل اسم + معاينة + طباعة/إعادة طباعة (v144)
      const shown=waiting.concat(printed.slice(0,40)), srv=shown.filter(f=>!colOffFind(f.id)).map(f=>f.id);
      let by={}; try{ by = await colMembers(srv); }catch(e){}
      const blk = async f=>{ let ms; const lf=colOffFind(f.id); if(lf){ try{ ms=await colOffMembers(lf); }catch(e){ ms=[]; } } else ms=by[f.id]||[]; return _colFormBlock(f,ms,'arc'); };
      let h = `<div style="display:flex;gap:8px;align-items:end;flex-wrap:wrap;margin-bottom:10px;direction:rtl">
        <label style="font-size:12.5px;color:#374151">من<br><input type="date" id="colArcFrom" value="${_from}" max="${_td}" style="padding:6px"></label>
        <label style="font-size:12.5px;color:#374151">إلى<br><input type="date" id="colArcTo" value="${_to}" max="${_td}" style="padding:6px"></label>
        <button class="btn btn-p" onclick="colArcSet()" style="padding:8px 14px">عرض</button>
        <button class="btn" onclick="colArcToday()" style="padding:8px 14px">اليوم</button></div>
        <div style="font-size:12.5px;color:#6B7280;margin-bottom:8px">${_isToday?'يُعرض أرشيف اليوم فقط — اختر تاريخاً لعرض الأيام السابقة':'الفترة: '+_colDate(_from)+' — '+_colDate(_to)}</div>`;
      if(waiting.length){ const _bw=new Map(await Promise.all(waiting.map(async f=>[f.id,await blk(f)])));
        h += `<div style="font-weight:700;color:#B45309;margin-bottom:6px">⏳ بانتظار الطباعة (${waiting.length})</div>`+_colGroupByDay(waiting,fs=>fs.map(f=>_bw.get(f.id)).join('')).join(''); }
      if(printed.length){
        { const _pr=printed.slice(0,40), _bl=new Map(await Promise.all(_pr.map(async f=>[f.id,await blk(f)])));
          h += `<div style="font-weight:700;margin:6px 0">المطبوعة</div>`+_colGroupByDay(_pr,fs=>fs.map(f=>_bl.get(f.id)).join('')).join(''); }
        if(printed.length>40) h += `<div style="text-align:center;color:#6B7280;font-size:13px;padding:6px">يظهر آخر 40 استمارة مطبوعة — ضيّق الفترة لرؤية الباقي</div>`;
      } else if(!waiting.length) h += '<div style="text-align:center;padding:18px;color:#6B7280">لا توجد استمارات بالأرشيف بعد</div>';
      box.innerHTML = h;
    }
  }catch(e){ box.innerHTML = '<div style="color:#B91C1C;padding:14px;font-size:13px">تعذر التحميل: '+esc(e.message||String(e))+'</div>'; }
}

// بعد اكتمال 10 أسماء: تظهر نافذة الطباعة بعد انتهاء طباعة بطاقة الاسم وملصقاته (إغلاق نافذة الطباعة) + 5 ثوانٍ.
function colSchedulePopup(info, group){
  if(!info || !info.closed) return;
  clearTimeout(_colPopupTimer);
  const tick = ()=>{
    if(G('rcPrintModal') && G('rcPrintModal').classList.contains('on')){ _colPopupTimer = setTimeout(tick,1000); return; }
    _colPopupTimer = setTimeout(()=>{
      toast('✅ اكتملت الاستمارة — استمارة #'+info.form_no+' جاهزة للطباعة','success',4000);
      openCollectionModal(group||'B');
    }, 5000);
  };
  tick();
}
