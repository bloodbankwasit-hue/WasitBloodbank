// ================================================================
// WORKFLOW — DRAW (السحب)
// ================================================================
// Draw and Trima share the same confirm modal; refresh whichever screen opened it.
async function reloadDrawView(){
  if(G('s-trima')?.classList.contains('on') && typeof FV!=='undefined') await FV.refresh('trima');
  else if(typeof FV!=='undefined') await FV.refresh('draw');
  else await loadDraw();
}
// قائمة السحب: تعرض الاستمارات (ريفيوس + بقية الأنواع) بدل قائمة أسماء طويلة — راجع forms-view.js
const DRAW_FV = {
  unit:'draw', undoKind:'draw', undoExcl:true, host:'drawList', get groups(){ return bbFormGroupIds(['T']); }, chk:'dr-chk', onSel:'updateDrawBulkBar', bigBottle:false, noInfect:true,
  stateOf(m){
    const note=(m.bottle_note||'').replace(/^رفض طبي:\s*/,'');
    if(m.exit_reason==='medical_reject') return {k:'excl',t:'⛔ قنينة تالفة أثناء السحب'+(note?' — '+note:'')};
    if(m.status==='damaged') return {k:'excl',t:'⛔ تالف أثناء السحب'+(note?': '+note:'')};
    if(m.status==='pending_draw' && !m.is_deleted) return {k:'ready',t:'🕒 قيد العمل'};
    return {k:'done',t:'✓ تم العمل — تم السحب'+(m.draw_date?' — '+fd(m.draw_date):'')};
  },
  workDate:m=>m.draw_date, nameClick:m=>"openEditDonation('"+m.id+"'"+(m.status==='pending_draw'&&!m.is_deleted?'':',{noEdit:true}')+")",
  sub:m=>'قنينة: '+(m.bottle_number||'—')+' ('+(m.bottle_type||'—')+') | '+(m.donation_type||''),
  bulkBar:()=>`<div id="drawBulkBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px">
      <span id="drawBulkCount">0 محدد</span>
      <div style="display:flex;gap:6px">
        <button class="btn" style="background:#BE123C;color:#fff;border:none" onclick="openBulkDrawModal()"><i class="ti ti-check"></i> تأكيد السحب للمحدد</button>
        <button class="btn" style="background:#374151;color:#fff;border:none" onclick="document.querySelectorAll('.dr-chk').forEach(c=>c.checked=false);updateDrawBulkBar()">إلغاء التحديد</button>
      </div></div>`,
  editLabel:'السحب',
  edit(m,st){ return (st.k==='done'||st.k==='excl') ? `uwChoose('draw','${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','')` : ''; },
  actions(m,st,ctx){
    const eye=`<button class="btn" onclick="openEditDonation('${m.id}'${(st.k==='ready'||ctx.canEdit)?'':',{noEdit:true}'})" title="معاينة البيانات"><i class="ti ti-eye"></i></button>`;
    if(st.k==='ready' && !ctx.archive) return eye+`
        <button class="btn btn-p" onclick="openDrawModal('${m.id}','${sq(m.full_name)}','${m.donation_type}','${m.bottle_number||''}','${m.bottle_type||''}')"><i class="ti ti-droplet"></i> سحب</button>`;
    return eye;
  },
  // سجلات قديمة بلا استمارة (قبل تفعيل الاستمارات) تبقى ظاهرة حتى لا يضيع أي اسم
  async legacy(){
    const{data}=await db.from('blood_donations')
      .select('id,donation_type,bottle_number,bottle_type,donors(full_name)')
      .eq('status','pending_draw').eq('is_deleted',false).is('collection_form_id',null).neq('bottle_type','تريما')
      .order('created_at',{ascending:true});
    if(!data||!data.length) return '';
    return '<div style="margin:14px 0 6px;font-weight:700;color:#6B7280">بدون استمارة (سجلات قديمة)</div>'+data.map(r=>`<div class="flow-card">
      <span style="width:18px"></span><div class="fc-av">${BAG}</div>
      <div style="flex:1"><div class="fc-name">${esc(r.donors?.full_name||'—')}</div><div class="fc-sub">قنينة: ${r.bottle_number||'—'} (${r.bottle_type||'—'}) | ${r.donation_type}</div></div>
      <div class="fc-act"><button class="btn" onclick="openEditDonation('${r.id}')" title="معاينة"><i class="ti ti-eye"></i></button>
      <button class="btn btn-p" onclick="openDrawModal('${r.id}','${sq(r.donors?.full_name)}','${r.donation_type}','${r.bottle_number||''}','${r.bottle_type||''}')"><i class="ti ti-droplet"></i> سحب</button></div></div>`).join('');
  }
};
async function loadDraw(){ await FV.show(DRAW_FV); }

