// ================================================================
// WORKFLOW — CLASSIFICATION UNIT (وحدة التصنيف) — determines the blood type of pending
// bottles; does not touch virus testing at all (that's the virology unit's job now).
// ================================================================
function openClassificationExport(){
  openAdvExport(()=>({
    title:'تصدير — وحدة التصنيف', filename:'وحدة_التصنيف',
    table:'blood_donations',
    select:'donor_id,bottle_number,bottle_type,blood_type,component_type,draw_date,blood_type_date,status,donors(full_name)',
    baseFilters:[BBX_HIDE_TRIMA_PARENT],
    dates:[{key:'cls',label:'تاريخ التصنيف (تاريخ عمل الوحدة — كالأرشيف)',col:'blood_type_date',type:'date'},{key:'draw',label:'تاريخ السحب',col:'draw_date',type:'date'}],
    orderBy:'bottle_number',
    filters:[bbxBT(),
      {type:'multi',id:'bl',label:'الفصيلة',col:'blood_type',options:[...BBX_BL,['none','لم تُحدد']],
       apply:(q,sel)=>q.or(sel.map(v=>v==='none'?'blood_type.is.null':'blood_type.eq.'+v).join(','))},
      ...bbxBN(), bbxName()],
    headers:['رقم القنينة','اسم المتبرع','نوع القنينة','الفصيلة','المكوّن','الحالة','تاريخ التصنيف','تاريخ السحب'],
    rowMap:r=>[r.bottle_number, r.donors?.full_name||'—', r.bottle_type, r.blood_type||'لم تُحدد', r.component_type||'دم كامل',
      AUDIT_STATUS_LABELS[r.status]||r.status, fd(r.blood_type_date), fd(r.draw_date)],
    post:bbxDedup
  }));
}

