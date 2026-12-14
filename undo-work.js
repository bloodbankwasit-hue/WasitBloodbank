// ================================================================
// إلغاء عمل الوحدة من الأرشيف (الفيروسات / التصنيف) — يرجع القنينة «بلا نتيجة» كأنها لم تُعمل،
// فتعود الاستمارة تلقائياً لقائمة العمل (حالة الاستمارة تُحسب من حالة قناني أسمائها).
// القواعد (كلها تُفحص قبل أي كتابة؛ إن فشل فحص واحد لا يُكتب شيء):
//  • يحتاج اتصالاً (القرار يعتمد على حالة الخادم الفعلية).
//  • ممنوع لو أي وحدة من نفس السحبة مجهّزة، أو مدموجة بصفيحات ريفيوس مجمّعة، أو أُتلفت بمحضر رسمي.
//  • وحدات المخزن المؤقت/الرصيد تعود لـ«بانتظار الفحص/التصنيف» (pending_lab) لأن العمل لم يعد مكتملاً.
//  • الفيروسات: إلغاء نتيجة موجبة يرفع منع المتبرع الدائم (إن لم تكن عنده إصابة أخرى) — كما يفعل «تعديل النتيجة».
//  • الفيروسات: تُرجَع حصة المواد «التلقائية» (فحص واحد لكل مادة) لأن الفحص سيُعاد.
//  • كل عملية تُسجَّل في سجل التدقيق بالقيم القديمة.
// ================================================================
const UW_KIND={
  virology:{unit:'virology', title:'الفيروسات', what:'نتيجة الفحص', perm:'virology',
    has:r=>!!r.serology_result, same:(r,m)=>r.serology_result===m.serology_result,
    fields:{serology_result:null,serology_type:null,serology_date:null},
    back:['pending_release','in_stock','rejected_positive'],
    cur:m=>m.serology_result==='Positive'?('إصابة: '+(m.serology_type||'')):'سالبة',
    edit:(m,nm,date)=>`openVirologyEdit('${m.id}','${sq(nm)}','${m.bottle_number||''}','${date||''}')`},
  classification:{unit:'classification', title:'التصنيف', what:'الفصيلة', perm:'classification',
    has:r=>!!r.blood_type, same:(r,m)=>r.blood_type===m.blood_type,
    fields:{blood_type:null,blood_type_date:null},
    back:['pending_release','in_stock'],
    cur:m=>m.blood_type||'',
    edit:(m,nm,date)=>`openClassificationModal('${m.id}','${sq(nm)}','${m.bottle_number||''}','${date||''}','${m.blood_type||''}')`}
};
UW_KIND.draw={unit:'draw', title:'السحب', what:'السحب', perm:'draw', custom:true,
  edit:(m,nm,date)=>`drawEditOpen('${m.id}','${sq(nm)}','${sq(m.donation_type||'')}','${m.bottle_number||''}','${sq(m.bottle_type||'')}','${m.status||''}','${m.exit_reason||''}')`,
  cur:m=>m.exit_reason==='medical_reject'?'لم يتم السحب (رفض طبي)':m.status==='damaged'?'قنينة تالفة':'تم السحب'};
UW_KIND.trima={...UW_KIND.draw, unit:'trima', perm:'trima'};
UW_KIND.sep={unit:'sep', title:'الفصل', what:'الفصل', perm:'separation', custom:true,
  edit:(m,nm)=>`sepEditOpen('${m.id}','${m.bottle_number||''}')`, cur:m=>'مفصولة'};
const _UW_COLS='id,donor_id,bottle_number,bottle_type,component_type,status,blood_type,serology_result,serology_type,destruction_report_id,pool_numbers,pooled_into,parent_donation_id,is_deleted,draw_date,expiry_date,damage_reason,damaged_date,bottle_note,exit_reason,donation_type,donors(full_name)';
function _uwCan(kind){ return UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission(UW_KIND[kind].perm)); }
function _uwOv(w){
  let o=G('uwOv'); if(o) o.remove();
  o=document.createElement('div'); o.className='overlay on'; o.id='uwOv'; o.style.zIndex=9800;
  o.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh;display:flex;flex-direction:column"><div class="modal-title" id="uwT"></div><div class="modal-body" id="uwB" style="overflow:auto"></div><div class="modal-foot" id="uwF"></div></div>`;
  document.body.appendChild(o); return o;
}
function uwClose(){ const o=G('uwOv'); if(o) o.remove(); }