function updateDrawBulkBar(){
  syncSelAll('dr-chk');
  const n=document.querySelectorAll('.dr-chk:checked').length;
  const bar=G('drawBulkBar'); if(!bar) return;
  bar.style.display=n?'flex':'none';
  if(n) G('drawBulkCount').textContent=n+' محدد';
}
function openBulkDrawModal(){
  const ids=[...document.querySelectorAll('.dr-chk:checked')].map(c=>c.value);
  if(!ids.length){ toast('يرجى تحديد متبرع واحد على الأقل','error'); return; }
  G('bdm-ids').value=ids.join(',');
  G('bdm-info').innerHTML=ids.length+' متبرع محدد — سيُسجَّل نجاح السحب للكل بنفس التاريخ (لا يشمل قناني التريما)'+bbNumsHtml(ids);
  G('bdm-date').value=bbToday();
  G('bulkDrawModal').classList.add('on');
}
async function confirmBulkDraw(){
  const ids=G('bdm-ids').value.split(',').filter(Boolean);
  const draw=G('bdm-date').value;
  if(!draw){ toast('يرجى تحديد التاريخ','error'); return; }
  load(true);
  try{
    let okN=0; const bad=[];
    // طلب واحد لجلب كل القناني، ثم التحديثات 6 بالتوازي (بدل 2 طلب لكل اسم بالتسلسل)
    const rows={};
    for(let k=0;k<ids.length;k+=100){
      const{data:rs,error:re}=await db.from('blood_donations').select('id,bottle_type,bottle_number').in('id',ids.slice(k,k+100));
      if(re) throw re;
      (rs||[]).forEach(r=>{ rows[r.id]=r; });
    }
    const one=async id=>{
      const row=rows[id];
      if(!row){ bad.push(id); return; }
      const days=WHOLE_BLOOD_DAYS[row.bottle_type] ?? 45;
      const e=new Date(draw); e.setDate(e.getDate()+days);
      const ur=await db.from('blood_donations').update({draw_date:draw,expiry_date:e.toISOString().split('T')[0],status:'pending_lab'}).eq('id',id).eq('status','pending_draw').select('id');
      if(ur.error || (!ur._queued && (!ur.data || ur.data.length!==1))) bad.push(row.bottle_number||id); else okN++;   // v370: لا نعدّه ناجحاً إن لم يُحدَّث أي صف (الاسم سُحب/حُذف من جهاز آخر)
    };
    for(let k=0;k<ids.length;k+=6) await Promise.all(ids.slice(k,k+6).map(one));
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:ids[0],new_values:{status:'pending_lab',bulk_count:okN}});
    if(bad.length) toast('⛔ لم يُسحب '+bad.length+' من '+ids.length+' ('+bad.slice(0,6).join('، ')+') — راجعها وأعد المحاولة. تم تأكيد '+okN+' فقط','error',10000);
    else toast('✅ تم تأكيد السحب لـ'+okN+' متبرع','success',4000);
    G('bulkDrawModal').classList.remove('on');
    await reloadDrawView();
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

