// ================================================================
// WORKFLOW — VIROLOGY UNIT (وحدة الفيروسات) — tests pending bottles for infection; does not
// touch blood type at all (that's the classification unit's job, entirely separate now).
// ================================================================
function openVirologyExport(){
  openAdvExport(()=>({
    title:'تصدير — وحدة الفيروسات', filename:'وحدة_الفيروسات',
    table:'blood_donations',
    select:'donor_id,bottle_number,bottle_type,blood_type,component_type,draw_date,serology_date,serology_result,serology_type,status,donors(full_name)',
    baseFilters:[BBX_HIDE_TRIMA_PARENT],
    dates:[{key:'sero',label:'تاريخ الفحص (تاريخ عمل الوحدة — كالأرشيف)',col:'serology_date',type:'date'},{key:'draw',label:'تاريخ السحب',col:'draw_date',type:'date'}],
    orderBy:'bottle_number',
    filters:[bbxBT(), bbxBL(), bbxRes(), bbxDis(), ...bbxBN(), bbxName()],
    headers:['رقم القنينة','اسم المتبرع','نوع القنينة','الفصيلة','المكوّن','نتيجة الفحص','نوع الإصابة','تاريخ الفحص','تاريخ السحب'],
    rowMap:r=>[r.bottle_number, r.donors?.full_name||'—', r.bottle_type, r.blood_type||'—', r.component_type||'دم كامل',
      r.serology_result?(r.serology_result==='Negative'?'سالبة':'موجبة'):'لم تُفحص', r.serology_type||'—', fd(r.serology_date), fd(r.draw_date)],
    post:bbxDedup
  }));
}