// عرض الاستمارات (راجع forms-view.js): أخضر = جاهز، إطار أحمر = بانتظار السحب، رمادي ✓ = أُنجز، أحمر مظلل = خرج
// حالات تسمح بتعديل الفصيلة (بعدها تكون المكوّنات أو التجهيز قد اعتمدت عليها)
const CLS_EDITABLE=['pending_lab','pending_release','in_stock','rejected_positive','separated'];
let _cmEditOld=null;
const CLS_FV = {
  unit:'classification', childDmg:true, undoKind:'classification', host:'classificationList', get groups(){ return bbFormGroupIds(); }, chk:'cm-chk', onSel:'updateCmBulkBar', bigBottle:true,
  // سحبة التريما تُمثَّل بسجل الأم وحده (هو الوحيد المربوط بالاستمارة): يُفحص/يُصنَّف مرة واحدة للسحبة، والنتيجة تنتقل لناتجيها (A/B/C) عبر applyLabUpdate
  // (إخفاء الأم هنا كان يُضيّع السحبة كلها من هذه الشاشة لأن ناتجيها غير مربوطين بالاستمارة)
  dedup:m=>m.donor_id+'|'+m.bottle_number,
  stateOf(m){
    const done=!!m.blood_type;
    const note=(m.bottle_note||'').replace(/^رفض طبي:\s*/,'');
    if(m.exit_reason==='medical_reject') return {k:'excl',t:'⛔ قنينة تالفة أثناء السحب'+(note?' — '+note:'')};
    if(m._allDmg && !done) return {k:'excl',t:'⛔ تالفة — كل مكوّناتها تلفت أثناء الفصل'};
    // قنينة مصابة (فحص موجب) بلا فصيلة: يُسمح بتصنيفها لتسجيل فصيلتها فقط (لا تتغير حالتها ولا تعود للمخزون)
    if(!done && m.status!=='pending_draw' && (m.status==='rejected_positive' || m.serology_result==='Positive' || /infect|positive|sero/i.test(m.exit_reason||''))) return {k:'ready',t:'🦠 مصابة — سجّل فصيلتها فقط'};
    if(m.status==='damaged' && !done) return {k:'excl',t:'⛔ تالف'+(note?': '+note:'')};
    if(m.status==='pending_draw') return {k:'notready',t:'بانتظار السحب'};
    if(done) return {k:'done',t:'✓ تم العمل — صُنّفت: '+m.blood_type+(m.status==='rejected_positive'?' — 🦠 مصابة':'')};
    // كل وحدة تعمل باستقلال: أي قنينة بلا فصيلة (حتى لو فُصلت أو سبقها فحص) يظهر لها زر «تصنيف»
    return {k:'ready',t:'🕒 قيد العمل'};
  },
  workDate:m=>m.blood_type_date,
  sub:m=>m.bottle_type||'',
  bulkBar:()=>`<div id="cmBulkBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px">
    <span id="cmBulkCount">0 محدد</span>
    <div style="display:flex;gap:6px">
      <button class="btn" style="background:#0369A1;color:#fff;border:none" onclick="openBulkClassificationModal()"><i class="ti ti-check"></i> تصنيف جماعي</button>
      <button class="btn" style="background:#374151;color:#fff;border:none" onclick="document.querySelectorAll('.cm-chk').forEach(c=>c.checked=false);updateCmBulkBar()">إلغاء التحديد</button>
    </div></div>`,
  editLabel:'الفصيلة',
  // تعديل الفصيلة: متاح ما دامت القنينة لم تُجهَّز ولم تُتلف رسمياً (قيد المخزن المؤقت، بالرصيد، مفصولة، أو مصابة)
  edit(m){ return (m.blood_type && (CLS_EDITABLE.includes(m.status) || (m.status==='damaged' && m.serology_result==='Positive'))) ? `uwChoose('classification','${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','${m.draw_date||''}')` : ''; },
  actions(m,st,ctx){
    if(st.k==='ready') return `<button class="btn btn-p" onclick="openClassificationModal('${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','${m.draw_date||''}')"><i class="ti ti-droplet"></i> تصنيف</button>`;
    return '';
  },
  // سجلات بلا استمارة: قديمة (بأسماء) + قناني الحملات (مجلدات باسم الحملة)
  // v357: المصابة (rejected_positive) تظهر في أرشيف الحملة بعلامتها ولو لم تُصنَّف — لا يُطلب عمل عليها وتُحتسب الحملة مُنجَزة
  campArch:{ kind:'classification', filter:q=>q.or('blood_type.not.is.null,status.eq.rejected_positive'), noPen:r=>r.status==='rejected_positive'&&!r.blood_type,
    sub:r=>(r.blood_type?'🩸 <bdi dir="ltr">'+esc(r.blood_type)+'</bdi>':'')+(r.status==='rejected_positive'?(r.blood_type?' — ':'')+'🦠 مصابة'+(r.blood_type?'':' — لا يُطلب تصنيفها'):'') },
  async legacy(){
    // v358: الاستعلامان يُرسلان معاً (كانا متتابعين فيتضاعف زمن فتح القسم)
    const _pA=db.from('blood_donations')
      .select('id,bottle_number,bottle_type,donor_id,draw_date,campaign_name,status,donors(full_name)')
      .eq('status','pending_lab').is('blood_type',null).eq('is_deleted',false).is('collection_form_id',null).is('parent_donation_id',null)
      .order('created_at',{ascending:true});
    // قناني الحملات التي تجاوزت «بانتظار المختبر» دون تصنيف (مفصولة قبل التصنيف، أو مصابة): الوحدات مستقلة، فتبقى تظهر هنا لتُصنَّف
    const _pB=db.from('blood_donations')
      .select('id,bottle_number,bottle_type,donor_id,draw_date,campaign_name,status,donors(full_name)')
      .is('donor_id',null).not('campaign_name','is',null).in('status',['pending_release','in_stock','separated','rejected_positive']).is('blood_type',null)
      .eq('is_deleted',false).is('collection_form_id',null).is('parent_donation_id',null).order('bottle_number',{ascending:true});
    const[{data:dA},rB]=await Promise.all([_pA,_pB.then(x=>x,()=>({error:true}))]);
    const dB=(rB&&!rB.error&&rB.data)||[];
    const data=[...(dA||[]),...dB];
    const seen=new Set(), rows=data.filter(r=>{ const k=(r.donor_id||r.campaign_name)+'|'+r.bottle_number; if(seen.has(k)) return false; seen.add(k); return true; });
    if(!rows.length) return '';
    const row=r=>`<div class="flow-card">
      ${r.status==='rejected_positive'?'':`<input type="checkbox" class="cm-chk" value="${r.id}" data-bn="${r.bottle_number||''}" onclick="updateCmBulkBar()" style="width:18px;height:18px;flex-shrink:0">`}
      <div class="fc-av">${BAG}</div>
      <div style="flex:1"><div class="fc-name fc-bn">${r.bottle_number||'—'}</div><div class="fc-sub fc-dn">${esc(r.donors?.full_name||'—')} | ${r.bottle_type}${r.status==='rejected_positive'?' | 🦠 مصابة — لا يُطلب عمل عليها':(r.status&&r.status!=='pending_lab'?' | '+esc(AUDIT_STATUS_LABELS[r.status]||r.status):'')}</div></div>
      ${r.status==='rejected_positive'?'':`<div class="fc-act"><button class="btn btn-p" onclick="openClassificationModal('${r.id}','${sq(r.donors?.full_name)}','${r.bottle_number||''}','${r.draw_date||''}')"><i class="ti ti-droplet"></i> تصنيف</button></div>`}</div>`;
    const camp=rows.filter(r=>!r.donor_id), old=rows.filter(r=>r.donor_id);
    return '<div id="cmBulkBar-l" style="display:none"></div>'
      + FV.folders(camp,{isInf:r=>r.status==='rejected_positive',chk:'cm-chk',onSel:'updateCmBulkBar',bulkFn:'openBulkClassificationModal()',bulkLabel:'تصنيف جماعي للمحدد',row})
      + (old.length?'<div style="margin:14px 0 6px;font-weight:700;color:#6B7280">بدون استمارة (سجلات قديمة)</div>'+old.map(row).join(''):'');
  }
};
async function loadClassification(){ await FV.show(CLS_FV); }