// Bottle type & number are fixed at RECEPTION (not draw's responsibility) — this modal only
// displays them, prominently, alongside the donor's name.
async function openDrawModal(id,name,dtype,bn,btyp){
  if(!window._dmEdit) window._dmWasDamaged=false;
  window._dmEdit=false;
  G('dm-id').value=id;
  G('dm-btyp-val').value=btyp;
  G('dm-donor-name').textContent=name;
  G('dm-bnum-big').textContent=bn||'—';
  G('dm-btyp-sub').textContent=btyp||'—';
  G('dm-draw').value=bbToday();
  G('dm-med-reason').value='سكري';
  G('dm-med-other').value='';
  if(G('dm-note')) G('dm-note').value='';
  G('dm-med-other-grp').style.display='none';
  toggleDmMedSection(false);
  toggleDmDamaged(false);
  const isTrima = btyp==='تريما';
  const trimaSec=G('dm-trima-section'); if(trimaSec) trimaSec.style.display=isTrima?'block':'none';
  const expGrp=G('dm-exp-grp'); if(expGrp) expGrp.style.display=isTrima?'none':'block';
  document.querySelectorAll('input[name="dm-trima-opt"]').forEach(r=>{ r.checked=false; });
  if(G('dm-trima-o3-plt')) G('dm-trima-o3-plt').checked=true; if(G('dm-trima-o3-pc')) G('dm-trima-o3-pc').checked=true;
  calcDmExpiry();
  G('drawModal').classList.add('on');
}

function toggleDmMedSection(show){
  G('dm-med-section').style.display = show?'block':'none';
  G('dm-normal-actions').style.display = show?'none':'grid';
  G('dm-med-actions').style.display = show?'flex':'none';
}

function toggleDmDamaged(show){
  G('dm-normal-actions').style.display = show?'none':'grid';
  G('dm-dmg-actions').style.display = show?'flex':'none';
}

function calcDmExpiry(){
  const draw=G('dm-draw').value; if(!draw) return;
  const bt=G('dm-btyp-val').value;
  if(bt==='تريما') return; // trima's expiry depends on which output is chosen — see confirmDrawSuccess
  const days=WHOLE_BLOOD_DAYS[bt] ?? 45;
  const e=new Date(draw); e.setDate(e.getDate()+days);
  G('dm-exp').value=e.toISOString().split('T')[0];
}