// عرض الاستمارات (راجع forms-view.js): أخضر = جاهز، إطار أحمر = بانتظار السحب، رمادي ✓ = أُنجز، أحمر مظلل = خرج
const VIR_FV = {
  unit:'virology', childDmg:true, undoKind:'virology', host:'virologyList', get groups(){ return bbFormGroupIds(); }, chk:'vm-chk', onSel:'updateVmBulkBar', bigBottle:true,
  // سحبة التريما تُمثَّل بسجل الأم وحده (هو الوحيد المربوط بالاستمارة): يُفحص/يُصنَّف مرة واحدة للسحبة، والنتيجة تنتقل لناتجيها (A/B/C) عبر applyLabUpdate
  // (إخفاء الأم هنا كان يُضيّع السحبة كلها من هذه الشاشة لأن ناتجيها غير مربوطين بالاستمارة)
  dedup:m=>m.donor_id+'|'+m.bottle_number,
  stateOf(m){
    const done=!!m.serology_result;
    const note=(m.bottle_note||'').replace(/^رفض طبي:\s*/,'');
    if(m.exit_reason==='medical_reject') return {k:'excl',t:'⛔ قنينة تالفة أثناء السحب'+(note?' — '+note:'')};
    if(m._allDmg && !done) return {k:'excl',t:'⛔ تالفة — كل مكوّناتها تلفت أثناء الفصل'};
    if(m.status==='damaged' && !done) return {k:'excl',t:'⛔ تالف'+(note?': '+note:'')};
    if(m.status==='pending_draw') return {k:'notready',t:'بانتظار السحب'};
    if(m.serology_result==='Positive') return {k:'excl',t:'🦠 إصابة: '+(m.serology_type||'')};
    if(done) return {k:'done',t:'✓ تم العمل — فُحصت: '+(m.serology_result==='Negative'?'سالبة':'موجبة')};
    // كل وحدة تعمل باستقلال: أي قنينة بلا نتيجة فحص (حتى لو فُصلت أو صُنّفت) يظهر لها زر «فحص»
    return {k:'ready',t:'🕒 قيد العمل'};
  },
  workDate:m=>m.serology_date,
  extra:{label:'🦠 إتلاف المصابة', fn:'virDestroyOpen()'},
  sub:m=>m.bottle_type||'',
  bulkBar:()=>`<div id="vmBulkBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px">
    <span id="vmBulkCount">0 محدد</span>
    <div style="display:flex;gap:6px">
      <button class="btn" style="background:#166534;color:#fff;border:none" onclick="openBulkVirologyModal()"><i class="ti ti-check"></i> فحص جماعي (All-Negative)</button>
      <button class="btn" style="background:#374151;color:#fff;border:none" onclick="document.querySelectorAll('.vm-chk').forEach(c=>c.checked=false);updateVmBulkBar()">إلغاء التحديد</button>
    </div></div>`,
  actions(m,st,ctx){
    const pb=`<button class="btn" onclick="virPrintCard('${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','${sq(m.bottle_type||'')}','${m.draw_date||''}','${m.serology_result||''}','${sq(m.serology_type||'')}')" title="طباعة كارت السحب"><i class="ti ti-printer"></i> كارت السحب</button>`;
    return pb+this._act(m,st,ctx);
  },
  editLabel:'نتيجة الفحص',
  // تعديل نتيجة الفحص (سليمة أو مصابة) في أي وقت ما لم تُجهَّز القنينة (للمدير أو من لديه صلاحية الفيروسات)
  edit(m){ return (m.serology_result && m.status!=='dispatched' && _vmCanEdit()) ? `uwChoose('virology','${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','${m.draw_date||''}')` : ''; },
  _act(m,st,ctx){
    if(st.k==='ready') return `<button class="btn btn-p" onclick="openVirologyModal('${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','${m.draw_date||''}')"><i class="ti ti-microscope"></i> فحص</button>`;
    return '';
  },
  // سجلات بلا استمارة: قديمة (بأسماء) + قناني الحملات (مجلدات باسم الحملة)
  campArch:{ kind:'virology', filter:q=>q.not('serology_result','is',null), sub:r=>r.serology_result==='Positive'?'🦠 موجب'+(r.serology_type?' ('+esc(r.serology_type)+')':''):'✅ سالب' },
  async legacy(){
    // v358: الاستعلامان يُرسلان معاً (كانا متتابعين فيتضاعف زمن فتح القسم)
    const _pA=db.from('blood_donations')
      .select('id,bottle_number,bottle_type,donor_id,draw_date,campaign_name,status,donors(full_name)')
      .eq('status','pending_lab').is('serology_result',null).eq('is_deleted',false).is('collection_form_id',null).is('parent_donation_id',null)
      .order('created_at',{ascending:true});
    // قناني الحملات التي تجاوزت «بانتظار المختبر» دون فحص (مثلاً فُصلت قبل الفحص): الوحدات مستقلة، فتبقى تظهر هنا لتُفحص
    const _pB=db.from('blood_donations')
      .select('id,bottle_number,bottle_type,donor_id,draw_date,campaign_name,status,donors(full_name)')
      .is('donor_id',null).not('campaign_name','is',null).in('status',['pending_release','in_stock','separated']).is('serology_result',null)
      .eq('is_deleted',false).is('collection_form_id',null).is('parent_donation_id',null).order('bottle_number',{ascending:true});
    const[{data:dA},rB]=await Promise.all([_pA,_pB.then(x=>x,()=>({error:true}))]);
    const dB=(rB&&!rB.error&&rB.data)||[];
    const data=[...(dA||[]),...dB];
    const seen=new Set(), rows=data.filter(r=>{ const k=(r.donor_id||r.campaign_name)+'|'+r.bottle_number; if(seen.has(k)) return false; seen.add(k); return true; });
    if(!rows.length) return '';
    const row=r=>`<div class="flow-card">
      <input type="checkbox" class="vm-chk" value="${r.id}" data-bn="${r.bottle_number||''}" onclick="updateVmBulkBar()" style="width:18px;height:18px;flex-shrink:0">
      <div class="fc-av">${BAG}</div>
      <div style="flex:1"><div class="fc-name fc-bn">${r.bottle_number||'—'}</div><div class="fc-sub fc-dn">${esc(r.donors?.full_name||'—')} | ${r.bottle_type}${r.status&&r.status!=='pending_lab'?' | '+esc(AUDIT_STATUS_LABELS[r.status]||r.status):''}</div></div>
      <div class="fc-act"><button class="btn btn-p" onclick="openVirologyModal('${r.id}','${sq(r.donors?.full_name)}','${r.bottle_number||''}','${r.draw_date||''}')"><i class="ti ti-microscope"></i> فحص</button></div></div>`;
    const camp=rows.filter(r=>!r.donor_id), old=rows.filter(r=>r.donor_id);
    return '<div id="vmBulkBar-l" style="display:none"></div>'
      + FV.folders(camp,{chk:'vm-chk',onSel:'updateVmBulkBar',bulkFn:'openBulkVirologyModal()',bulkLabel:'فحص جماعي (All-Negative) للمحدد',row})
      + (old.length?'<div style="margin:14px 0 6px;font-weight:700;color:#6B7280">بدون استمارة (سجلات قديمة)</div>'+old.map(row).join(''):'');
  }
};
// طباعة كارت السحب من وحدة الفيروسات؛ إن كانت النتيجة «موجب» يظهر ختم الإصابة ونوعها على الكارت
async function virPrintCard(id,name,bn,bt,dd,sr,stp){
  _lastDonation={id,donor_name:name,bottle_number:bn,bottle_type:bt,draw_date:dd,serology_result:sr||null,serology_type:stp||null};
  await exportDonorFormPDF();
}
async function loadVirology(){ await FV.show(VIR_FV); }

