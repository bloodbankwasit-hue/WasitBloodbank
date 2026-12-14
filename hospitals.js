// ================================================================
// إدارة المستشفيات (الإعدادات → المستشفيات) — للمدير فقط.
//  • إضافة مستشفى جديد.
//  • تعديل اسم مستشفى: يُحدَّث الاسم القديم بكل السجلات (قنائن، تجهيز، كتب بكتاب، الرصيد القديم) وقائمة الإعدادات
//    بعملية واحدة على الخادم (RPC hospital_rename) فيتبعه الأرشيف والإحصائيات.
//  • حذف: يُزال المستشفى من قوائم الاختيار فقط؛ سجلاته القديمة وأرشيفه تبقى كما هي، ويمكن استرجاعه.
// القائمة المصدر: app_settings (مفتاح hospitals) ويُطبَّقها hospApply بـ index.html على كل الشاشات.
// كل العمليات تحتاج اتصالاً (تغيير مشترك بين كل الأجهزة).
// ================================================================
let _hmEdit = -1;        // فهرس الصف قيد التعديل
let _hmBusy = false;

function hmNorm(s){ return String(s==null?'':s).trim().replace(/\s+/g,' '); }
function hmOnline(){
  if(navigator.onLine===false || (typeof IS_ONLINE!=='undefined' && IS_ONLINE===false)){ toast('⛔ إدارة المستشفيات تحتاج اتصالاً بالإنترنت (التغيير مشترك بين كل الأجهزة)','error',6000); return false; }
  return true;
}

function hospMgrOpen(){
  _hmEdit=-1;
  let ov=G('hospMgrModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='hospMgrModal'; ov.style.zIndex=9000;
  ov.innerHTML=`<style>
    #hospMgrModal .hm-row{display:flex;align-items:center;gap:8px;padding:9px 6px;border-bottom:1px solid #F1F5F9}
    #hospMgrModal .hm-name{flex:1;font-weight:700;font-size:17px;min-width:0;word-break:break-word}
    #hospMgrModal .hm-row input{flex:1;font-size:17px;padding:8px 10px;min-width:0}
    #hospMgrModal .hm-off .hm-name{color:#94A3B8;font-weight:600}
    #hospMgrModal .ibtn{width:40px;height:40px;flex:none}
  </style>
  <div class="modal" style="width:min(620px,96vw);max-height:92vh"><div class="modal-title"><i class="ti ti-building-hospital"></i> المستشفيات</div>
    <div class="modal-body">
      <div style="font-size:14px;color:#6B7280;margin-bottom:10px">القائمة التي تظهر باختيار المستشفى في الاستقبال والتجهيز والأرشيف. <b>تعديل الاسم</b> يُحدَّث في كل السجلات القديمة والأرشيف. <b>الحذف</b> يُخفي المستشفى من القوائم فقط ولا يمس أي سجل قديم.</div>
      <div style="display:flex;gap:8px;margin-bottom:10px"><input type="text" id="hm-new" placeholder="اسم مستشفى جديد" style="flex:1;font-size:17px;padding:8px 10px" onkeydown="if(event.key==='Enter')hospMgrAdd()"><button class="btn btn-p" onclick="hospMgrAdd()"><i class="ti ti-plus"></i> إضافة</button></div>
      <div id="hm-list"></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="G('hospMgrModal').remove()"><i class="ti ti-x"></i> إغلاق</button></div>
  </div>`;
  document.body.appendChild(ov);
  hmRender();
  // أحدث نسخة من الخادم
  hospLoad().then(hmRender);
}

function hmRender(){
  const host=G('hm-list'); if(!host) return;
  const L=hospList();
  const on=L.map((x,i)=>({x,i})).filter(o=>o.x.on), off=L.map((x,i)=>({x,i})).filter(o=>!o.x.on);
  const row=(o)=>{
    const {x,i}=o;
    if(i===_hmEdit) return `<div class="hm-row"><input type="text" id="hm-edit" value="${esc(x.name)}" onkeydown="if(event.key==='Enter')hospMgrSaveEdit(${i});if(event.key==='Escape')hospMgrCancel()"><button class="ibtn" style="color:#166534" onclick="hospMgrSaveEdit(${i})" title="حفظ"><i class="ti ti-check"></i></button><button class="ibtn" onclick="hospMgrCancel()" title="إلغاء"><i class="ti ti-x"></i></button></div>`;
    return `<div class="hm-row ${x.on?'':'hm-off'}"><div class="hm-name">${esc(x.name)}</div>`+(x.on
      ? `<button class="ibtn" style="color:#B45309" onclick="hospMgrStartEdit(${i})" title="تعديل الاسم"><i class="ti ti-pencil"></i></button><button class="ibtn" style="color:#B91C1C" onclick="hospMgrHide(${i})" title="حذف من القوائم"><i class="ti ti-trash"></i></button>`
      : `<button class="btn" onclick="hospMgrRestore(${i})"><i class="ti ti-arrow-back-up"></i> استرجاع</button>`)+`</div>`;
  };
  host.innerHTML=(on.length?on.map(row).join(''):'<div class="empty"><p>لا توجد مستشفيات فعّالة</p></div>')
    +(off.length?`<div style="font-weight:800;color:#64748B;margin:16px 0 4px">المحذوفة من القوائم (سجلاتها القديمة محفوظة)</div>`+off.map(row).join(''):'');
  if(_hmEdit>=0){ const e=G('hm-edit'); if(e){ e.focus(); e.select(); } }
}

// حفظ القائمة على الخادم ثم تطبيقها محلياً وفي كل الشاشات المفتوحة
async function hmSaveList(items, extra){
  const clean=hospClean(items);
  const {error}=await db.from('app_settings').upsert({key:'hospitals',value:clean,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'});
  if(error) throw error;
  hospApply(clean); try{ localStorage.setItem('bb_hosp_cfg',JSON.stringify(HOSP_CFG)); }catch(e){}
  try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'app_settings',record_id:null,new_values:Object.assign({hospitals:clean.length},extra||{})}); }catch(e){}
}