// Outcome 1: normal successful draw. Bottle type & number were already fixed at RECEPTION —
// draw only records that the draw actually happened (date, expiry) and forwards to the lab.
// Trima is a special case: the machine produces its output(s) directly at draw time (no later
// "separation" step), so the draw employee marks which of the two outputs were actually taken,
// and each becomes its own row heading to the lab — the original pending_draw row is marked
// 'separated' just like a normal post-lab separation would.
async function confirmDrawSuccess(){
  const id=G('dm-id').value, draw=G('dm-draw').value;
  if(!draw){ toast('يرجى تحديد تاريخ السحب','error'); return; }
  const btyp=G('dm-btyp-val').value;

  if(btyp==='تريما'){
    // ثلاثة خيارات: 1) صفيحتان  2) صفيحتان + دم مضغوط  3) صفيحة + دم مضغوط — كل قنينة سجل مستقل بنفس رقم السحبة
    const opt=(document.querySelector('input[name="dm-trima-opt"]:checked')||{}).value;
    // الخيار 3 حرّ: صفيحة و/أو دم مضغوط (واحدة من كل نوع كحد أقصى)
    const PLAN={'1':{plt:2,pc:0},'2':{plt:2,pc:1},'3':{plt:(G('dm-trima-o3-plt')&&G('dm-trima-o3-plt').checked)?1:0,pc:(G('dm-trima-o3-pc')&&G('dm-trima-o3-pc').checked)?1:0}}[opt];
    if(!PLAN){ toast('يرجى اختيار ناتج السحبة (أحد الخيارات الثلاثة)','error'); return; }
    if(PLAN.plt+PLAN.pc===0){ toast('في الاختيار الحر حدّد قنينة صفائح أو دم مضغوط (أو الاثنتين)','error'); return; }
    load(true);
    try{
      const{data:parent,error:pe}=await db.from('blood_donations')
        .select('donor_id,bottle_number,bottle_type,donation_type,created_by,collection_form_id')
        .eq('id',id).single();
      if(pe) throw pe;
      const rows=[];
      TRIMA_OUTPUTS.forEach(o=>{
        const n = o.type==='دم مضغوط' ? PLAN.pc : (o.type==='صفائح دموية' ? PLAN.plt : 0);
        const e=new Date(draw); e.setDate(e.getDate()+o.days);
        for(let k=0;k<n;k++) rows.push({
          donor_id:parent.donor_id, bottle_number:parent.bottle_number, bottle_type:parent.bottle_type,
          donation_type:parent.donation_type, component_type:o.type, parent_donation_id:id,
          draw_date:draw, donation_date:draw, expiry_date:e.toISOString().split('T')[0],
          status:'pending_lab', created_by:SES?.user?.id, collection_form_id:null   // سطر واحد فقط بالاستمارة (الأم)؛ المكوّنات لا تُربط بها
        });
      });
      // ترتيب الناتج: الصفائح أولاً ثم الدم المضغوط، وكل قنينة تأخذ حرفاً (I، II، III — أرقام رومانية حتى لا تلتبس بالفصيلة A/B) بنفس رقم السحبة
      rows.sort((a,b)=>(a.component_type==='صفائح دموية'?0:1)-(b.component_type==='صفائح دموية'?0:1));
      rows.forEach((r,i)=>{ r.unit_suffix=['I','II','III'][i]; });
      const{error:ie}=await db.from('blood_donations').insert(rows);
      if(ie && /unit_suffix/.test(ie.message||'')) throw new Error('يلزم تشغيل SQL حروف التريما (trima-letters.sql) في Supabase قبل استعمال الخيارات الثلاثة');
      if(ie) throw ie;
      const{error:ue}=await db.from('blood_donations').update({draw_date:draw,status:'separated'}).eq('id',id);
      if(ue) throw ue;
      await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,new_values:{status:'separated',components:rows.map(r=>r.component_type).join(', ')}});
      toast('✅ تم تسجيل سحب التريما — '+rows.length+' قنينة ('+rows.filter(r=>r.component_type==='صفائح دموية').length+' صفائح'+(rows.some(r=>r.component_type==='دم مضغوط')?' + دم مضغوط':'')+') أُرسلت للمختبر','success',4500);
      G('drawModal').classList.remove('on');
      await reloadDrawView();
    }catch(e){ toast('خطأ: '+e.message,'error'); }
    finally{ load(false); }
    return;
  }

  load(true);
  try{
    const exp=G('dm-exp').value;
    if(!IS_ONLINE){
      // Offline: queue the update instead of blocking — this is a single, well-defined write
      // (draw_date + expiry_date + status) against an already-existing row, so it's safe to
      // replay later exactly like reception's offline path does.
      await enqueueOp('draw', {donation_id:id, draw_date:draw, expiry_date:exp});
      try{ if(window.bbm) await bbm.applyLocal('blood_donations',[['update',[{draw_date:draw,expiry_date:exp,status:'pending_lab'}]],['eq',['id',id]]]); }catch(e){}
      const q = await getPendingQueue();
      updateOfflineBar('offline', q.length+' عملية معلّقة');
      toast('💾 حُفظ بدون اتصال — سيُرسل تلقائياً عند عودة الإنترنت','warning',5000);
      G('drawModal').classList.remove('on');
      await reloadDrawView();
      load(false);
      return;
    }
    const upd={draw_date:draw, expiry_date:exp, status:'pending_lab'};
    if(window._dmWasDamaged){ upd.damage_reason=null; upd.damaged_date=null; upd.bottle_note=null; window._dmWasDamaged=false; }   // تعديل: من «تالفة» إلى «تم السحب»
    const ur=await db.from('blood_donations').update(upd).eq('id',id).select('id');
    if(ur.error) throw ur.error;
    if(!ur._queued && (!ur.data || ur.data.length!==1)){   // v370: لم يُحدَّث أي صف: الاسم لم يعد موجوداً (سُحب أو حُذف من جهاز آخر) — لا نُظهر نجاحاً كاذباً ولا نسجّل في التدقيق
      G('drawModal').classList.remove('on'); toast('⛔ هذا الاسم لم يعد في الاستمارة (سُجّل «لم يتم السحب» أو حُذف) — لم يُسجَّل أي سحب. حدّث الشاشة','error',9000);
      try{ await reloadDrawView(); }catch(e){} return;
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,new_values:{status:'pending_lab'}});
    toast('✅ تم تسجيل السحب — أُرسل للمختبر','success',4000);
    G('drawModal').classList.remove('on');
    // no automatic printing after a draw — printing happens only when the user asks for it
    await reloadDrawView();
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