function updateVmBulkBar(){
  syncSelAll('vm-chk');
  const n=document.querySelectorAll('.vm-chk:checked').length;
  const bar=G('vmBulkBar'); if(!bar) return;
  bar.style.display=n?'flex':'none';
  if(n) G('vmBulkCount').textContent=n+' محدد';
}

function openBulkVirologyModal(){
  const ids=[...document.querySelectorAll('.vm-chk:checked')].map(c=>c.value);
  if(!ids.length){ toast('يرجى تحديد قنينة واحدة على الأقل','error'); return; }
  G('bvm-ids').value=ids.join(',');
  G('bvm-info').innerHTML=ids.length+' قنينة محددة'+bbNumsHtml(ids);
  G('bvm-allneg').checked=true;
  G('bulkVmModal').classList.add('on');
}

// Bulk only supports All-Negative (the common real scenario of clearing a batch) — a bulk
// Positive result isn't offered, since disease selection needs verifying per bottle.
async function confirmBulkVirology(){
  const ids=G('bvm-ids').value.split(',').filter(Boolean);
  if(!G('bvm-allneg').checked){ toast('يرجى تفعيل All-Negative للمتابعة','error'); return; }
  load(true);
  try{
    for(const id of ids){
      await applyLabUpdate(id, {serology_result:'Negative', serology_type:null});
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:ids[0],new_values:{bulk_virology_count:ids.length,all_negative:true}});
    toast('✅ تم فحص '+ids.length+' قنينة (All-Negative)','success',4000);
    G('bulkVmModal').classList.remove('on');
    await FV.refresh('virology');
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

function _vmCanEdit(){ return UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission('virology')); }
let _vmEditing=null, _vmOld=null;
async function openVirologyModal(id,name,bn,drawDate){
  _vmEditing=null; _vmOld=null;
  const _w=G('vm-edit-wrap'); if(_w) _w.remove();
  const _t=document.querySelector('#vmModal .modal-title'); if(_t) _t.innerHTML='<i class="ti ti-microscope"></i> فحص الفيروسات';
  G('vm-id').value=id;
  G('vm-donor-name').textContent=name;
  G('vm-bnum-big').textContent=bn||'—';
  G('vm-draw-date').textContent=drawDate?fd(drawDate):'—';
  G('vm-allneg').checked=false;
  document.querySelectorAll('.vm-dis').forEach(c=>c.checked=false);
  G('vm-note').value=''; vmNoteToggle();
  G('vmModal').classList.add('on');
  // Pre-fill if a previous employee already saved a result for this bottle (should be rare
  // since this unit only lists untested ones, but a sibling could have just been resolved).
  try{
    const{data}=await db.from('blood_donations').select('serology_result,serology_type,bottle_note').eq('id',id).single();
    if(data?.serology_result==='Negative') G('vm-allneg').checked=true;
    else if(data?.serology_result==='Positive' && data.serology_type){
      const parts=data.serology_type.split(',').map(s=>s.trim());
      document.querySelectorAll('.vm-dis').forEach(c=>{ if(parts.includes(c.value)) c.checked=true; });
      G('vm-note').value=data.bottle_note||''; vmNoteToggle();
    }
  }catch(e){ /* pre-fill is a convenience only */ }
}