function updateCmBulkBar(){
  syncSelAll('cm-chk');
  const n=document.querySelectorAll('.cm-chk:checked').length;
  const bar=G('cmBulkBar'); if(!bar) return;
  bar.style.display=n?'flex':'none';
  if(n) G('cmBulkCount').textContent=n+' محدد';
}

function openBulkClassificationModal(){
  const ids=[...document.querySelectorAll('.cm-chk:checked')].map(c=>c.value);
  if(!ids.length){ toast('يرجى تحديد قنينة واحدة على الأقل','error'); return; }
  G('bcm-ids').value=ids.join(',');
  G('bcm-info').innerHTML=ids.length+' قنينة محددة'+bbNumsHtml(ids);
  G('bcm-bt').value=''; bbBtInit('bcm-bt');
  G('bulkCmModal').classList.add('on');
}

async function confirmBulkClassification(){
  const ids=G('bcm-ids').value.split(',').filter(Boolean);
  const bt=G('bcm-bt').value;
  if(!bt){ toast('يرجى اختيار فصيلة الدم','error'); return; }
  load(true);
  try{
    for(const id of ids){
      await applyLabUpdate(id, {blood_type:bt});
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:ids[0],new_values:{bulk_classification_count:ids.length,blood_type:bt}});
    toast('✅ تم تصنيف '+ids.length+' قنينة بفصيلة '+bt,'success',4000);
    G('bulkCmModal').classList.remove('on');
    await FV.refresh('classification');
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

async function openClassificationModal(id,name,bn,drawDate,curBt){
  _cmEditOld = curBt || null;
  { const t=document.querySelector('#cmModal .modal-title'); if(t) t.innerHTML = curBt ? '<i class="ti ti-edit"></i> تعديل الفصيلة' : '<i class="ti ti-droplet"></i> تصنيف الفصيلة'; }
  G('cm-id').value=id;
  G('cm-donor-name').textContent=name;
  G('cm-bnum-big').textContent=bn||'—';
  G('cm-draw-date').textContent=drawDate?fd(drawDate):'—';
  G('cm-bt').value=curBt||''; bbBtInit('cm-bt');
  G('cmModal').classList.add('on');
}

// Checks whether entering `newBt` for this donation would contradict an already-established
// blood type — either for this exact donor, or for a likely duplicate donor record (same
// normalized name + birth year, different donor_id — the kind of duplicate a manually-typed
// reception used to create before the matching fix in reception.js).
async function checkBloodTypeConsistency(donationId, newBt){
  const{data:cur}=await db.from('blood_donations').select('donor_id,donors(full_name,birth_year)').eq('id',donationId).single();
  if(!cur?.donor_id) return null;
  const donorName=cur.donors?.full_name, birthYear=cur.donors?.birth_year;

  // 1) same donor, another donation with a different established blood type
  const{data:sameDonor}=await db.from('blood_donations')
    .select('blood_type,donation_date')
    .eq('donor_id',cur.donor_id).eq('is_deleted',false).not('blood_type','is',null).neq('id',donationId)
    .order('donation_date',{ascending:false}).limit(5);
  const mismatchSame=(sameDonor||[]).find(r=>r.blood_type && r.blood_type!==newBt);
  if(mismatchSame) return {establishedType:mismatchSame.blood_type, establishedDate:mismatchSame.donation_date, donorName, isDuplicateDonor:false};

  // 2) possible duplicate donor record (same normalized name + birth year, different donor_id)
  if(donorName && birthYear){
    const firstWord=donorName.trim().split(/\s+/)[0];
    if(firstWord.length>2){
      const{data:candidates}=await db.from('donors').select('id,full_name')
        .eq('is_deleted',false).eq('birth_year',birthYear).ilike('full_name','*'+firstWord+'*')
        .neq('id',cur.donor_id).limit(10);
      const norm=s=>normalizeAr((s||'').replace(/\s+/g,' '));
      const nmNorm=norm(donorName);
      const dupIds=(candidates||[]).filter(c=>norm(c.full_name)===nmNorm).map(c=>c.id);
      if(dupIds.length){
        const{data:dupDonations}=await db.from('blood_donations')
          .select('blood_type,donation_date')
          .in('donor_id',dupIds).eq('is_deleted',false).not('blood_type','is',null)
          .order('donation_date',{ascending:false}).limit(5);
        const mismatchDup=(dupDonations||[]).find(r=>r.blood_type && r.blood_type!==newBt);
        if(mismatchDup) return {establishedType:mismatchDup.blood_type, establishedDate:mismatchDup.donation_date, donorName, isDuplicateDonor:true};
      }
    }
  }
  return null;
}

// Shows the conflict as a blocking choice (not a silent auto-correct or a plain toast) — blood
// type is too safety-critical to decide automatically either way; the lab staff looking at the
// actual sample makes the final call, this just makes sure they're making it with full context.
function confirmBloodTypeConflict(conflict, newBt){
  return new Promise(resolve=>{
    const dupNote = conflict.isDuplicateDonor
      ? '<div style="margin-top:8px;font-size:14px;color:#B45309">⚠️ هذا على الأغلب سجل متبرع مكرر لنفس الشخص (نفس الاسم وسنة التولد بمعرّف مختلف) — يفضّل توحيد السجلين لاحقاً.</div>' : '';
    G('bctText').innerHTML = 'هذا المتبرع ('+esc(conflict.donorName||'')+') له تبرع سابق بتاريخ <b>'+fd(conflict.establishedDate)+'</b> وفصيلته المثبتة وقتها كانت <b>'+conflict.establishedType+'</b> — مختلفة عن الفصيلة اللي أدخلتها الآن (<b>'+newBt+'</b>).'+dupNote;
    G('bloodTypeConflictModal').classList.add('on');
    G('bctProceedBtn').onclick = ()=>{ G('bloodTypeConflictModal').classList.remove('on'); resolve(true); };
    G('bctCancelBtn').onclick  = ()=>{ G('bloodTypeConflictModal').classList.remove('on'); resolve(false); };
  });
}

async function saveClassification(){
  const id=G('cm-id').value, bt=G('cm-bt').value;
  if(!bt){ toast('يرجى اختيار فصيلة الدم','error'); return; }
  const editOld=_cmEditOld;
  if(editOld && editOld===bt){ toast('الفصيلة لم تتغير','warning'); return; }
  load(true);
  try{
    if(IS_ONLINE){
      // Blood-type consistency check — this only runs while online since it needs to read
      // other real records to compare against. Checks two things, both from real prior data:
      //   1) does THIS donor (by donor_id) already have an established blood type elsewhere
      //      that differs from what's being entered now?
      //   2) does another donor RECORD that matches this one's name + birth year (a likely
      //      duplicate donor record, e.g. created because a past reception was typed by hand
      //      instead of picked from the suggestion list) have a differing established type?
      // Either way, a mismatch is flagged but never silently blocks — the final call always
      // stays with the lab staff actually looking at the sample.
      const conflict = await checkBloodTypeConsistency(id, bt);
      if(conflict){
        const proceed = await confirmBloodTypeConflict(conflict, bt);
        if(!proceed){ load(false); return; }
      }
    }
    if(!IS_ONLINE){
      // Offline: queue the field update — same reasoning as virology's offline path, the
      // completion/rejection decision needs the real server state and is only made for real
      // when syncQueue() replays this through applyLabUpdate() once back online.
      await enqueueOp('lab', {donation_id:id, fieldUpdates:{blood_type:bt, blood_type_date:labToday()}});
      if(editOld){ try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,old_values:{blood_type:editOld},new_values:{blood_type:bt,note:'تعديل فصيلة (بدون اتصال)'}}); }catch(e){} }
      try{ if(window.bbm) await bbm.applyLocal('blood_donations',[['update',[{blood_type:bt, blood_type_date:labToday()}]],['eq',['id',id]]]); }catch(e){}
      const q = await getPendingQueue();
      updateOfflineBar('offline', q.length+' عملية معلّقة');
      toast('💾 حُفظ بدون اتصال — سيُرسل تلقائياً عند عودة الإنترنت','warning',5000);
      G('cmModal').classList.remove('on');
      await FV.refresh('classification');
      load(false);
      return;
    }
    const{complete,effSer,final}=await applyLabUpdate(id, {blood_type:bt});
    if(editOld){
      await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,old_values:{blood_type:editOld},new_values:{blood_type:bt,note:'تعديل الفصيلة'}});
      toast('✅ عُدّلت الفصيلة من '+editOld+' إلى '+bt,'success',4000);
      G('cmModal').classList.remove('on');
      _cmEditOld=null;
      await FV.refresh('classification');
      return;
    }
    if(final){
      toast('✅ سُجّلت فصيلة القنينة: '+bt,'success',4000);
    } else if(complete && effSer==='Positive'){
      toast('⚠️ نتيجة الفحص موجبة — تم نقل المتبرع للمرفوضين دائماً','warning',5000);
    } else if(complete){
      toast('✅ اكتمل التصنيف — القنينة أُضيفت للخزين','success',4000);
    } else {
      toast('✅ تم حفظ الفصيلة — بانتظار وحدة الفيروسات','success',4000);
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,new_values:{blood_type:bt}});
    G('cmModal').classList.remove('on');
    await FV.refresh('classification');
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}