// Outcome 2: the bottle itself was damaged during the draw. Its number was already assigned
// at reception and stays consumed (a real, physically-labeled bottle was spoiled — it's never
// reused). The donor is not penalized with the full blood-donation wait — checkDonationInterval()
// grants a 14-day window instead whenever the donor's most recent donation has status 'damaged'.
async function confirmDamagedBottle(reason){
  const id=G('dm-id').value, draw=G('dm-draw').value;
  if(!draw){ toast('يرجى تحديد تاريخ السحب','error'); return; }
  if(reason!=='وزن قليل' && reason!=='وزن عالي'){ toast('يرجى اختيار سبب التلف','error'); return; }
  if(!(await bbConfirm('تأكيد: القنينة تالفة ('+reason+')؟ يُسمح لهذا المتبرع بالتبرع مجدداً بعد '+DON_GAP.damaged+' يوماً بدل '+DON_GAP.blood+' يوماً.'))) return;
  load(true);
  try{
    const upd={draw_date:draw, status:'damaged'};
    const userNote=(G('dm-note')?.value||'').trim();
    const note='سبب التلف: '+reason+(userNote?' — '+userNote:'');
    upd.bottle_note=note;
    upd.damage_reason=reason;   // 'وزن قليل' | 'وزن عالي' — feeds the damaged-store statistics
    upd.damaged_date=draw;
    const{error}=await db.from('blood_donations').update(upd).eq('id',id);
    if(error) throw error;
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,new_values:{status:'damaged',bottle_note:note||null}});
    toast('⚠️ سُجّلت القنينة كتالفة — يُسمح بالتبرع مجدداً بعد أسبوعين','warning',5500);
    G('drawModal').classList.remove('on');
    await reloadDrawView();
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