// The note box exists only for a POSITIVE result (some disease ticked).
function vmNoteToggle(){
  G('vm-note-grp').style.display = [...document.querySelectorAll('.vm-dis')].some(c=>c.checked) ? 'block' : 'none';
}
function vmAllNegChange(){
  if(G('vm-allneg').checked) document.querySelectorAll('.vm-dis').forEach(c=>c.checked=false);
  vmNoteToggle();
}
function vmDiseaseChange(){
  if([...document.querySelectorAll('.vm-dis')].some(c=>c.checked)) G('vm-allneg').checked=false;
  vmNoteToggle();
}

// تعديل نتيجة فحص مسجّلة (سليمة ↔ مصابة، أو تغيير نوع الإصابة)
async function openVirologyEdit(id,name,bn,drawDate){
  if(!_vmCanEdit()){ toast('⛔ هذا الإجراء للمدير أو موظفي وحدة الفيروسات','error'); return; }
  await openVirologyModal(id,name,bn,drawDate);
  const{data:cur}=await db.from('blood_donations').select('serology_result,serology_type,status').eq('id',id).single();
  _vmEditing=id; _vmOld=cur||{};
  const t=document.querySelector('#vmModal .modal-title'); if(t) t.innerHTML='<i class="ti ti-edit"></i> تعديل نتيجة الفيروسات';
  const body=document.querySelector('#vmModal .modal-body');
  const w=document.createElement('div'); w.id='vm-edit-wrap'; w.style.cssText='margin-top:12px';
  w.innerHTML=`<div style="font-size:14px;color:#6B7280;margin-bottom:6px">النتيجة الحالية: <b style="color:${cur?.serology_result==='Positive'?'#BE123C':'#166534'}">${cur?.serology_result==='Positive'?('إصابة: '+esc(cur.serology_type||'')):'سالبة'}</b></div>
    <label style="font-size:16px;color:#616161;font-weight:700;display:block;margin-bottom:6px">سبب التعديل *</label>
    <textarea id="vm-edit-reason" rows="2" placeholder="مثلاً: خطأ إدخال / فحص ثانٍ سالب" style="width:100%;padding:10px;border:1.5px solid #E5E7EB;border-radius:10px;font-size:16px;font-family:inherit"></textarea>
    ${cur?.serology_result==='Positive'?`<label style="display:flex;gap:8px;align-items:flex-start;margin-top:8px;font-size:15px"><input type="checkbox" id="vm-edit-restore" checked style="width:18px;height:18px;margin-top:2px"><span>إن صارت النتيجة سالبة: أرجع القنينة للمخزن المؤقت وارفع المنع الدائم عن المتبرع</span></label>`:''}`;
  body.appendChild(w);
}
async function saveVirologyEdit(id,ser,serType,note){
  const reason=(G('vm-edit-reason')?.value||'').trim();
  if(!reason){ toast('اكتب سبب التعديل','error'); return; }
  const restore=!!G('vm-edit-restore')?.checked;
  load(true);
  try{
    const{data:main,error:me}=await db.from('blood_donations').select('id,donor_id,bottle_number,serology_result,serology_type,status,donors(full_name)').eq('id',id).single();
    if(me||!main) throw me||new Error('القنينة غير موجودة');
    const oldSer=main.serology_result, oldType=main.serology_type||null, donorName=main.donors?.full_name||null;
    if(oldSer===ser && (oldType||null)===(serType||null)){ toast('لا يوجد تغيير في النتيجة','info'); return; }
    let rows=[main];
    if((main.donor_id && main.bottle_number) || !main.donor_id){
      // قنينة بلا متبرع (حملة): مكوّناتها تُربط بالأم (parent_donation_id)
      let qq=db.from('blood_donations').select('id,status,blood_type,bottle_note,serology_result,destruction_report_id,component_type,bottle_type,not_separated,pool_numbers,pooled_into');
      qq = main.donor_id ? qq.eq('donor_id',main.donor_id).eq('bottle_number',main.bottle_number) : qq.or('id.eq.'+id+',parent_donation_id.eq.'+id);
      const{data:rr,error:re}=await qq.eq('is_deleted',false);
      if(re) throw re;
      rows=(rr||[]).filter(r=>r.serology_result || r.id===id);
      if((rr||[]).some(r=>r.status==='dispatched')) throw new Error('هذه القنينة أو أحد مكوّناتها مجهّزة — لا يمكن تعديل نتيجتها');
      if(oldSer==='Positive' && (rr||[]).some(r=>r.destruction_report_id && r.status==='rejected_positive')) throw new Error('هذه القنينة المصابة أُتلفت بمحضر رسمي — لا يمكن تعديل نتيجتها');
    }
    const today=bbToday();
    const stamp='تعديل نتيجة الفيروسات ('+(oldSer==='Positive'?('إصابة: '+(oldType||'')):'سالبة')+' ← '+(ser==='Positive'?('إصابة: '+serType):'سالبة')+'): '+reason;
    for(const r of rows){
      const upd={serology_result:ser, serology_type:serType, serology_date:labToday(), bottle_note:((ser==='Positive'&&note)?note+' | ':(r.bottle_note?r.bottle_note+' | ':''))+stamp};
      if(ser==='Positive' && oldSer!=='Positive' && ['pending_lab','pending_release','in_stock'].includes(r.status)) upd.status='rejected_positive';
      if(ser==='Negative' && oldSer==='Positive' && restore){
        const back=r.blood_type?bbReadyStatus(r):'pending_lab';
        if(r.status==='rejected_positive') upd.status=back;
        else if(r.status==='damaged' && !r.destruction_report_id){ upd.status=back; upd.damage_reason=null; upd.damaged_date=null; }
      }
      let{error:ue}=await db.from('blood_donations').update(upd).eq('id',r.id);
      if(ue && /serology_date/i.test(ue.message||'')){ delete upd.serology_date; ({error:ue}=await db.from('blood_donations').update(upd).eq('id',r.id)); }
      if(ue) throw ue;
    }
    let rejNote='';
    if(donorName){
      if(ser==='Positive' && oldSer!=='Positive'){
        const{data:ex}=await db.from('rejected_donors').select('id').eq('full_name',donorName).eq('rejection_reason','إصابة: '+serType).eq('is_deleted',false).limit(1);
        if(!(ex&&ex.length)){
          const{error:ie}=await db.from('rejected_donors').insert({full_name:donorName,rejection_reason:'إصابة: '+serType,rejection_date:today,rejection_type:'دائم',created_by:SES?.user?.id});
          if(ie) toast('⚠️ تعذّرت إضافة '+donorName+' للمرفوضين تلقائياً — أضفه يدوياً حالاً','error',10000); else { rejNote=' وأُضيف المتبرع للمرفوضين'; if(typeof cacheRejectedDonors==='function') await cacheRejectedDonors(); }
        }
      } else if(ser==='Positive' && oldSer==='Positive'){
        await db.from('rejected_donors').update({rejection_reason:'إصابة: '+serType}).eq('full_name',donorName).eq('rejection_type','دائم').eq('rejection_reason','إصابة: '+oldType).eq('is_deleted',false);
        if(typeof cacheRejectedDonors==='function') await cacheRejectedDonors();
      } else if(ser==='Negative' && oldSer==='Positive' && restore){
        const{data:others}=await db.from('blood_donations').select('id').eq('donor_id',main.donor_id).eq('serology_result','Positive').eq('is_deleted',false).limit(1);
        if(others&&others.length) toast('⚠️ لم يُرفع المنع: المتبرع عنده إصابة أخرى مسجّلة','warning',6000);
        else { await db.from('rejected_donors').update({is_deleted:true}).eq('full_name',donorName).eq('rejection_type','دائم').eq('rejection_reason','إصابة: '+oldType).eq('is_deleted',false); rejNote=' ورُفع المنع عن المتبرع'; if(typeof cacheRejectedDonors==='function') await cacheRejectedDonors(); }
      }
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,
      old_values:{serology_result:oldSer,serology_type:oldType},new_values:{serology_result:ser,serology_type:serType,reason,rows:rows.length,restored:restore}});
    G('vmModal').classList.remove('on'); _vmEditing=null;
    toast('✅ عُدّلت نتيجة الفحص'+rejNote,'success',5000);
    await FV.refresh('virology');
  }catch(e){ toast('خطأ: '+(e.message||e),'error'); }
  finally{ load(false); }
}
async function saveVirology(){
  const id=G('vm-id').value;
  const diseases=[...document.querySelectorAll('.vm-dis:checked')].map(c=>c.value);
  const allNeg=G('vm-allneg').checked;
  if(!allNeg && !diseases.length){ toast('يرجى تحديد All-Negative أو نوع الإصابة على الأقل','error'); return; }
  if(_vmEditing) return saveVirologyEdit(_vmEditing, diseases.length?'Positive':'Negative', diseases.length?diseases.join(', '):null, G('vm-note').value.trim());
  load(true);
  try{
    const ser = diseases.length ? 'Positive' : 'Negative';
    const serType = diseases.length ? diseases.join(', ') : null;
    const fieldUpdates = {serology_result:ser, serology_type:serType, serology_date:labToday()};
    const note = G('vm-note').value.trim();
    if(ser==='Positive' && note) fieldUpdates.bottle_note = note;   // only sent when written
    if(!IS_ONLINE){
      // Offline: queue just the field update. The "is this donation now fully complete?" and
      // "does a positive result need adding to rejected_donors?" decisions both depend on
      // reading the donation's CURRENT state (e.g. has classification already set blood_type?)
      // — that can only be answered correctly against the real server state, so syncQueue()
      // replays this through applyLabUpdate() for real once back online, instead of guessing
      // the outcome here.
      await enqueueOp('lab', {donation_id:id, fieldUpdates});
      try{ if(window.bbm) await bbm.applyLocal('blood_donations',[['update',[fieldUpdates]],['eq',['id',id]]]); }catch(e){}
      const q = await getPendingQueue();
      updateOfflineBar('offline', q.length+' عملية معلّقة');
      toast('💾 حُفظ بدون اتصال — سيُرسل تلقائياً عند عودة الإنترنت (بما فيها إضافة المرفوضين لو موجبة)','warning',6000);
      G('vmModal').classList.remove('on');
      await FV.refresh('virology');
      load(false);
      return;
    }
    const{complete}=await applyLabUpdate(id, fieldUpdates);
    if(ser==='Positive'){
      toast('⚠️ نتيجة موجبة — القنينة مصابة وانتقلت لـ«إتلاف المصابة»، والمتبرع أُضيف للمرفوضين دائماً','warning',6000);
    } else if(complete){
      toast('✅ اكتمل الفحص — القنينة أُضيفت للخزين','success',4000);
    } else {
      toast('✅ تم حفظ نتيجة الفحوصات — بانتظار وحدة التصنيف','success',4000);
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,new_values:fieldUpdates});
    G('vmModal').classList.remove('on');
    await FV.refresh('virology');
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}