// ── تخطيط (قراءة فقط): يرجع {plans, errors} ولا يكتب شيئاً ─────────────────────────────
async function uwPlan(kind, ids){
  if(UW_KIND[kind].custom) return uwPlanCustom(kind,ids);
  const K=UW_KIND[kind], plans=[], errors=[], seen=new Set();
  for(const id of ids){
    const{data:m,error:me}=await db.from('blood_donations').select(_UW_COLS).eq('id',id).single();
    if(me||!m){ errors.push('قنينة غير موجودة'); continue; }
    const tag='قنينة '+(m.bottle_number||'—')+(m.donors?.full_name?' — '+m.donors.full_name:'');
    const key=(m.donor_id||('r'+m.id))+'|'+(m.bottle_number||'');
    if(seen.has(key)) continue; seen.add(key);
    if(m.is_deleted){ errors.push(tag+': محذوفة'); continue; }
    if(!K.has(m)){ errors.push(tag+': لا توجد عليها '+K.what+' أصلاً'); continue; }
    // كل وحدات السحبة: نفس المتبرع+الرقم، ومكوّنات هذه القنينة
    const rows=new Map([[m.id,m]]);
    if(m.donor_id && m.bottle_number){
      const{data,error}=await db.from('blood_donations').select(_UW_COLS).eq('donor_id',m.donor_id).eq('bottle_number',m.bottle_number).eq('is_deleted',false);
      if(error) throw error; (data||[]).forEach(r=>rows.set(r.id,r));
    }
    { const{data,error}=await db.from('blood_donations').select(_UW_COLS).eq('parent_donation_id',m.id).eq('is_deleted',false);
      if(error) throw error; (data||[]).forEach(r=>rows.set(r.id,r)); }
    const all=[...rows.values()];
    if(all.some(r=>r.status==='dispatched')){ errors.push(tag+': هي أو أحد مكوّناتها مجهّزة — لا يمكن الإلغاء'); continue; }
    if(all.some(r=>Array.isArray(r.pool_numbers)?r.pool_numbers.length:!!r.pool_numbers)){ errors.push(tag+': مدموجة بصفيحات ريفيوس مجمّعة — لا يمكن الإلغاء'); continue; }
    if(all.some(r=>r.destruction_report_id)){ errors.push(tag+': أُتلفت بمحضر رسمي — لا يمكن الإلغاء'); continue; }
    const targets=all.filter(r=>K.has(r)&&K.same(r,m));
    const touch=targets.map(r=>({id:r.id, from:r.status, to:K.back.includes(r.status)?'pending_lab':r.status, old:{status:r.status,blood_type:r.blood_type,serology_result:r.serology_result,serology_type:r.serology_type}}));
    plans.push({id:m.id, tag, m, touch, desc:touch.length+' وحدة ستُمسح نتيجتها'+(touch.filter(t=>t.to!==t.from).length?' — منها <b style="color:#B45309">'+touch.filter(t=>t.to!==t.from).length+'</b> تعود من المخزن المؤقت/الرصيد إلى «بانتظار العمل»':''), moved:touch.filter(t=>t.to!==t.from).length, name:m.donors?.full_name||null});
  }
  return {plans, errors};
}