// Outcome 3: the donor turns out to be medically ineligible (discovered by the draw staff's
// questioning, e.g. diabetes/hypertension) before any blood was actually drawn. Unlike the
// other two outcomes, a bottle number WAS already consumed at reception (before this was
// known) — since no blood was ever taken, we release it back into a reuse pool
// (bottle_number_pool) instead of wasting it or risking a duplicate by rewinding the shared
// sequence counter. The next donor of the same bottle type gets this number first, and the
// main sequence continues untouched from wherever it currently is.
async function confirmMedicalReject(){
  const id=G('dm-id').value;
  const reasonSel=G('dm-med-reason').value;
  const other=G('dm-med-other').value.trim();
  if(reasonSel==='أخرى' && !other){ toast('يرجى توضيح السبب','error'); return; }
  const reason = reasonSel==='أخرى' ? other : reasonSel;
  if(!(await bbConfirm('تأكيد رفض المتبرع مؤقتاً — السبب: '+reason+'؟'))) return;
  load(true);
  try{
    const{data:d}=await db.from('blood_donations').select('donor_id,bottle_number,bottle_type,donors(full_name)').eq('id',id).single();
    const donorName = d?.donors?.full_name || '';
    const{error:rejErr}=await db.from('rejected_donors').insert({
      full_name:donorName, rejection_reason:reason,
      rejection_date:bbToday(), rejection_type:'مؤقت',
      created_by:SES?.user?.id
    });
    if(rejErr){
      console.error('rejected_donors insert failed:', rejErr);
      toast('⚠️ فشلت إضافة '+donorName+' لقائمة المرفوضين تلقائياً — أضفه يدوياً حالاً!','error',10000);
    }
    { const{error:ne}=await db.from('blood_donations').update({bottle_note:'رفض طبي: '+reason}).eq('id',id);
      if(ne) toast('⚠️ لم يُحفظ سبب الرفض على القنينة: '+ne.message,'error',7000); }
    const{error}=await markDonationExit(id,'medical_reject');
    if(error) throw error;
    // release the number only AFTER the exit really succeeded (never leave a number in the pool and on a live record)
    if(d?.bottle_number && d?.bottle_type){
      await releaseBottleNumber(d.bottle_type,d.bottle_number);
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id,new_values:{status:'rejected_medical',reason,released_bottle:d?.bottle_number}});
    await cacheRejectedDonors();
    toast('⛔ تم رفض المتبرع مؤقتاً — رقم القنينة '+(d?.bottle_number||'')+' أُعيد لإعادة الاستخدام','warning',5500);
    G('drawModal').classList.remove('on');
    await reloadDrawView();
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}



// تعديل نتيجة السحب (قلم الاستمارة): الانتقال بين «تم السحب» و«قنينة تالفة» و«لم يتم السحب» حتى بعد زمن طويل،
// ما دامت القنينة لم تُفحص ولم تُصنَّف ولم تُفصل. المرفوضة طبياً (لم يتم السحب) تُرجَّع أولاً لحالة «بانتظار السحب».
async function drawEditOpen(id,name,dtype,bn,btyp,status,exitReason){
  try{
    window._dmWasDamaged=false;
    if(exitReason==='medical_reject'){
      if(!(await bbConfirm('هذه القنينة مرفوضة طبياً (لم يتم السحب) وأُعيد رقمها. هل تريد إرجاعها إلى «بانتظار السحب» لتغيير النتيجة؟'))) return;
      load(true);
      let res; try{ res=await db.rpc('restore_medical_reject',{p_id:id}); } finally{ load(false); }
      if(res.error){
        if(/restore_medical_reject|PGRST202|could not find/i.test((res.error.code||'')+' '+(res.error.message||''))) toast('يلزم تشغيل SQL دالة الإرجاع (restore_medical_reject) أولاً','error',7000);
        else toast('خطأ: '+res.error.message,'error');
        return;
      }
      if(!res.data || !res.data.ok){
        toast(res.data && res.data.reason==='number_reused' ? 'تعذّر الإرجاع: رقم القنينة أُعطي لمتبرع آخر' : 'تعذّر الإرجاع: '+((res.data&&res.data.reason)||'سجل غير مناسب'),'error',6000);
        return;
      }
      await reloadDrawView();
    } else {
      const{data:r}=await db.from('blood_donations').select('status,serology_result,blood_type').eq('id',id).single();
      if(!r || !['pending_lab','damaged','pending_draw'].includes(r.status) || r.serology_result || r.blood_type){
        toast('تجاوزت القنينة مرحلة السحب (فُحصت أو صُنّفت أو فُصلت) فلا يمكن تغيير نتيجة السحب','warning',6000); return;
      }
      window._dmWasDamaged = r.status==='damaged';
    }
    window._dmEdit=true;
    await openDrawModal(id,name,dtype,bn,btyp);
  }catch(e){ toast('خطأ: '+e.message,'error'); }
}