// اختيار الفصيلة بأزرار: صف علوي للموجبة (A+ve ...) وصف سفلي للسالبة، و«ve» صغيرة أسفل يمين الفصيلة.
// الـ<select> الأصلي يبقى مخفياً ويحمل القيمة، فباقي الكود لا يتغير.
function bbBtInit(id){
  const sel=G(id); if(!sel) return;
  let w=G(id+'-pk');
  if(!w){
    sel.style.display='none';
    w=document.createElement('div'); w.id=id+'-pk';
    w.style.cssText='display:grid;gap:8px;direction:ltr';
    const mk=(arr,neg)=>`<div style="display:grid;grid-template-columns:repeat(4,1fr);gap:8px">${arr.map(t=>`<button type="button" data-v="${t}" onclick="bbBtPick('${id}','${t}')" style="position:relative;min-height:54px;border-radius:12px;font-family:inherit;font-weight:800;font-size:22px;cursor:pointer;border:2px solid ${neg?'#2563EB':'#BE123C'};background:#fff;color:${neg?'#2563EB':'#BE123C'}">${t.replace(/[+-]/,'')}${neg?'−':'+'}<sub style="position:absolute;right:7px;bottom:5px;font-size:11px;font-weight:700;line-height:1">ve</sub></button>`).join('')}</div>`;
    w.innerHTML=mk(['A+','B+','O+','AB+'],false)+mk(['A-','B-','O-','AB-'],true);
    sel.parentNode.insertBefore(w,sel.nextSibling);
  }
  bbBtSync(id);
}
function bbBtPick(id,v){ const s=G(id); if(s) s.value=v; bbBtSync(id); }
function bbBtSync(id){
  const v=G(id)?.value||'', w=G(id+'-pk'); if(!w) return;
  w.querySelectorAll('button').forEach(b=>{
    const on=b.dataset.v===v, neg=b.dataset.v.endsWith('-'), c=neg?'#2563EB':'#BE123C';
    b.style.background=on?c:'#fff'; b.style.color=on?'#fff':c;
  });
}