// ================================================================
// إتلاف المصابة (داخل وحدة الفيروسات): كل قنينة/مكوّن مصاب (فحص موجب) يتوقف مساره هنا بانتظار الإتلاف بمحضر رسمي.
//   بانتظار الإتلاف = status 'rejected_positive' (أو نتيجة موجبة) بلا destruction_report_id
//   تم الإتلاف      = نفس القنينة بعد ربطها بمحضر (destruction_reports) — تبقى بالأرشيف ولا تُحذف
// ================================================================
let _vdTab='wait', _vdRows=[];
function _vdPos(){ return 'status.eq.rejected_positive,serology_result.eq.Positive'; }
async function _vdFetch(build){ let all=[]; for(let p=0;;p+=1000){ const{data,error}=await build().range(p,p+999); if(error) throw error; all=all.concat(data||[]); if((data||[]).length<1000) break; } return all; }
async function virDestroyOpen(){
  try{ await loadSectionScript('damaged_store'); }catch(e){}
  window._dstAfter=virDestroyReload;
  _vdTab='wait'; await virDestroyReload();
  try{ G('virologyList').scrollIntoView({block:'start'}); }catch(e){}
}
function virDestroyBack(){ window._dstAfter=null; FV.back('virology'); }
function virDestroyTab(t){ _vdTab=t; virDestroyReload(); }
function _vdHead(){
  return `<div class="fv-back" onclick="virDestroyBack()"><i class="ti ti-arrow-right"></i> رجوع لاستمارات الفيروسات</div>
    <div style="font-weight:800;font-size:18px;color:#B91C1C;margin-bottom:8px">🦠 إتلاف القناني المصابة</div>
    <div class="fv-tabs" style="margin-bottom:10px"><button class="btn ${_vdTab==='wait'?'btn-p':''}" onclick="virDestroyTab('wait')">بانتظار الإتلاف</button><button class="btn ${_vdTab==='done'?'btn-p':''}" onclick="virDestroyTab('done')">تم الإتلاف (المحاضر)</button></div>`;
}
async function virDestroyReload(){
  const host=G('virologyList'); if(!host) return;
  host.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  const head=_vdHead();
  try{
    if(_vdTab==='wait'){
      _vdRows=await _vdFetch(()=>db.from('blood_donations')
        .select('id,bottle_number,bottle_type,blood_type,component_type,serology_type,serology_date,status,campaign_name,donors(full_name)')
        .or(_vdPos()).in('status',['rejected_positive','pending_lab','pending_release','in_stock']).eq('is_deleted',false).is('destruction_report_id',null).order('bottle_number').order('id'));
      host.innerHTML=head+_vdWaitHtml();
      dstUpdateBar && dstUpdateBar();
    } else {
      const rows=await _vdFetch(()=>db.from('blood_donations')
        .select('id,bottle_number,bottle_type,blood_type,component_type,serology_type,destruction_report_id,donors(full_name)')
        .or(_vdPos()).not('destruction_report_id','is',null).eq('is_deleted',false).order('bottle_number').order('id'));
      const ids=[...new Set(rows.map(r=>r.destruction_report_id))];
      let reps=[]; for(let i=0;i<ids.length;i+=100){ const{data,error}=await db.from('destruction_reports').select('*').in('id',ids.slice(i,i+100)); if(error) throw error; reps=reps.concat(data||[]); }
      reps.sort((a,b)=>(b.report_no||0)-(a.report_no||0));
      host.innerHTML=head+(reps.length?reps.map(rp=>{
        const bs=rows.filter(r=>r.destruction_report_id===rp.id);
        return `<div class="flow-card" style="display:block"><div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap"><b style="color:#7F1D1D;font-size:16px">محضر رقم ${esc(rp.report_no||'—')}</b><span class="fv-b d">${fd(rp.report_date)}</span><span class="fv-b d">${esc(rp.method||'')}</span><span class="fv-b x">${bs.length} قنينة مصابة</span><button class="btn" style="margin-right:auto" onclick="dstPrintReport('${rp.id}')"><i class="ti ti-printer"></i> طباعة</button></div>
          <div style="font-size:13px;color:#6B7280;margin-top:4px">المسؤول: ${esc(rp.officer_name||'—')}</div>
          <details style="margin-top:4px"><summary style="cursor:pointer;font-size:13px;color:#374151">القناني (${bs.length})</summary><div style="margin-top:4px">${bs.map(r=>`<span style="display:inline-block;background:#FEF2F2;border:1px solid #FECACA;border-radius:8px;padding:2px 8px;margin:2px;font-size:13px;font-weight:700">${esc(r.bottle_number)} ${esc(r.blood_type||'')} ${r.component_type&&r.component_type!=='دم كامل'?esc(r.component_type):''}</span>`).join('')}</div></details></div>`;
      }).join(''):'<div class="empty"><i class="ti ti-flame"></i><p>لا توجد محاضر إتلاف للقناني المصابة بعد</p></div>');
    }
  }catch(e){ host.innerHTML=head+'<div class="empty"><i class="ti ti-alert-triangle"></i><p>تعذّر التحميل: '+esc(e.message||'')+'</p></div>'; }
}
function _vdWaitHtml(){
  const q=(G('vdSrch')?.value||'').trim().toLowerCase();
  const rows=_vdRows.filter(r=>!q||[r.bottle_number,r.donors?.full_name,r.blood_type,r.component_type,r.serology_type,r.campaign_name].join(' ').toLowerCase().includes(q));
  const LIM=400, shown=rows.slice(0,LIM);
  return `<div class="rr" style="padding:10px 12px;background:#FEF2F2;border-radius:10px;margin-bottom:10px"><span style="font-weight:700;color:#7F1D1D">قناني مصابة بانتظار الإتلاف</span><span class="rv" style="font-size:20px;color:#7F1D1D">${fnum(_vdRows.length)}</span></div>
    <input type="text" id="vdSrch" class="sinp" placeholder="🔍 رقم القنينة، المتبرع، الفصيلة، نوع الإصابة..." style="width:100%;margin-bottom:8px" oninput="virDestroySearch()" value="${esc(G('vdSrch')?.value||'')}">
    <div id="dstBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between">
      <span id="dstCount">0 محدد</span>
      <button class="btn" style="background:#7F1D1D;color:#fff;border:none" onclick="dstOpenDestroy()"><i class="ti ti-flame"></i> إتلاف المحدد بمحضر</button>
    </div>
    ${rows.length?selAllRow('dst-chk','dstUpdateBar')+shown.map(r=>`
      <label class="flow-card fv-m fv-infected" style="cursor:pointer">
        <input type="checkbox" class="dst-chk" value="${r.id}" data-bn="${r.bottle_number||''}" onclick="dstUpdateBar()" style="width:18px;height:18px;flex-shrink:0">
        <div class="fc-av">${BAG}</div>
        <div style="flex:1;min-width:0">
          <div class="fc-name">قنينة ${esc(r.bottle_number)} — ${esc(r.blood_type||'غير مصنّفة')} — ${esc(r.component_type||'دم كامل')}</div>
          <div class="fc-sub">🦠 ${esc(r.serology_type||'إصابة')} | ${esc(r.donors?.full_name||(r.campaign_name?'🚐 '+r.campaign_name:'—'))} | ${esc(r.bottle_type||'')}</div>
        </div>
      </label>`).join('')+(rows.length>LIM?`<div style="text-align:center;color:#757575;padding:8px">عُرض أول ${LIM} من ${fnum(rows.length)} — استخدم البحث</div>`:'')
    :'<div class="empty"><i class="ti ti-check"></i><p>لا توجد قناني مصابة بانتظار الإتلاف</p></div>'}`;
}
let _vdSt=null;
function virDestroySearch(){
  clearTimeout(_vdSt);
  _vdSt=setTimeout(()=>{ const host=G('virologyList'); if(!host||_vdTab!=='wait') return;
    const el0=G('vdSrch'), keep=el0?el0.value:'', pos=el0?el0.selectionStart:0;
    host.innerHTML=_vdHead()+_vdWaitHtml();
    const el=G('vdSrch'); if(el){ el.value=keep; el.focus(); try{ el.setSelectionRange(pos,pos); }catch(e){} }
    if(typeof dstUpdateBar==='function') dstUpdateBar();
  },250);
}