// ── تنفيذ ───────────────────────────────────────────────────────────────────────────────
async function uwExec(kind, plans, reason){
  if(UW_KIND[kind].custom) return uwExecCustom(kind,plans,reason);
  const K=UW_KIND[kind], done=[], failed=[];
  let reagents=[];
  if(kind==='virology'){ try{ const{data}=await db.from('lab_reagents').select('id').eq('is_active',true).eq('per_test',true); reagents=data||[]; }catch(e){} }
  let refundFail=false, rejNote=[];
  for(const p of plans){
    try{
      for(const t of p.touch){
        const upd={...K.fields}; if(t.to!==t.from) upd.status=t.to;
        let q=db.from('blood_donations').update(upd).eq('id',t.id).eq('status',t.from);
        let{data,error}=await q.select('id');
        if(error && /serology_date|blood_type_date/i.test(error.message||'')){
          delete upd.serology_date; delete upd.blood_type_date;
          ({data,error}=await db.from('blood_donations').update(upd).eq('id',t.id).eq('status',t.from).select('id'));
        }
        if(error) throw error;
        if(!data||data.length!==1) throw new Error('تغيّرت حالة القنينة أثناء العملية — أعد المحاولة');
      }
      if(kind==='virology'){
        // إرجاع حصة المواد (فحص واحد لكل مادة تلقائية) لأن القنينة ستُفحص من جديد
        for(const rg of reagents){
          try{ const r=await db.rpc('lab_reagent_add',{p_id:rg.id,p_n:1,p_note:'إرجاع — إلغاء نتيجة فحص قنينة '+(p.m.bottle_number||'')}); if(r.error) throw r.error; }catch(e){ refundFail=true; }
        }
        // نتيجة موجبة ملغاة: رفع المنع الدائم إن لم تبقَ عنده إصابة أخرى
        if(p.m.serology_result==='Positive' && p.name){
          const{data:others}=await db.from('blood_donations').select('id').eq('donor_id',p.m.donor_id).eq('serology_result','Positive').eq('is_deleted',false).limit(1);
          if(others&&others.length) rejNote.push(p.name+': بقي ممنوعاً (عنده إصابة أخرى)');
          else{ await db.from('rejected_donors').update({is_deleted:true}).eq('full_name',p.name).eq('rejection_type','دائم').eq('rejection_reason','إصابة: '+(p.m.serology_type||'')).eq('is_deleted',false); rejNote.push(p.name+': رُفع المنع'); }
        }
      }
      try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:p.id,
        old_values:{kind,rows:p.touch.map(t=>({id:t.id,...t.old}))},new_values:{note:'إلغاء '+K.what+' من الأرشيف وإرجاع القنينة للعمل',reason,rows:p.touch.length}}); }catch(e){}
      done.push(p);
    }catch(e){ failed.push(p.tag+': '+(e.message||e)); }
  }
  if(typeof cacheRejectedDonors==='function' && rejNote.length){ try{ await cacheRejectedDonors(); }catch(e){} }
  return {done, failed, refundFail, rejNote};
}