async function hmGuard(fn){
  if(_hmBusy) return; if(!hmOnline()) return;
  _hmBusy=true; load(true);
  try{ await fn(); }
  catch(e){ toast('⛔ '+(e.message||e)+(/app_settings|relation|does not exist|hospital_rename/i.test(e.message||'')?' — شغّل SQL المستشفيات في Supabase':''),'error',9000); }
  finally{ _hmBusy=false; load(false); hmRender(); }
}

function hmExists(name, exceptIdx){ const n=hmNorm(name); return hospList().findIndex((x,i)=>i!==exceptIdx && x.name===n); }

async function hospMgrAdd(){
  const inp=G('hm-new'); const n=hmNorm(inp?.value);
  if(!n){ toast('اكتب اسم المستشفى','error'); inp&&inp.focus(); return; }
  if(n==='أخرى'){ toast('هذا الاسم محجوز','error'); return; }
  const ex=hmExists(n,-1);
  if(ex>=0){ toast(hospList()[ex].on ? '⚠️ المستشفى موجود أصلاً بالقائمة' : '⚠️ المستشفى موجود ضمن المحذوفة — اضغط «استرجاع»','warning',6000); return; }
  await hmGuard(async()=>{
    await hmSaveList(hospList().concat([{name:n,on:true}]),{added:n});
    if(inp) inp.value='';
    toast('✅ أُضيف «'+n+'» — يظهر بكل الشاشات','success');
  });
}

function hospMgrStartEdit(i){ _hmEdit=i; hmRender(); }
function hospMgrCancel(){ _hmEdit=-1; hmRender(); }

async function hospMgrSaveEdit(i){
  const L=hospList(), old=L[i]&&L[i].name, n=hmNorm(G('hm-edit')?.value);
  if(!old) return;
  if(!n){ toast('الاسم فارغ','error'); return; }
  if(n==='أخرى'){ toast('هذا الاسم محجوز','error'); return; }
  if(n===old){ _hmEdit=-1; hmRender(); return; }
  if(hmExists(n,i)>=0){ toast('⚠️ يوجد مستشفى بنفس الاسم بالقائمة','warning',6000); return; }
  if(!hmOnline()) return;
  if(!(await bbConfirm('تغيير الاسم من:\n«'+old+'»\nإلى:\n«'+n+'»\n\nسيُحدَّث في كل السجلات القديمة (القناني، التجهيز، الكتب، الرصيد القديم) وفي الأرشيف والإحصائيات. متابعة؟'))) return;
  await hmGuard(async()=>{
    const items=L.map((x,k)=>k===i?{name:n,on:x.on}:x);
    const r=await db.rpc('hospital_rename',{p_old:old,p_new:n,p_items:hospClean(items)});
    if(r.error) throw r.error;
    if(r._queued) throw new Error('لم يصل الطلب للخادم (لا اتصال) — أعد المحاولة عند توفر الاتصال');
    hospApply(items); try{ localStorage.setItem('bb_hosp_cfg',JSON.stringify(HOSP_CFG)); }catch(e){}
    const d=r.data||{}; const tot=(d.donations_hospital||0)+(d.donations_dispatch||0)+(d.book_records||0)+(d.opening||0);
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'app_settings',record_id:null,old_values:{hospital:old},new_values:{hospital:n,updated_rows:d}}); }catch(e){}
    _hmEdit=-1;
    toast('✅ تم تعديل الاسم وتحديث '+tot+' سجل'+(tot?' (القناني: '+((d.donations_hospital||0)+(d.donations_dispatch||0))+'، الكتب: '+(d.book_records||0)+'، الرصيد القديم: '+(d.opening||0)+')':''),'success',8000);
  });
}

async function hospMgrHide(i){
  const x=hospList()[i]; if(!x) return;
  if(!hmOnline()) return;
  if(!(await bbConfirm('حذف «'+x.name+'» من قوائم الاختيار؟\n\nسجلاته القديمة وأرشيفه تبقى كما هي، ويمكنك استرجاعه لاحقاً.'))) return;
  await hmGuard(async()=>{
    await hmSaveList(hospList().map((y,k)=>k===i?{name:y.name,on:false}:y),{hidden:x.name});
    toast('✅ حُذف «'+x.name+'» من القوائم (سجلاته محفوظة)','success');
  });
}

async function hospMgrRestore(i){
  const x=hospList()[i]; if(!x) return;
  await hmGuard(async()=>{
    await hmSaveList(hospList().map((y,k)=>k===i?{name:y.name,on:true}:y),{restored:x.name});
    toast('✅ أُعيد «'+x.name+'» للقوائم','success');
  });
}