// ── الواجهة ─────────────────────────────────────────────────────────────────────────────
function _uwSummary(plans){
  return plans.map(p=>`<div style="border:1px solid #EEF2F6;border-radius:10px;padding:8px 10px;margin-bottom:6px"><b>${esc(p.tag)}</b><div style="font-size:13.5px;color:#6B7280">${p.desc}</div></div>`).join('');
}
async function _uwConfirm(kind, ids){
  const K=UW_KIND[kind];
  if(!IS_ONLINE){ toast('إلغاء النتيجة يحتاج اتصالاً بالإنترنت','error'); return; }
  if(!_uwCan(kind)){ toast('⛔ هذا الإجراء للمدير أو موظفي '+K.title,'error'); return; }
  try{ const q=await getPendingQueue(); if(q&&q.length){ toast('⛔ توجد '+q.length+' عملية معلّقة لم تُرسل بعد — انتظر اكتمال المزامنة ثم أعد المحاولة','error',8000); return; } }catch(e){}
  uwClose(); _uwOv(); G('uwT').innerHTML='<i class="ti ti-arrow-back-up"></i> إلغاء '+K.what;
  G('uwB').innerHTML='<div class="empty"><p>جاري الفحص...</p></div>'; G('uwF').innerHTML='<button class="btn" onclick="uwClose()">إغلاق</button>';
  let pl; try{ pl=await uwPlan(kind,ids); }catch(e){ G('uwB').innerHTML='<div style="color:#B91C1C">تعذّر الفحص: '+esc(e.message||e)+'</div>'; return; }
  const{plans,errors}=pl;
  const warnPos=kind==='virology' && plans.some(p=>p.m.serology_result==='Positive');
  G('uwB').innerHTML=(errors.length?`<div style="background:#FEF2F2;border:1px solid #FECACA;border-radius:10px;padding:8px 10px;margin-bottom:8px;color:#991B1B;font-size:14px"><b>لن تُلغى:</b><br>${errors.map(esc).join('<br>')}</div>`:'')
    +(plans.length?`<div style="margin-bottom:8px;font-size:14.5px">${K.custom?'ستعود القنينة لحالتها قبل «'+K.title+'» وتظهر استمارتها في قائمة العمل من جديد.':'ستعود القنينة <b>بلا '+K.what+'</b> وتظهر استمارتها في قائمة العمل من جديد.'}${kind==='virology'?' وتُرجَع حصة مواد الفحص التلقائية.':''}${warnPos?' <b style="color:#B91C1C">ولأن بينها نتيجة موجبة: يُرفع منع المتبرع الدائم (إن لم تكن عنده إصابة أخرى).</b>':''}</div>${_uwSummary(plans)}
      <label style="font-weight:700;display:block;margin:8px 0 4px">سبب الإلغاء *</label>
      <textarea id="uw-reason" rows="2" placeholder="مثلاً: أُدخلت النتيجة قبل إجراء الفحص" style="width:100%;padding:10px;border:1.5px solid #E5E7EB;border-radius:10px;font-size:16px;font-family:inherit"></textarea>`:'');
  G('uwF').innerHTML=(plans.length?`<button class="btn btn-p" id="uwGo" style="background:#B91C1C;border-color:#B91C1C" onclick="uwGo('${kind}')"><i class="ti ti-arrow-back-up"></i> إلغاء ${K.what} (${plans.length})</button>`:'')+'<button class="btn" onclick="uwClose()">إغلاق</button>';
  window._uwPlans=plans;
}
async function uwGo(kind){
  const K=UW_KIND[kind], reason=(G('uw-reason')?.value||'').trim();
  if(!reason){ toast('اكتب سبب الإلغاء','error'); return; }
  const plans=window._uwPlans||[]; if(!plans.length) return;
  if(!IS_ONLINE){ toast('انقطع الاتصال — أعد المحاولة عند عودته','error'); return; }
  const b=G('uwGo'); if(b) b.disabled=true;
  load(true);
  try{
    // إعادة فحص سريعة قبل الكتابة (قد تتغير حالة القنينة بين الفحص والتنفيذ)
    const re=await uwPlan(kind,plans.map(p=>p.id));
    if(re.errors.length){ toast('تغيّرت حالة بعض القناني: '+re.errors[0],'error',8000); uwClose(); return; }
    const r=await uwExec(kind,re.plans,reason);
    uwClose();
    if(r.done.length) toast('✅ أُلغيت '+K.what+' لـ '+r.done.length+' قنينة وعادت للعمل'+(r.rejNote.length?' — '+r.rejNote.join('، '):''),'success',7000);
    if(r.refundFail) toast('⚠️ تعذّر إرجاع حصة مواد الفحص لبعض المواد — صحّحها من «مواد الفحص»','warning',9000);
    if(r.failed.length) toast('⚠️ لم تُلغَ: '+r.failed.join(' | '),'error',12000);
  }catch(e){ toast('خطأ: '+(e.message||e),'error'); }
  finally{ load(false); }
  try{ await FV.refresh(K.unit); }catch(e){}
}

// نافذة الخيار من قلم التعديل: تعديل النتيجة أو إلغاؤها
async function uwChooseImpl(kind,id,name,bn,date){
  const K=UW_KIND[kind];
  let{data:m}=await db.from('blood_donations').select(_UW_COLS).eq('id',id).single();
  if(!m && kind!=='sep') m={id,exit_reason:'medical_reject',bottle_number:bn};   // المرفوضة طبياً مخفية بالقراءة العادية
  if(!m){ toast('القنينة غير موجودة','error'); return; }
  const can=_uwCan(kind), med=kind!=='sep' && K.custom && m.exit_reason==='medical_reject';
  _uwOv(); G('uwT').innerHTML='قنينة '+esc(bn||'')+' — '+esc(name||'');
  G('uwB').innerHTML=`<div style="margin-bottom:10px;color:#6B7280">${K.what} الحالية: <b style="color:#111">${esc(K.cur(m))}</b></div>
    ${med?'':`<button class="btn" style="width:100%;justify-content:center;font-size:17px;padding:14px;margin-bottom:8px" onclick="uwClose();${K.edit(m,name,date)}"><i class="ti ti-edit"></i> تعديل ${K.what}</button>`}
    ${can?`<button class="btn" style="width:100%;justify-content:center;font-size:17px;padding:14px;color:#B91C1C;border-color:#FECACA;background:#FEF2F2" onclick="_uwConfirm('${kind}',['${id}'])"><i class="ti ti-arrow-back-up"></i> إلغاء ${K.what} وإرجاعها للعمل</button>
    <div style="font-size:13px;color:#6B7280;margin-top:6px">الإلغاء يمسح ${K.what} فتعود القنينة (والاستمارة) لقائمة العمل كأنها لم تُعمل.</div>`:''}`;
  G('uwF').innerHTML='<button class="btn" onclick="uwClose()">إغلاق</button>';
}

// تحديد عدّة قناني من الأرشيف
function uwSel(unit){
  const n=document.querySelectorAll('.uw-chk:checked').length, bar=G('uwBar'); if(!bar) return;
  bar.style.display=n?'flex':'none'; const c=G('uwBarN'); if(c) c.textContent=n+' محدد';
}
function uwSelAll(on){ document.querySelectorAll('.uw-chk').forEach(c=>c.checked=on); uwSel(); }
async function uwBulkImpl(kind){
  const ids=[...document.querySelectorAll('.uw-chk:checked')].map(c=>c.value);
  if(!ids.length){ toast('حدّد قنينة واحدة على الأقل','error'); return; }
  await _uwConfirm(kind,ids);
}

// ── السحب / التريما / الفصل ─────────────────────────────────────────────────────────────
async function _uwKids(m){
  const{data,error}=await db.from('blood_donations').select(_UW_COLS).eq('parent_donation_id',m.id).eq('is_deleted',false);
  if(error) throw error; return data||[];
}
const _UW_DMG_DRAW=['وزن قليل','وزن عالي'];
async function uwPlanCustom(kind, ids){
  const plans=[], errors=[], seen=new Set();
  for(const id of ids){
    const{data:m,error:me}=await db.from('blood_donations').select(_UW_COLS).eq('id',id).single();
    if((me||!m) && kind!=='sep'){ if(!seen.has(id)){ seen.add(id); plans.push({id,tag:'قنينة مرفوضة طبياً',m:{id},mode:'med',desc:'رفض طبي (لم يتم السحب) — تُرجَع «بانتظار السحب» بنفس رقمها (دالة الإرجاع الحالية)'}); } continue; }
    if(me||!m){ errors.push('قنينة غير موجودة'); continue; }
    const tag='قنينة '+(m.bottle_number||'—')+(m.donors?.full_name?' — '+m.donors.full_name:'');
    if(seen.has(m.id)) continue; seen.add(m.id);
    if(kind==='sep'){
      if(m.status!=='separated'||m.is_deleted){ errors.push(tag+': ليست مفصولة'); continue; }
      if(m.serology_result==='Positive'){ errors.push(tag+': نتيجة فحصها موجبة — لا يمكن إرجاعها'); continue; }
      const kids=await _uwKids(m);
      if(!kids.length){ errors.push(tag+': لا توجد مكوّنات لإلغائها'); continue; }
      const bad=kids.find(k=>k.status==='dispatched'); if(bad){ errors.push(tag+': مكوّن «'+bad.component_type+'» مجهّز — لا يمكن الإلغاء'); continue; }
      if(kids.some(k=>k.destruction_report_id)){ errors.push(tag+': مكوّن أُتلف بمحضر رسمي — لا يمكن الإلغاء'); continue; }
      if(kids.some(k=>k.pooled_into||(Array.isArray(k.pool_numbers)?k.pool_numbers.length:!!k.pool_numbers))){ errors.push(tag+': مكوّن مدموج بصفيحات ريفيوس مجمّعة — لا يمكن الإلغاء'); continue; }
      const odd=kids.find(k=>!['pending_lab','pending_release','in_stock'].includes(k.status) && !(k.status==='damaged'&&k.damage_reason==='تلف أثناء الفصل'));
      if(odd){ errors.push(tag+': مكوّن «'+odd.component_type+'» بحالة لا يمكن إلغاؤها ('+(typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[odd.status]||odd.status)+')'); continue; }
      const own=kids.find(k=>(k.serology_result||null)!==(m.serology_result||null)||(k.blood_type||null)!==(m.blood_type||null));
      if(own){ errors.push(tag+': لمكوّن «'+own.component_type+'» نتيجة مستقلة عن الأم — راجعها أولاً'); continue; }
      const stock=kids.filter(k=>k.status==='in_stock').length;
      const newStatus=(m.serology_result&&m.blood_type)?'pending_release':'pending_lab';
      plans.push({id:m.id,tag,m,kids,newStatus,mode:'sep',desc:kids.length+' مكوّن ('+kids.map(k=>esc(k.component_type)).join('، ')+') تُلغى، والقنينة الأم تعود «'+(newStatus==='pending_release'?'بانتظار قرار الفصل':'بانتظار الفحص/التصنيف')+'» جاهزة للفصل من جديد'+(stock?' — <b style="color:#B45309">'+stock+' منها كانت بالرصيد وتُسحب منه</b>':'')});
      continue;
    }
    // السحب / التريما
    if(m.is_deleted && m.exit_reason!=='medical_reject'){ errors.push(tag+': محذوفة'); continue; }
    if(m.exit_reason==='medical_reject'){ plans.push({id:m.id,tag,m,mode:'med',desc:'رفض طبي (لم يتم السحب) — تُرجَع «بانتظار السحب» بنفس رقمها (دالة الإرجاع الحالية)'}); continue; }
    if(m.status==='pending_draw'){ errors.push(tag+': لم يُسحب أصلاً'); continue; }
    if(m.serology_result||m.blood_type){ errors.push(tag+': فُحصت أو صُنّفت — ألغِ ذلك أولاً من وحدتها'); continue; }
    if(m.status==='dispatched'||m.destruction_report_id){ errors.push(tag+': جُهّزت أو أُتلفت رسمياً — لا يمكن الإلغاء'); continue; }
    if(Array.isArray(m.pool_numbers)?m.pool_numbers.length:!!m.pool_numbers){ errors.push(tag+': مدموجة — لا يمكن الإلغاء'); continue; }
    const isTrimaParent = m.bottle_type==='تريما' && m.status==='separated' && !m.parent_donation_id;
    if(isTrimaParent){
      const kids=await _uwKids(m);
      if(!kids.length){ errors.push(tag+': لا توجد نواتج لإلغائها'); continue; }
      const bad=kids.find(k=>k.status!=='pending_lab'||k.serology_result||k.blood_type||k.destruction_report_id||k.pooled_into);
      if(bad){ errors.push(tag+': ناتج «'+bad.component_type+'» تجاوز مرحلة السحب (فُحص/صُنّف/دخل المخزن) — ألغِ عمل الوحدات أولاً'); continue; }
      plans.push({id:m.id,tag,m,kids,mode:'trima',desc:'يُلغى '+kids.length+' ناتج ('+kids.map(k=>esc(k.component_type)).join('، ')+') وتعود القنينة «بانتظار السحب»'}); continue;
    }
    if(m.status==='pending_lab'){
      const kids=await _uwKids(m); if(kids.length){ errors.push(tag+': لها مكوّنات — ألغِ الفصل أولاً'); continue; }
      plans.push({id:m.id,tag,m,mode:'draw',desc:'يُمسح تاريخ السحب والصلاحية وتعود «بانتظار السحب»'}); continue;
    }
    if(m.status==='damaged'){
      if(!_UW_DMG_DRAW.includes(m.damage_reason)){ errors.push(tag+': تالفة لسبب آخر ('+(m.damage_reason||'—')+') — ليس من تلف السحب'); continue; }
      plans.push({id:m.id,tag,m,mode:'draw',desc:'تلف السحب ('+esc(m.damage_reason)+') يُمسح وتعود «بانتظار السحب»'}); continue;
    }
    errors.push(tag+': حالتها لا تسمح ('+(typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[m.status]||m.status)+')');
  }
  return {plans, errors};
}
async function uwExecCustom(kind, plans, reason){
  const done=[], failed=[];
  const aud=async(p,old,nw)=>{ try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:p.id,old_values:old,new_values:{...nw,reason}}); }catch(e){} };
  for(const p of plans){
    try{
      const m=p.m;
      if(p.mode==='med'){
        const res=await db.rpc('restore_medical_reject',{p_id:m.id});
        if(res.error){ if(/restore_medical_reject|PGRST202|could not find/i.test((res.error.code||'')+' '+(res.error.message||''))) throw new Error('يلزم تشغيل SQL دالة restore_medical_reject'); throw res.error; }
        if(!res.data||!res.data.ok) throw new Error(res.data&&res.data.reason==='number_reused'?'رقم القنينة أُعطي لمتبرع آخر':('تعذّر الإرجاع: '+((res.data&&res.data.reason)||'سجل غير مناسب')));
        await aud(p,{exit_reason:'medical_reject'},{note:'إلغاء الرفض الطبي من الأرشيف'}); done.push(p); continue;
      }
      if(p.mode==='draw'||p.mode==='trima'){
        const upd={status:'pending_draw',draw_date:null,expiry_date:null,damage_reason:null,damaged_date:null};
        if(m.status==='damaged' && /^سبب التلف/.test(m.bottle_note||'')) upd.bottle_note=null;
        const{data,error}=await db.from('blood_donations').update(upd).eq('id',m.id).eq('status',m.status).select('id');
        if(error) throw error; if(!data||data.length!==1) throw new Error('تغيّرت حالة القنينة أثناء العملية — أعد المحاولة');
        if(p.mode==='trima'){
          const r=await markDonationExit(p.kids.map(k=>k.id),null);
          if(r&&r.error){ // تراجع: أرجِع الأم كما كانت كي لا يبقى نصف عمل
            await db.from('blood_donations').update({status:m.status,draw_date:m.draw_date,expiry_date:m.expiry_date,damage_reason:m.damage_reason,damaged_date:m.damaged_date,bottle_note:m.bottle_note}).eq('id',m.id);
            throw r.error; }
        }
        await aud(p,{status:m.status,draw_date:m.draw_date,expiry_date:m.expiry_date,damage_reason:m.damage_reason,components:(p.kids||[]).map(k=>k.id)},{note:'إلغاء السحب وإرجاع القنينة بانتظار السحب'}); done.push(p); continue;
      }
      if(p.mode==='sep'){
        const{data,error}=await db.from('blood_donations').update({status:p.newStatus,not_separated:false}).eq('id',m.id).eq('status','separated').select('id');
        if(error) throw error; if(!data||data.length!==1) throw new Error('تغيّرت حالة القنينة أثناء العملية — أعد المحاولة');
        const r=await markDonationExit(p.kids.map(k=>k.id),null);
        if(r&&r.error){ await db.from('blood_donations').update({status:'separated'}).eq('id',m.id); throw r.error; }
        await aud(p,{status:'separated',components:p.kids.map(k=>({id:k.id,type:k.component_type,status:k.status}))},{note:'إلغاء الفصل وإرجاع القنينة للعمل',status:p.newStatus}); done.push(p); continue;
      }
    }catch(e){ failed.push(p.tag+': '+(e.message||e)); }
  }
  return {done, failed, refundFail:false, rejNote:[]};
}
