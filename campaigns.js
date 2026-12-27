// تجميع بالأيام: عنوان التاريخ + خط ثم عمليات اليوم (الأحدث أولاً)
window.bbDayList=window.bbDayList||function(list,dateOf,card){
  const m=new Map(); (list||[]).forEach(x=>{ const d=String(dateOf(x)||'').slice(0,10); (m.get(d)||m.set(d,[]).get(d)).push(x); });
  return [...m.keys()].sort().reverse().map(d=>{ const p=d.split('-'); const t=p.length===3?(p[2]+'/'+p[1]+'/'+p[0]):'بدون تاريخ';
    return '<div style="display:flex;align-items:center;gap:8px;margin:18px 0 10px;padding-bottom:6px;border-bottom:2px solid #1E1B4B"><b style="font-size:15.5px;color:#1E1B4B">📅 '+t+'</b><span style="font-size:12px;color:#6B7280;background:#F3F4F6;border-radius:10px;padding:1px 8px">'+m.get(d).length+'</span></div>'+m.get(d).map(card).join(''); }).join('');
};
// ================================================================
// WORKFLOW — SEPARATION BOARD (الفصل) — 2-level drill-down: bottle type (مفلتر/رباعي/...) →
// list of that type's bottles. Going back a level is handled by the top "رجوع" button (goBack()).
// ================================================================
let _sepSelectedType = null, _sepLevel = 1;

function _sepShowLevel(n){
  _sepLevel = n;
  const g1=G('sepTypeGrid'), g3=G('sepBoardList'), g4=G('sepStatsPane'), gb=G('sepStatsBtn');
  if(g1) g1.style.display = 'none';
  if(g3) g3.style.display = (n===1||n===2) ? '' : 'none';
  if(g4) g4.style.display = n===3 ? '' : 'none';
  if(gb) gb.style.display = n===1 ? '' : 'none';      // the statistics button lives on the first level only
  const g2=G('sepBulkBar'); if(g2 && n!==2) g2.style.display='none'; // bulk bar only relevant inside a type's list
}

// تعديل فصل قنينة مفصولة: تعرض المكوّنات الحالية ويمكن تغييرها وحفظها؛ تنعكس تلقائياً على كل الأقسام (المكوّنات القديمة تُلغى والجديدة تظهر).
// الممنوع الوحيد: إذا جُهِّزت القنينة (dispatched). التنفيذ كله بدالة السيرفر edit_separation (ملف edit_separation.sql).
async function sepEditOpen(id,num){
  let m=G('sepEditModal');
  if(!m){ m=document.createElement('div'); m.id='sepEditModal'; m.className='overlay'; m.style.zIndex=8300; m.onclick=e=>{ if(e.target===m) m.classList.remove('on'); }; document.body.appendChild(m); }
  const show=h=>{ m.innerHTML='<div class="modal" style="max-width:460px"><div style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px"><b>تعديل فصل القنينة '+esc(String(num))+'</b><button class="btn" onclick="G(\'sepEditModal\').classList.remove(\'on\')">✕</button></div><div style="padding:4px 16px 16px">'+h+'</div></div>'; m.classList.add('on'); };
  show('<div class="empty"><p>جاري التحميل…</p></div>');
  try{
    const{data:par,error:pe}=await db.from('blood_donations').select('bottle_type,blood_type,draw_date').eq('id',id).single(); if(pe) throw pe;
    const{data:kids,error}=await db.from('blood_donations').select('component_type,status,expiry_date').eq('parent_donation_id',id).eq('is_deleted',false); if(error) throw error;
    const cur={}; (kids||[]).forEach(k=>{ cur[k.component_type]=k; });
    const dm=typeof bbDmy==='function'?bbDmy:(x=>x);
    let h='<div style="color:#6B7280;margin-bottom:8px">نوع القنينة: <b>'+esc(par.bottle_type||'—')+'</b> — الفصيلة: <b>'+esc(par.blood_type||'—')+'</b> — السحب: <b>'+(par.draw_date?dm(par.draw_date):'—')+'</b></div>';
    if((kids||[]).some(k=>k.status==='dispatched')){
      h+=(kids||[]).map(k=>'<div style="padding:8px 10px;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:6px"><b>'+esc(k.component_type)+'</b> — '+esc((typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[k.status])||k.status)+'</div>').join('')
        +'<div style="color:#991B1B;font-weight:700;margin-top:8px">⛔ لا يمكن التعديل: تم تجهيز القنينة.</div>';
      show(h); return;
    }
    const rules=(COMPONENT_RULES[par.bottle_type]||[]).map(r=>({type:r.type,days:r.days}));
    Object.keys(cur).forEach(t=>{ if(!rules.some(r=>r.type===t)){ const k=cur[t]; const d=(k.expiry_date&&par.draw_date)?Math.round((new Date(k.expiry_date)-new Date(par.draw_date))/86400000):0; rules.push({type:t,days:d}); } });
    h+=rules.map(r=>{ const k=cur[r.type];
      return '<label style="display:flex;align-items:center;gap:8px;padding:10px 12px;border:1.5px solid #E5E7EB;border-radius:10px;margin-bottom:7px;cursor:pointer"><input type="checkbox" class="sed-c" value="'+esc(r.type)+'" data-days="'+r.days+'"'+(k?' checked':'')+' style="width:18px;height:18px"><span style="font-weight:700">'+esc(r.type)+'</span><span style="color:#757575;font-size:14px;margin-right:auto">'+(k?esc((typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[k.status])||k.status):'غير موجود حالياً')+'</span><label style="display:flex;align-items:center;gap:4px;color:#7F1D1D;font-weight:700;font-size:14px" onclick="event.stopPropagation()"><input type="checkbox" class="sed-d" value="'+esc(r.type)+'"'+(k&&k.status==='damaged'?' checked':'')+' style="width:17px;height:17px"> تالف</label></label>'; }).join('');
    h+='<div style="display:flex;gap:8px;margin-top:10px"><button class="btn btn-p" style="flex:1;justify-content:center" onclick="sepEditSave(\''+id+'\',\''+esc(String(num))+'\')"><i class="ti ti-device-floppy"></i> حفظ التعديل</button><button class="btn" style="flex:1;justify-content:center" onclick="G(\'sepEditModal\').classList.remove(\'on\')">إبقاء بدون تغيير</button></div>'
      +'<div style="font-size:12.5px;color:#6B7280;margin-top:8px">المكوّن غير المحدد يُلغى من كل الأقسام، والمحدد الجديد يظهر فيها.</div>';
    show(h);
  }catch(e){ show('<div style="color:#B91C1C">تعذر التحميل: '+esc(e.message||String(e))+'</div>'); }
}
async function sepEditSave(id,num){
  if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE){ toast('تعديل الفصل يحتاج اتصالاً بالإنترنت','error'); return; }
  const dmg=new Set([...document.querySelectorAll('#sepEditModal .sed-d:checked')].map(x=>x.value));
  const comps=[...document.querySelectorAll('#sepEditModal .sed-c:checked')].map(c=>({type:c.value,days:parseInt(c.dataset.days)||0,damaged:dmg.has(c.value)}));
  if(!comps.length){ toast('اختر مكوّناً واحداً على الأقل','error'); return; }
  if(!(await bbConfirm('حفظ تعديل فصل القنينة '+num+'؟\nالمكوّنات الجديدة: '+comps.map(c=>c.type+(c.damaged?' (تالف)':'')).join('، ')))) return;
  load(true);
  try{
    const{error}=await db.rpc('edit_separation',{p_parent:id,p_components:comps});
    if(error){ if(/edit_separation|PGRST202|could not find/i.test((error.code||'')+' '+(error.message||''))) throw new Error('شغّل ملف edit_separation.sql في Supabase أولاً'); throw error; }
    G('sepEditModal').classList.remove('on');
    toast('✅ تم تعديل فصل القنينة '+num+' وانعكس على كل الأقسام','success',5000);
    if(typeof loadSeparationList==='function') await withScrollPreserved(()=>loadSeparationList());
  }catch(e){ toast('⛔ '+(e.message||e),'error',8000); }
  finally{ load(false); }
}
// الفصل الآن يعرض الاستمارات (راجع forms-view.js) بدل شبكة أنواع القناني؛ الإحصائيات تبقى بزرها
const SEP_FV = {
  unit:'sep', undoKind:'sep', host:'sepBoardList', get groups(){ return bbFormGroupIds(['T']); }, clientCounts:true, extra:{label:'🟡 مخزن صفيحات الريفيوس المؤقت', fn:'sepPltOpen()'}, chk:'sep-chk', onSel:'updateSepBulkBar', bigBottle:true,
  // الفصل للدم الكامل فقط (ناتج الفصل لا يدخل هنا)
  // تظهر كل أسماء الاستمارة؛ غير القابلة للفصل (مثل الأحادي) يُكتب أمامها «غير قابلة للفصل»
  filter:m=> (m.component_type||'دم كامل')==='دم كامل' || m.status==='pending_draw' || m.exit_reason==='medical_reject',
  stateOf(m){
    const note=(m.bottle_note||'').replace(/^رفض طبي:\s*/,'');
    if(m.exit_reason==='medical_reject') return {k:'excl',t:'⛔ قنينة تالفة أثناء السحب'+(note?' — '+note:'')};
    if(m.status==='pending_draw') return {k:'notready',t:'بانتظار السحب'};
    if(m.status==='damaged') return {k:'excl',t:'⛔ تالف'+(note?': '+note:'')};
    if(m.status==='rejected_positive') return {k:'excl',t:'🦠 إصابة: '+(m.serology_type||'')};
    if(!COMPONENT_RULES[m.bottle_type]) return {k:'done',t:'⚪ غير قابلة للفصل'};
    if(m.not_separated && m.status!=='separated') return {k:'done',ns:true,t:'🩸 لم تُفصل — دم طبيعي (تُحفظ كدم كامل)'};
    if(m.status==='pending_lab') return {k:'ready',t:m.serology_result==='Negative' ? '✅ فُحصت: سليمة'+(m.blood_type?'':' — بانتظار التصنيف، جاهزة للفصل') : '⏳ لم تُفحص لحد الآن'};
    if(m.status==='pending_release'||m.status==='in_stock') return {k:'ready',t:'🕒 قيد العمل — سليمة وجاهزة للفصل'};
    if(m.status==='separated') return {k:'done',t:'✓ تم العمل — فُصلت'};
    return {k:'done',t:'—'};
  },
  sub:m=>(m.bottle_type||'')+' | '+(m.blood_type||'—'),
  nameClick:m=> m.status==='separated' ? "sepEditOpen('"+m.id+"','"+(m.bottle_number||'')+"')" : '',
  bulkBar:()=>`<div id="sepBulkBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px">
    <span id="sepBulkCount">0 محدد</span>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn" style="background:#0369A1;color:#fff;border:none" onclick="sepBulkSeparate()"><i class="ti ti-git-fork"></i> فصل المحدد</button>
      <button class="btn" style="background:#0F766E;color:#fff;border:none" onclick="sepBulkNotSeparated()"><i class="ti ti-droplet"></i> لم تُفصل</button>
      <button class="btn" style="background:#7F1D1D;color:#fff;border:none" onclick="sepBulkDamage()"><i class="ti ti-trash"></i> تلف المحدد</button>
      <button class="btn" style="background:#374151;color:#fff;border:none" onclick="document.querySelectorAll('.sep-chk').forEach(c=>c.checked=false);updateSepBulkBar()">إلغاء التحديد</button>
    </div></div>`,
  editLabel:'الفصل',
  edit(m){ return m.status==='separated' ? `uwChoose('sep','${m.id}','${sq(m.full_name)}','${m.bottle_number||''}','')` : ''; },
  actions(m,st){
    const bSep=`onclick="openSeparateModalBulk(['${m.id}'],'${m.bottle_type}','${m.bottle_number}')"`;
    if(st.ns) return `<button class="btn btn-p" ${bSep}><i class="ti ti-git-fork"></i> فصل</button>
      <button class="btn" style="background:#F3F4F6;border-color:#6B7280;color:#374151" onclick="undoNotSeparated('${m.id}')"><i class="ti ti-arrow-back-up"></i> تراجع</button>`;
    if(st.k!=='ready') return '';
    return `<button class="btn btn-p" ${bSep}><i class="ti ti-git-fork"></i> فصل</button>
      <button class="btn" style="background:#CCFBF1;border-color:#0F766E;color:#0F766E" onclick="markNotSeparated(['${m.id}'])"><i class="ti ti-droplet"></i> لم تُفصل</button>
      <button class="btn" style="background:#FEE2E2;border-color:#7F1D1D;color:#7F1D1D" onclick="openDamageModal(['${m.id}'])"><i class="ti ti-trash"></i> تلف</button>`;
  },
  campArch:{ kind:'sep', cols:'not_separated', filter:q=>q.or('status.eq.separated,not_separated.eq.true,status.eq.rejected_positive'), noPen:r=>r.status==='rejected_positive', sub:r=>r.status==='rejected_positive'?'🦠 مصابة — لا تُفصل':(r.status==='separated'?'✓ فُصلت':'🩸 لم تُفصل — دم طبيعي') },
  async legacy(){
    // v358: الاستعلامان يُرسلان معاً (كانا متتابعين فيتضاعف زمن فتح القسم)
    const _pM=db.from('blood_donations')
      .select('id,bottle_number,bottle_type,blood_type,status,serology_result,campaign_name,donors(full_name)')
      .in('bottle_type',Object.keys(COMPONENT_RULES)).eq('component_type','دم كامل').eq('is_deleted',false).is('collection_form_id',null)
      .in('status',['pending_lab','pending_release','in_stock']).order('created_at',{ascending:true});
    // قناني الحملات المصابة (فحص موجب): تظهر باسم الحملة مع «إصابة» وبلا أزرار — لا تُفصل
    const _pI=db.from('blood_donations').select('id,bottle_number,bottle_type,blood_type,status,serology_result,serology_type,campaign_name')
      .is('donor_id',null).not('campaign_name','is',null).eq('status','rejected_positive').eq('is_deleted',false).is('collection_form_id',null).is('parent_donation_id',null).order('bottle_number',{ascending:true});
    const[{data},ri]=await Promise.all([_pM,_pI.then(x=>x,()=>({error:true}))]);
    const inf=(ri&&!ri.error&&ri.data)||[];
    const rows=[...(data||[]),...inf]; if(!rows.length) return '';
    const row=r=> r.status==='rejected_positive' ? `<div class="flow-card" style="opacity:.9;border-color:#FCA5A5">
      <div class="fc-av">${BAG}</div>
      <div style="flex:1"><div class="fc-name fc-bn">${r.bottle_number||'—'}</div><div class="fc-sub fc-dn">${r.bottle_type} | ${r.blood_type||'—'} | 🦠 مصابة: ${esc(r.serology_type||'')} — لا يُطلب عمل عليها</div></div></div>` : `<div class="flow-card">
      <input type="checkbox" class="sep-chk" value="${r.id}" data-bn="${r.bottle_number||''}" data-bt="${r.bottle_type}" onclick="updateSepBulkBar()" style="width:18px;height:18px;flex-shrink:0">
      <div class="fc-av">${BAG}</div>
      <div style="flex:1"><div class="fc-name fc-bn">${r.bottle_number||'—'}</div><div class="fc-sub fc-dn">${esc(r.donors?.full_name||'—')} | ${r.bottle_type} | ${r.blood_type||'—'} | ${r.serology_result==='Negative'?'✅ فُحصت: سليمة':'⏳ لم تُفحص لحد الآن'}</div></div>
      <div class="fc-act"><button class="btn btn-p" onclick="openSeparateModalBulk(['${r.id}'],'${r.bottle_type}','${r.bottle_number}')"><i class="ti ti-git-fork"></i> فصل</button>
      <button class="btn" style="border-color:#7F1D1D;color:#7F1D1D" onclick="openDamageModal(['${r.id}'])"><i class="ti ti-trash"></i> تلف</button></div></div>`;
    const camp=rows.filter(r=>r.campaign_name&&!r.donors), old=rows.filter(r=>!(r.campaign_name&&!r.donors));
    return FV.folders(camp,{isInf:r=>r.status==='rejected_positive',chk:'sep-chk',onSel:'updateSepBulkBar',bulkFn:'sepBulkSeparate()',bulkLabel:'فصل المحدد',row})
      + (old.length?'<div style="margin:14px 0 6px;font-weight:700;color:#6B7280">بدون استمارة (سجلات قديمة)</div>'+old.map(row).join(''):'');
  }
};
async function loadSeparationBoard(){ _sepSelectedType=null; _sepShowLevel(1); if(typeof autoMarkExpiredDamaged==='function'){ try{ await autoMarkExpiredDamaged(); }catch(e){} } refreshPltBox(); await FV.show(SEP_FV); }
// بعد فصل/إتلاف: تحديث العرض الحالي مع البقاء داخل نفس الاستمارة
async function loadSeparationList(){ _sepShowLevel(1); refreshPltBox(); await FV.refresh('sep'); }

function sepBulkNotSeparated(){
  const ids=[...document.querySelectorAll('.sep-chk:checked')].map(c=>c.value);
  if(!ids.length){ toast('يرجى تحديد قنينة واحدة على الأقل','error'); return; }
  markNotSeparated(ids);
}
function sepBulkDamage(){
  const checked=[...document.querySelectorAll('.sep-chk:checked')].map(c=>c.value);
  if(!checked.length){ toast('يرجى تحديد قنينة واحدة على الأقل','error'); return; }
  openDamageModal(checked);
}

function updateSepBulkBar(){
  syncSelAll('sep-chk');
  const n=document.querySelectorAll('.sep-chk:checked').length;
  const bar=G('sepBulkBar'); if(!bar) return;
  bar.style.display=n?'flex':'none';
  if(n) G('sepBulkCount').textContent=n+' محدد';
}
function sepBulkSeparate(){
  const checked=[...document.querySelectorAll('.sep-chk:checked')];
  if(!checked.length){ toast('يرجى تحديد قنينة واحدة على الأقل','error'); return; }
  const types=new Set(checked.map(c=>c.dataset.bt));
  if(types.size>1){ sepRunMixed(checked); return; }
  const bt=[...types][0];
  openSeparateModalBulk(checked.map(c=>c.value), bt);
}

// ================================================================
// WORKFLOW — CAMPAIGNS (حملات التبرع)
// ================================================================
let _campKind='volunteer', _campFilter='all';
const CAMP_KIND_LBL={volunteer:'🚐 حملة طوعية',branch:'🏥 حملة فرع'};
function campSetFilter(f){ _campFilter=f; loadCampaigns(); }
async function loadCampaigns(){
  load(true);
  const{data:camps}=await db.from('campaigns').select('*').order('campaign_date',{ascending:false});
  const{data:slots}=await db.from('campaign_slots').select('campaign_id,status');
  load(false);
  const counts={};
  (slots||[]).forEach(s=>{
    counts[s.campaign_id]=counts[s.campaign_id]||{reserved:0,drawn:0,damaged:0,returned:0};
    counts[s.campaign_id][s.status]=(counts[s.campaign_id][s.status]||0)+1;
  });
  const allList=camps||[];
  const list=allList.filter(c=>c.campaign_kind!=='branch');   // ميزة حملات الفروع أُلغيت
  if(!list.length){
    G('campArchiveList').innerHTML='<div class="empty"><i class="ti ti-bus"></i><p>لا توجد حملات مسجّلة بعد</p></div>';
    return;
  }
  G('campArchiveList').innerHTML=bbDayList(list,c=>c.campaign_date,c=>{
    const cnt=counts[c.id]||{reserved:0,drawn:0,damaged:0,returned:0};
    const total=cnt.reserved+cnt.drawn+cnt.damaged+cnt.returned;
    return `<div class="flow-card" onclick="openCampaignTracking('${c.id}','${sq(c.name)}')" style="cursor:pointer">
      <div class="fc-av">🚐</div>
      <div style="flex:1">
        <div class="fc-name">${esc(c.name)}</div>
        <div class="fc-sub">${fd(c.campaign_date)} ${c.location?'| '+esc(c.location):''} | إجمالي: ${total} — بانتظار: ${cnt.reserved} — نجح: ${cnt.drawn} — تالف: ${cnt.damaged}${cnt.returned?' — مرجّع: '+cnt.returned:''}</div>
      </div>
    </div>`;
  });
}

function showAddCampaignForm(kind){
  _campKind = kind==='branch' ? 'branch' : 'volunteer';
  const br=_campKind==='branch';
  G('camp-form-title').innerHTML = br ? '<i class="ti ti-building-hospital"></i> حملة فرع جديدة' : '<i class="ti ti-plus"></i> حملة جديدة';
  G('camp-name-lbl').textContent = br ? 'اسم الفرع *' : 'اسم الحملة *';
  G('camp-name').placeholder = br ? 'مثال: فرع الصويرة' : 'مثال: حملة التبرع — جامعة واسط';
  G('camp-date-lbl').textContent = br ? 'تاريخ الاستلام *' : 'تاريخ الحملة *';
  G('camp-loc-lbl').textContent = br ? 'القضاء / الناحية' : 'المكان / الدائرة';
  G('camp-location').placeholder = br ? 'مثال: قضاء الصويرة' : 'مثال: كلية الهندسة';
  G('camp-range-note').textContent = br ? 'أول رقم وآخر رقم لقناني الفرع المستلمة' : 'أول رقم وآخر رقم لكل قناني الحملة (يجب أن يكون ضمن النطاق المختار)';
  G('camp-name').value=''; G('camp-location').value='';
  G('camp-date').value=bbToday();
  campRangesFill();
  G('campReserveRows').innerHTML='';
  G('camp-tot-from').value=''; G('camp-tot-to').value='';
  addCampReserveRow();
  campPreviewReset();
  G('camp-archive-view').style.display='none';
  G('camp-add-view').style.display='block';
}

// ── نطاقات الحملات: كل نطاق = صف فعّال بجدول bottle_sequences نوعه «الحملات» واسمه بعمود notes، وأنواعه بإعداد seq_ranges ──
let _campRanges=[];
function campRangeLabel(r){ const nm=(r.notes&&r.notes!=='تجديد تلقائي')?r.notes:'نطاق الحملات'; return nm+' ('+r.start_number+'–'+r.end_number+')'; }
function campSelRange(){ const id=G('camp-range')?.value; return _campRanges.find(r=>String(r.id)===String(id))||null; }
function campTypeOptionsHtml(){
  const r=campSelRange(); const types=r?seqrCampTypes(r.id):[];
  if(!types.length) return '<option value="">— اختر النطاق أولاً —</option>';
  return types.map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join('');
}
async function campRangesFill(){
  const sel=G('camp-range'); if(!sel) return;
  sel.innerHTML='<option value="">جاري التحميل…</option>';
  try{
    const r=await db.from('bottle_sequences').select('id,start_number,end_number,notes,created_at,is_active').eq('bottle_type','الحملات').eq('is_active',true).order('created_at',{ascending:true});
    _campRanges=(r&&r.data)||[];
  }catch(e){ _campRanges=[]; }
  sel.innerHTML=_campRanges.length ? '<option value="">— اختر نطاق الحملات —</option>'+_campRanges.map(x=>'<option value="'+esc(x.id)+'">'+esc(campRangeLabel(x))+'</option>').join('')
    : '<option value="">لا يوجد نطاق حملات — أضف من الإعدادات</option>';
  if(_campRanges.length===1){ sel.value=String(_campRanges[0].id); }
  campRangeChanged();
}
function campRangeChanged(){
  const r=campSelRange();
  const h=G('camp-range-hint');
  if(h) h.textContent = r ? ('النطاق المختار: '+r.start_number+' ← '+r.end_number+' — أنواعه: '+(seqrCampTypes(r.id).join('، ')||'—')) : 'اختر نطاق أرقام الحملات الذي ستأخذ منه الحملة أرقام قنانيها (النطاقات تُضاف من الإعدادات ← تسلسلات القناني)';
  // أنواع الأسطر تتبع النطاق؛ نحافظ على النوع المختار إن كان ضمن النطاق الجديد
  document.querySelectorAll('#campReserveRows .crr-type').forEach(el=>{ const keep=el.value; el.innerHTML=campTypeOptionsHtml(); if(keep && [...el.options].some(o=>o.value===keep)) el.value=keep; });
  try{ campPreviewReset(); }catch(e){}
}

function addCampReserveRow(){
  const div=document.createElement('div');
  div.className='camp-reserve-row';
  div.style.cssText='display:grid;grid-template-columns:1.5fr 1fr 1fr auto;gap:8px;margin-bottom:8px;align-items:center';
  const inp='padding:10px;border:1.5px solid #EEF2F6;border-radius:10px;font-family:inherit;min-width:0;text-align:center';
  div.innerHTML=`
    <select class="crr-type" style="padding:10px;border:1.5px solid #EEF2F6;border-radius:10px;font-family:inherit;background:#fff;min-width:0">${campTypeOptionsHtml()}</select>
    <input type="text" inputmode="numeric" class="crr-from" placeholder="من" style="${inp}">
    <input type="text" inputmode="numeric" class="crr-to" placeholder="إلى" style="${inp}">
    <button class="ibtn" onclick="this.parentElement.remove()" style="color:#DC2626"><i class="ti ti-trash"></i></button>`;
  G('campReserveRows').appendChild(div);
}

// ── Campaign sequences are typed by hand (the numbers printed on the sheets taken to the field).
// They are completely separate from the reception sequences in Settings: nothing here reads or
// moves a bottle_sequences counter, and the reuse pool is not involved.
// Accepts Arabic-Indic digits too. Returns NaN for anything that is not a whole number.
function campNum(v){
  const s=String(v||'').trim().replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d));
  return /^\d+$/.test(s)?parseInt(s,10):NaN;
}
// Pure validation (no DOM). rows: [{n,type,from,to}] with from/to already parsed.
// Detects overlapping ranges of the SAME bottle type inside this one campaign only.
function campAnalyzeRanges(rows){
  const out={error:null, overlaps:[], big:[], tooBig:null};
  for(const r of rows){
    if(!Number.isInteger(r.from)||!Number.isInteger(r.to)||r.from<1||r.to<1){ out.error='السطر '+r.n+': اكتب رقمي "من" و"إلى" بشكل صحيح'; return out; }
    if(r.from>r.to){ out.error='السطر '+r.n+': رقم "من" أكبر من رقم "إلى"'; return out; }
    const len=r.to-r.from+1;
    if(len>50000){ out.tooBig=r; return out; }
    if(len>1000) out.big.push(r);
  }
  for(let i=0;i<rows.length;i++) for(let j=i+1;j<rows.length;j++){
    const a=rows[i], b=rows[j];
    if(a.type===b.type && a.from<=b.to && b.from<=a.to) out.overlaps.push({a,b});
  }
  return out;
}
// Every number once per bottle type (so an overlap the user chose to keep is not stored twice).
const CAMP_DMG_REASON='تلف أثناء الحملة';
let _campPlan=null;
function campPreviewReset(){
  _campPlan=null;
  const p=G('campPreview'); if(p) p.style.display='none';
  const sb=G('campSaveBtn'); if(sb) sb.style.display='none';
  // live totals: sum of the type ranges against the total range
  const t=G('campTotals'); if(!t) return;
  const tf=campNum(G('camp-tot-from').value), tt=campNum(G('camp-tot-to').value);
  const total=(Number.isInteger(tf)&&Number.isInteger(tt)&&tt>=tf)?tt-tf+1:0;
  let sum=0;
  document.querySelectorAll('.camp-reserve-row').forEach(r=>{
    const f=campNum(r.querySelector('.crr-from').value), x=campNum(r.querySelector('.crr-to').value);
    if(Number.isInteger(f)&&Number.isInteger(x)&&x>=f) sum+=x-f+1;
  });
  if(!total && !sum){ t.textContent=''; return; }
  const ok = total && sum===total;
  t.style.color = ok?'#166534':'#B45309';
  t.textContent = 'المدى الكلي: '+total+' — مجموع الأنواع: '+sum+(ok?' ✅':(total?' ⚠ (الفرق '+Math.abs(total-sum)+')':''));
}

// Validates the whole form and shows every bottle as a tappable chip (tap = damaged). Nothing is saved yet.
async function campPreviewBuild(){
  const name=G('camp-name').value.trim(), date=G('camp-date').value;
  if(!name||!date){ toast(_campKind==='branch'?'يرجى تعبئة اسم الفرع وتاريخ الاستلام':'يرجى تعبئة اسم الحملة وتاريخها','error'); return; }
  const tf=campNum(G('camp-tot-from').value), tt=campNum(G('camp-tot-to').value);
  if(!Number.isInteger(tf)||!Number.isInteger(tt)||tf<1||tt<tf){ toast('اكتب المدى الكلي (من — إلى) بشكل صحيح','error'); return; }
  if(tt-tf+1>5000){ toast('المدى الكلي كبير جداً (أكثر من 5000 رقم) — راجع الأرقام','error'); return; }
  const rows=[]; let n=0;
  for(const r of document.querySelectorAll('.camp-reserve-row')){
    n++;
    const f=r.querySelector('.crr-from').value.trim(), t=r.querySelector('.crr-to').value.trim();
    if(!f && !t) continue;
    rows.push({n, type:r.querySelector('.crr-type').value, from:campNum(f), to:campNum(t)});
  }
  if(!rows.length){ toast('اكتب نوع قنينة واحداً على الأقل (من — إلى)','error'); return; }
  const an=campAnalyzeRanges(rows);
  if(an.error){ toast(an.error,'error'); return; }
  for(const r of rows){ if(r.from<tf||r.to>tt){ toast('السطر '+r.n+': الأرقام خارج المدى الكلي ('+tf+'–'+tt+')','error',7000); return; } }
  for(let i=0;i<rows.length;i++) for(let j=i+1;j<rows.length;j++){
    const a=rows[i], b=rows[j];
    if(a.from<=b.to && b.from<=a.to){ toast('⛔ السطران '+a.n+' و'+b.n+' متداخلان ('+a.from+'–'+a.to+' مع '+b.from+'–'+b.to+'). كل رقم يجب أن يكون لنوع واحد فقط','error',9000); return; }
  }
  const sum=rows.reduce((t,r)=>t+(r.to-r.from+1),0), total=tt-tf+1;
  if(sum!==total){ toast('⛔ مجموع الأنواع ('+sum+') لا يساوي المدى الكلي ('+total+'). يجب أن يتطابقا تماماً','error',9000); return; }
  const _rg=campSelRange();
  if(!_rg){ toast('⛔ اختر نطاق التسلسل أولاً','error',7000); return; }
  if(tf<_rg.start_number||tt>_rg.end_number){ toast('⛔ المدى '+tf+'–'+tt+' خارج النطاق «'+campRangeLabel(_rg)+'»','error',10000); return; }
  { const ok=seqrCampTypes(_rg.id); const bad=rows.find(r=>!ok.includes(r.type)); if(bad){ toast('⛔ السطر '+bad.n+': النوع «'+bad.type+'» ليس ضمن أنواع هذا النطاق ('+ok.join('، ')+')','error',10000); return; } }
  load(true);
  try{
    const msg=await bbRangeClash(tf,tt,{ignoreSeqs:true});
    if(msg){ load(false); toast('⛔ '+msg+'. ولا يمكن المتابعة','error',10000); return; }
  }catch(e){ load(false); toast('خطأ: '+e.message,'error'); return; }
  load(false);
  _campPlan={name,date,location:G('camp-location').value.trim(),tf,tt,rows,kind:_campKind,rangeId:_rg.id};
  const sorted=rows.slice().sort((a,b)=>a.from-b.from);
  const rangeBar='<div style="display:flex;gap:6px;flex-wrap:wrap;align-items:center;margin-bottom:12px;padding:10px;border:1px dashed #FCA5A5;border-radius:10px;background:#FFF7F7"><b style="font-size:14px;color:#991B1B">تحديد مدى تالف:</b><span style="font-size:13px">من</span><input type="number" id="camp-rf" inputmode="numeric" style="width:90px;padding:7px"><span style="font-size:13px">إلى</span><input type="number" id="camp-rt" inputmode="numeric" style="width:90px;padding:7px"><button class="btn" style="border-color:#991B1B;color:#991B1B" onclick="campMarkRange(true)">تحديد تالف</button><button class="btn" onclick="campMarkRange(false)">إلغاء التلف</button></div>';
  G('campPreviewBody').innerHTML=rangeBar+sorted.map(r=>{
    let chips=''; for(let k=r.from;k<=r.to;k++) chips+='<span class="camp-chip" data-t="'+esc(r.type)+'" data-n="'+k+'" onclick="campChipToggle(this)">'+k+'</span>';
    return '<div style="margin-bottom:12px"><div style="font-size:16px;font-weight:800;margin-bottom:4px">'+esc(r.type)+' <span class="pill pb">'+(r.to-r.from+1)+'</span> <span style="font-size:13.5px;color:#6B7280;font-weight:600">'+r.from+' ← '+r.to+'</span></div>'+chips+'</div>';
  }).join('');
  G('campPreview').style.display='block';
  G('campSaveBtn').style.display='';
  campChipCount();
}
function campMarkRange(on){
  const a=parseInt(G('camp-rf')?.value), b=parseInt(G('camp-rt')?.value);
  if(!a||!b||a>b){ toast('اكتب مدى صحيحاً: من رقم أصغر أو يساوي إلى','error'); return; }
  let n=0; document.querySelectorAll('#campPreviewBody .camp-chip').forEach(e=>{ const k=+e.dataset.n; if(k>=a&&k<=b){ e.classList.toggle('dmg',!!on); n++; } });
  campChipCount();
  toast(n?((on?'تم تحديد ':'أُلغي تلف ')+n+' قنينة'):'لا توجد قناني ضمن هذا المدى','info',3000);
}
function campChipToggle(el){ el.classList.toggle('dmg'); campChipCount(); }
function campChipCount(){
  const all=document.querySelectorAll('#campPreviewBody .camp-chip').length;
  const d=document.querySelectorAll('#campPreviewBody .camp-chip.dmg').length;
  G('campPreviewCount').innerHTML='الإجمالي: '+all+' — <span style="color:#991B1B">تالفة: '+d+'</span> — <span style="color:#166534">تُسجَّل مسحوبة: '+(all-d)+'</span>';
}

async function saveCampaign(){
  const P=_campPlan;
  if(!P){ toast('اضغط «عرض القناني» أولاً','error'); return; }
  const dmg=new Set([...document.querySelectorAll('#campPreviewBody .camp-chip.dmg')].map(e=>e.dataset.t+'|'+e.dataset.n));
  const items=[];
  P.rows.forEach(r=>{ for(let k=r.from;k<=r.to;k++) items.push({type:r.type,num:k,dmg:dmg.has(r.type+'|'+k)}); });
  const nd=items.filter(i=>i.dmg).length;
  if(!(await bbConfirm((P.kind==='branch'?'حفظ حملة الفرع «':'حفظ الحملة «')+P.name+'»؟\n'+items.length+' قنينة: '+(items.length-nd)+' تُسجَّل مسحوبة وتكمل مسارها، و'+nd+' تالفة.'))) return;
  load(true);
  let camp=null;
  try{
    // الأرقام يجب أن تكون حرّة تماماً لحظة الحفظ (تحقق ثانٍ قبل الإدخال)
    { const msg=await bbRangeClash(P.tf,P.tt,{ignoreSeqs:true}); if(msg){ load(false); toast('⛔ '+msg+'. ولا يمكن المتابعة','error',10000); return; } }
    const insRow={name:P.name, campaign_date:P.date, location:P.location||null, created_by:SES?.user?.id};
    if(P.kind==='branch') insRow.campaign_kind='branch';   // الطوعية بدون هذا العمود فلا يتأثر عملها قبل تشغيل SQL
    const ins=await db.from('campaigns').insert(insRow).select().single();
    if(ins.error) throw new Error(ins.error.message+(/campaign_kind|column|schema/i.test(ins.error.message||'')?' — شغّل SQL «حملات الفروع» في Supabase أولاً':''));
    camp=ins.data;
    // 1) every number is first recorded as a slot (so a failure half-way leaves them visible & finishable in the campaign page)
    const slots=[];
    for(let i=0;i<items.length;i+=500){
      const rows=items.slice(i,i+500).map(x=>({campaign_id:camp.id,bottle_type:x.type,bottle_number:x.num,status:x.dmg?'damaged':'reserved'}));
      const r=await db.from('campaign_slots').insert(rows).select('id,bottle_type,bottle_number,status');
      if(r.error) throw r.error;
      slots.push(...r.data);
    }
    // 2) every bottle becomes a real row: non-damaged → pending_lab (same as after a normal draw),
    //    damaged → status 'damaged' so it shows in the damaged store with a note that it came from a campaign
    let done=0, dmgDone=0;
    for(let i=0;i<slots.length;i+=200){
      const chunk=slots.slice(i,i+200);
      const dRows=chunk.map(s=>{
        const days=WHOLE_BLOOD_DAYS[s.bottle_type] ?? 45;
        const e=new Date(P.date); e.setDate(e.getDate()+days);
        const base={donor_id:null, bottle_type:s.bottle_type, bottle_number:s.bottle_number, donation_type:'طوعي',
          campaign_name:P.name, campaign_date:P.date, campaign_location:P.location||null, draw_date:P.date,
          donation_date:P.date, expiry_date:e.toISOString().split('T')[0], created_by:SES?.user?.id};
        return s.status==='damaged'
          ? {...base, status:'damaged', damage_reason:CAMP_DMG_REASON, damaged_date:P.date, bottle_note:'تالفة من الحملة «'+P.name+'»'}
          : {...base, status:'pending_lab'};
      });
      const dr=await db.from('blood_donations').insert(dRows).select('id,bottle_type,bottle_number');
      if(dr.error) throw new Error('تعذّر تسجيل القناني ('+dr.error.message+'). الحملة محفوظة وما تم تسجيله يظهر بصفحتها');
      const idBy={}; dr.data.forEach(d=>{ idBy[d.bottle_type+'|'+d.bottle_number]=d.id; });
      const up=chunk.map(s=>({id:s.id,campaign_id:camp.id,bottle_type:s.bottle_type,bottle_number:s.bottle_number,status:s.status==='damaged'?'damaged':'drawn',donation_id:idBy[s.bottle_type+'|'+s.bottle_number]}));
      const ur=await db.from('campaign_slots').upsert(up,{onConflict:'id'});
      if(ur.error) throw new Error('سُجّلت القناني لكن تعذّر تحديث حالة أرقام الحملة: '+ur.error.message);
      chunk.forEach(s=>{ if(s.status==='damaged') dmgDone++; else done++; });
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'campaigns',record_id:camp.id,new_values:{kind:P.kind||'volunteer',name:P.name,range:P.tf+'-'+P.tt,total:items.length,drawn:done,damaged:nd}});
    toast('✅ تم إنشاء '+(P.kind==='branch'?'حملة الفرع: ':'الحملة: ')+done+' مسحوبة و'+nd+' تالفة','success',5000);
    _campPlan=null;
    G('camp-add-view').style.display='none';
    G('camp-archive-view').style.display='block';
    await loadCampaigns();
  }catch(e){
    toast('خطأ: '+e.message,'error',12000);
    if(camp){ G('camp-add-view').style.display='none'; G('camp-archive-view').style.display='block'; try{ await loadCampaigns(); }catch(x){} }
  }
  finally{ load(false); }
}

let _currentCampaignId=null;
async function openCampaignTracking(id, name){
  _currentCampaignId=id;
  G('campTrackTitle').textContent='متابعة: '+(name||'');
  G('camp-archive-view').style.display='none';
  G('camp-add-view').style.display='none';
  G('camp-track-view').style.display='block';
  await refreshCampaignSlots();
}

async function refreshCampaignSlots(){
  load(true);
  const{data}=await db.from('campaign_slots').select('*').eq('campaign_id',_currentCampaignId).order('bottle_number',{ascending:true});
  load(false);
  const list=data||[]; window._campSlotMap={}; list.forEach(x=>{ window._campSlotMap[x.id]=x; });
  window._campList=list;
  campRenderSlots(list);
}
function campRenderSlots(list){
  const cnt={reserved:0,drawn:0,damaged:0,returned:0};
  list.forEach(s=>cnt[s.status]=(cnt[s.status]||0)+1);
  G('campTrackSummary').innerHTML=`<div style="display:flex;gap:8px;flex-wrap:wrap;font-size:15.5px">
    <span class="pill py">بانتظار: ${cnt.reserved}</span>
    <span class="pill pg">نجح: ${cnt.drawn}</span>
    <span class="pill pr">تالف: ${cnt.damaged}</span>
    ${cnt.returned?`<span class="pill pb">مرجّع: ${cnt.returned}</span>`:''}
  </div>`;
  const pending=list.filter(s=>s.status==='reserved');
  const doneHtml=campDoneHtml(list);
  if(!pending.length){
    G('campSlotsList').innerHTML='<div class="empty"><i class="ti ti-check"></i><p>لا توجد أرقام بانتظار إجراء</p></div>'+doneHtml;
    updateCampBulkBar();
    return;
  }
  // Grouped by bottle type: each type is its own block with its own count and select-all.
  const types=[...new Set(pending.map(s=>s.bottle_type))];
  const card=s=>`
    <div class="flow-card">
      <input type="checkbox" class="camp-chk" value="${s.id}" onclick="updateCampBulkBar()" style="width:18px;height:18px;flex-shrink:0">
      <div class="fc-av">${BAG}</div>
      <div style="flex:1">
        <div class="fc-name">قنينة رقم ${s.bottle_number}</div>
        <div class="fc-sub">${s.bottle_type}</div>
      </div>
      <div class="fc-act" style="display:flex;gap:4px">
        <button class="ibtn" style="color:#166534" onclick="resolveCampSlots(['${s.id}'],'drawn')" title="نجح السحب"><i class="ti ti-check"></i></button>
        <button class="ibtn" style="color:#7F1D1D" onclick="resolveCampSlots(['${s.id}'],'damaged')" title="تلفت"><i class="ti ti-trash"></i></button>
      </div>
    </div>`;
  G('campSlotsList').innerHTML=(types.length>1?selAllRow('camp-chk','updateCampBulkBar'):'')+types.map((tp,i)=>{
    const items=pending.filter(s=>s.bottle_type===tp);
    return `<div id="campGrp${i}" style="margin-bottom:14px">
      <div style="display:flex;align-items:center;gap:8px;margin:6px 0 8px;font-size:17px;font-weight:800;color:#1F2937">${esc(tp)} <span class="pill pb">${items.length}</span></div>
      ${selAllRow('camp-chk','updateCampBulkBar',true,'campGrp'+i)}
      ${items.map(card).join('')}
    </div>`;
  }).join('')+doneHtml;
  updateCampBulkBar();
}
// نافذة تفاصيل قنينة حملة (عند الضغط على رقمها بعد السحب)
async function campShowBottle(slotId){
  const sl=(window._campSlotMap||{})[slotId]; if(!sl) return;
  let m=document.getElementById('campBottleModal');
  if(!m){ m=document.createElement('div'); m.id='campBottleModal'; m.className='overlay'; m.style.zIndex=8300;
    m.onclick=e=>{ if(e.target===m) m.classList.remove('on'); }; document.body.appendChild(m); }
  const row=(k,v)=>'<div style="display:flex;justify-content:space-between;gap:12px;padding:9px 0;border-bottom:1px solid #eee"><span style="color:#6B7280">'+k+'</span><b>'+(v==null||v===''?'—':esc(String(v)))+'</b></div>';
  const draw=h=>{ m.innerHTML='<div class="modal" style="max-width:420px"><div class="modal-hd" style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px"><b>قنينة رقم '+esc(String(sl.bottle_number))+'</b><button class="btn" onclick="G(\'campBottleModal\').classList.remove(\'on\')">✕</button></div><div style="padding:6px 16px 16px">'+h+'</div></div>'; m.classList.add('on'); };
  draw('<div class="empty"><p>جاري التحميل…</p></div>');
  let camp=null, don=null;
  try{ const r=await db.from('campaigns').select('name,campaign_date,location').eq('id',_currentCampaignId).single(); camp=r.data; }catch(e){}
  try{
    let q=db.from('blood_donations').select('id,bottle_type,blood_type,component_type,status,draw_date,expiry_date,serology_result,serology_type,bottle_note');
    q = sl.donation_id ? q.eq('id',sl.donation_id) : q.eq('bottle_number',sl.bottle_number).eq('campaign_name',camp&&camp.name||'');
    const r=await q.limit(1); don=(r.data||[])[0]||null;
  }catch(e){}
  const st=don?((typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[don.status])||don.status):'';
  const vir=!don?'':(don.serology_result==='Positive'?'🦠 موجب'+(don.serology_type?' — '+don.serology_type:''):(don.serology_result==='Negative'?'سالب':'لم تُفحص بعد'));
  const dm=typeof bbDmy==='function'?bbDmy:(x=>x);
  draw(row('الحملة',camp&&camp.name)+row('تاريخ الحملة',camp&&camp.campaign_date?dm(camp.campaign_date):'')+row('موقع الحملة',camp&&camp.location)
    +row('رقم القنينة',sl.bottle_number)+row('نوع القنينة',(don&&don.bottle_type)||sl.bottle_type)+row('الفصيلة',don&&don.blood_type)
    +row('تاريخ السحب',don&&don.draw_date?dm(don.draw_date):'')+row('تاريخ النفاد',don&&don.expiry_date?dm(don.expiry_date):'')
    +row('مكانها الآن',st)+row('نتيجة الفيروسات',vir)+(don&&don.bottle_note?row('ملاحظة',don.bottle_note):'')
    +(don&&don.id?'<div style="margin-top:12px;display:flex;gap:8px;flex-wrap:wrap"><button class="btn btn-p" onclick="campEditBottle()"><i class="ti ti-pencil"></i> تعديل (النوع / الملاحظة)</button>'+(sl.status==='drawn'?'<button class="btn" style="color:#991B1B" onclick="campMarkDamaged([\''+sl.id+'\'])">🗑️ جعلها تالفة</button>':'')+'</div>':''));
  window._campEd={sl,don,camp,dm,vir,st};
}
// ---- تعديل قنينة حملة مسحوبة: النوع (مع إعادة حساب النفاد) والملاحظة ----
// النوع يُغيَّر فقط قبل الفصل (بانتظار المختبر / الفصل / بالخزين) وبين أنواع لها نفس قاعدة الفصل؛ الرقم لا يتغيّر (أرقام الحملات من نطاق واحد).
function campTypeOptions(don){
  const okSt=['pending_lab','pending_release','in_stock'];
  if(!okSt.includes(don.status)) return {opts:[],why:'لا يمكن تغيير النوع والقنينة «'+((typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[don.status])||don.status)+'» — تغيير النوع قبل الفصل فقط'};
  if((don.component_type||'دم كامل')!=='دم كامل') return {opts:[],why:'القنينة ليست دم كامل'};
  const sep=!!COMPONENT_RULES[don.bottle_type];
  const opts=Object.keys(WHOLE_BLOOD_DAYS).filter(t=>t!==don.bottle_type && !!COMPONENT_RULES[t]===sep);
  return {opts,why:opts.length?'':'لا يوجد نوع بديل بنفس قاعدة الفصل'};
}
function campExpFor(draw,t){
  if(!draw) return null; const e=new Date(draw); if(isNaN(e)) return null;
  e.setDate(e.getDate()+(WHOLE_BLOOD_DAYS[t] ?? 45)); return e.toISOString().split('T')[0];
}
function campEditBottle(){
  const E=window._campEd; if(!E||!E.don) return; const {sl,don}=E;
  const m=G('campBottleModal'); if(!m) return;
  const to=campTypeOptions(don);
  m.innerHTML='<div class="modal" style="max-width:420px"><div class="modal-hd" style="display:flex;justify-content:space-between;align-items:center;padding:14px 16px"><b>تعديل القنينة '+esc(String(sl.bottle_number))+'</b><button class="btn" onclick="campShowBottle(\''+sl.id+'\')">✕</button></div><div style="padding:8px 16px 16px">'
    +'<span class="srv-lbl" style="display:block;font-weight:700;margin:6px 0 4px">نوع القنينة</span>'
    +'<select id="campEdType" onchange="campEditPrev()" style="width:100%"><option value="'+esc(don.bottle_type)+'">'+esc(don.bottle_type)+' (الحالي)</option>'+to.opts.map(t=>'<option value="'+esc(t)+'">'+esc(t)+'</option>').join('')+'</select>'
    +(to.why?'<div style="color:#B45309;font-size:13.5px;margin-top:4px">'+esc(to.why)+'</div>':'')
    +'<div id="campEdPrev" style="font-size:13.5px;color:#334155;margin-top:4px"></div>'
    +'<span style="display:block;font-weight:700;margin:12px 0 4px">ملاحظة</span>'
    +'<textarea id="campEdNote" rows="3" style="width:100%">'+esc(don.bottle_note||'')+'</textarea>'
    +'<div style="display:flex;gap:8px;margin-top:14px"><button class="btn btn-p" id="campEdGo" onclick="campEditSave()"><i class="ti ti-check"></i> حفظ</button><button class="btn" onclick="campShowBottle(\''+sl.id+'\')">إلغاء</button></div></div></div>';
  if(!to.opts.length) G('campEdType').disabled=true;
}
function campEditPrev(){
  const E=window._campEd; if(!E) return; const d=E.don, t=G('campEdType').value, el=G('campEdPrev');
  if(t===d.bottle_type){ el.textContent=''; return; }
  const ne=campExpFor(d.draw_date,t), dm=E.dm||(x=>x);
  el.textContent='⚠️ يتغيّر تاريخ النفاد من '+(d.expiry_date?dm(d.expiry_date):'—')+' إلى '+(ne?dm(ne):'— (يبقى كما هو)');
}
async function campEditSave(){
  const E=window._campEd; if(!E||!E.don) return; const {sl,don}=E;
  if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE){ toast('لا يوجد اتصال — لا يمكن التعديل الآن','error',5000); return; }
  const nt=G('campEdType').value, newNote=(G('campEdNote').value||'').trim(), oldNote=(don.bottle_note||'').trim();
  const typeChg = nt!==don.bottle_type, noteChg = newNote!==oldNote;
  if(!typeChg && !noteChg){ campShowBottle(sl.id); return; }
  const go=G('campEdGo'); if(go) go.disabled=true;
  try{
    const upd={}; let ne=null;
    if(typeChg){
      // تحقق من الخادم: لم تُفصل ولم تتغيّر حالتها
      const to=campTypeOptions(don); if(!to.opts.includes(nt)) throw new Error(to.why||'نوع غير مسموح');
      const cur=await db.from('blood_donations').select('id,status,bottle_type,expiry_date').eq('id',don.id).single();
      if(cur.error||!cur.data) throw new Error('تعذر قراءة القنينة من الخادم');
      if(cur.data.status!==don.status || cur.data.bottle_type!==don.bottle_type) throw new Error('تغيّرت القنينة (الحالة أو النوع) — أعد فتحها');
      const kids=await db.from('blood_donations').select('id').eq('parent_donation_id',don.id).limit(1);
      if(kids.error) throw new Error('تعذر التحقق من الفصل: '+kids.error.message);
      if((kids.data||[]).length) throw new Error('القنينة فُصلت إلى مكوّنات — لا يمكن تغيير نوعها');
      ne=campExpFor(don.draw_date,nt);
      const dm=E.dm||(x=>x);
      if(!(await bbConfirm('تغيير نوع القنينة '+sl.bottle_number+' من «'+don.bottle_type+'» إلى «'+nt+'»؟'+(ne&&ne!==don.expiry_date?'\nيتغيّر تاريخ النفاد من '+(don.expiry_date?dm(don.expiry_date):'—')+' إلى '+dm(ne)+'.':'')+'\nرقم القنينة لا يتغيّر.'))){ if(go) go.disabled=false; return; }
      upd.bottle_type=nt; if(ne) upd.expiry_date=ne;
    }
    if(noteChg) upd.bottle_note=newNote||null;
    load(true);
    const u1=await db.from('blood_donations').update(upd).eq('id',don.id).eq('status',don.status).eq('bottle_type',don.bottle_type).select('id');
    if(u1.error) throw u1.error;
    if(!(u1.data||[]).length) throw new Error('لم يتم التعديل: تغيّرت القنينة أثناء ذلك — أعد المحاولة');
    if(typeChg){
      const u2=await db.from('campaign_slots').update({bottle_type:nt}).eq('id',sl.id);
      if(u2.error){
        // تراجع عن تعديل القنينة حتى لا تختلف عن رقم الحملة
        const rb={bottle_type:don.bottle_type}; if(don.expiry_date) rb.expiry_date=don.expiry_date;
        try{ await db.from('blood_donations').update(rb).eq('id',don.id); }catch(e){}
        throw new Error('تعذر تحديث رقم الحملة — لم يتغيّر شيء: '+u2.error.message);
      }
    }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:don.id,
      new_values:{campaign_bottle_edit:true,bottle_number:sl.bottle_number,...(typeChg?{bottle_type:{from:don.bottle_type,to:nt},expiry_date:{from:don.expiry_date||null,to:ne||don.expiry_date||null}}:{}),...(noteChg?{bottle_note:{from:oldNote||null,to:newNote||null}}:{})}}); }catch(e){ console.log('camp edit audit:',e); }
    toast('✅ تم تعديل القنينة '+sl.bottle_number,'success',3500);
    await refreshCampaignSlots();
    campShowBottle(sl.id);
  }catch(e){ toast('⛔ '+(e.message||e),'error',8000); if(G('campEdGo')) G('campEdGo').disabled=false; }
  finally{ load(false); }
}
// ---- تغيير نوع عدة قناني حملة مسحوبة دفعة واحدة ----
let _campBusy=false;
window._campSelMode=false; window._campSel=new Set();
function campEnsureCss(){ if(document.getElementById('campSelCss')) return; const st=document.createElement('style'); st.id='campSelCss'; st.textContent='.camp-chip.camp-sel{border-color:#1D4ED8!important;background:#DBEAFE!important;color:#1E3A8A!important;box-shadow:0 0 0 2px #93C5FD}'; document.head.appendChild(st); }
function campSelMode(on){ window._campSelMode=!!on; window._campSel=new Set(); campRenderSlots(window._campList||[]); if(on) campSelUpdate(); }
function campSelSync(){
  const S=window._campSel;
  document.querySelectorAll('.camp-chip[data-cid]').forEach(e=>e.classList.toggle('camp-sel',S.has(e.dataset.cid)));
  document.querySelectorAll('.camp-dsel[data-cid]').forEach(e=>{ e.checked=S.has(e.dataset.cid); });
  campSelUpdate();
}
function campChipClick(id){
  if(!window._campSelMode){ campShowBottle(id); return; }
  const S=window._campSel; if(S.has(id)) S.delete(id); else S.add(id);
  campSelSync();
}
function campSelAllDamaged(){
  const ids=(window._campList||[]).filter(x=>x.status==='damaged').map(x=>x.id), S=window._campSel;
  const all=ids.every(i=>S.has(i)); ids.forEach(i=>{ if(all) S.delete(i); else S.add(i); }); campSelSync();
}
function campSelGroup(tp){
  const ids=(window._campList||[]).filter(x=>x.status==='drawn'&&x.bottle_type===tp).map(x=>x.id);
  const S=window._campSel, all=ids.every(i=>S.has(i));
  ids.forEach(i=>{ if(all) S.delete(i); else S.add(i); });
  campSelSync();
}
function campSelAll(){
  const ids=(window._campList||[]).filter(x=>x.status==='drawn').map(x=>x.id), S=window._campSel;
  const all=ids.every(i=>S.has(i)); ids.forEach(i=>{ if(all) S.delete(i); else S.add(i); });
  campSelSync();
}
function campSelUpdate(){
  const info=G('campSelInfo'), sel=G('campSelType'), go=G('campSelGo'); if(!info||!sel) return;
  const M=window._campSlotMap||{}, allSel=[...window._campSel].map(i=>M[i]).filter(Boolean), rows=allSel.filter(x=>x.status==='drawn'), dmgRows=allSel.filter(x=>x.status==='damaged');
  const bDmg=G('campSelDmg'), bOk=G('campSelOk');
  if(bDmg) bDmg.disabled=!rows.length||_campBusy; if(bOk) bOk.disabled=!dmgRows.length||_campBusy;
  const by={}; rows.forEach(r=>{ by[r.bottle_type]=(by[r.bottle_type]||0)+1; });
  const sepSet=new Set(rows.map(r=>!!COMPONENT_RULES[r.bottle_type]));
  const prev=sel.value;
  let opts=[], why='';
  if(!rows.length) why='لم تحدد أي قنينة';
  else if(sepSet.size>1) why='تحديدك يخلط أنواعاً مختلفة في قاعدة الفصل — حدّد مجموعة متشابهة';
  else { const sep=[...sepSet][0]; opts=Object.keys(WHOLE_BLOOD_DAYS).filter(t=>!!COMPONENT_RULES[t]===sep); }
  sel.innerHTML='<option value="">— النوع الجديد —</option>'+opts.map(t=>'<option value="'+esc(t)+'"'+(t===prev?' selected':'')+'>'+esc(t)+'</option>').join('');
  info.textContent=(rows.length?('مسحوبة محددة '+rows.length+': '+Object.entries(by).map(([t,n])=>t+' ('+n+')').join('، ')+(why?' — '+why:'')):'لا توجد قناني مسحوبة محددة')+(dmgRows.length?' | تالفة محددة: '+dmgRows.length:'');
  if(go) go.disabled=!rows.length||!!why||!sel.value||_campBusy;
}
async function campSelApply(){
  if(_campBusy) return;
  if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE){ toast('لا يوجد اتصال — لا يمكن التعديل الآن','error',5000); return; }
  const nt=G('campSelType')?.value; const M=window._campSlotMap||{};
  const slots=[...window._campSel].map(i=>M[i]).filter(x=>x&&x.status==='drawn');
  if(!nt||!slots.length){ toast('حدّد القناني واختر النوع الجديد','error'); return; }
  if(!(nt in WHOLE_BLOOD_DAYS)){ toast('نوع غير معروف','error'); return; }
  _campBusy=true; campSelUpdate(); load(true);
  const OK_ST=['pending_lab','pending_release','in_stock'];
  const applied=[], slotApplied=[]; let slotsDone=false, slotGroups=[];
  const chunks=(a,n)=>{ const o=[]; for(let i=0;i<a.length;i+=n) o.push(a.slice(i,n+i)); return o; };
  const rollback=async()=>{
    const bad=[];
    for(const g of slotApplied){ try{ const r=await db.from('campaign_slots').update({bottle_type:g.oldType}).in('id',g.ids).eq('bottle_type',nt); if(r.error) bad.push(...g.nums); }catch(e){ bad.push(...g.nums); } }
    for(const g of applied){ try{ const u={bottle_type:g.oldType}; if(g.ne) u.expiry_date=g.oldExp||null; const r=await db.from('blood_donations').update(u).in('id',g.ids).eq('bottle_type',nt); if(r.error) bad.push(...g.nums); }catch(e){ bad.push(...g.nums); } }
    return bad;
  };
  try{
    const skipped=[], work=[];
    slots.forEach(s=>{
      if(s.bottle_type===nt) skipped.push([s,'نفس النوع الجديد']);
      else if(!s.donation_id) skipped.push([s,'لا يوجد سجل قنينة مرتبط']);
      else if(!!COMPONENT_RULES[nt]!==!!COMPONENT_RULES[s.bottle_type]) skipped.push([s,'نوعها الحالي بقاعدة فصل مختلفة']);
      else work.push(s);
    });
    // قراءة السجلات من الخادم (الحالة الحالية) + التحقق من عدم وجود مكوّنات مفصولة
    const dons={};
    for(const c of chunks(work.map(s=>s.donation_id),100)){
      const r=await db.from('blood_donations').select('id,status,bottle_type,component_type,draw_date,expiry_date,is_deleted').in('id',c);
      if(r.error) throw new Error('تعذر قراءة القناني: '+r.error.message);
      if(r._cached) throw new Error('لا يوجد اتصال — النتيجة ليست من الخادم');
      (r.data||[]).forEach(d=>{ dons[d.id]=d; });
    }
    const kids=new Set();
    for(const c of chunks(work.map(s=>s.donation_id),100)){
      const r=await db.from('blood_donations').select('parent_donation_id').in('parent_donation_id',c);
      if(r.error) throw new Error('تعذر التحقق من الفصل: '+r.error.message);
      (r.data||[]).forEach(k=>kids.add(k.parent_donation_id));
    }
    const good=[];
    work.forEach(s=>{
      const d=dons[s.donation_id];
      if(!d||d.is_deleted) skipped.push([s,'سجل القنينة غير موجود']);
      else if(!OK_ST.includes(d.status)) skipped.push([s,'حالتها «'+((typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[d.status])||d.status)+'» (بعد الفصل أو الصرف)']);
      else if((d.component_type||'دم كامل')!=='دم كامل') skipped.push([s,'ليست دم كامل']);
      else if(d.bottle_type!==s.bottle_type) skipped.push([s,'نوع السجل يختلف عن نوع الحملة']);
      else if(kids.has(s.donation_id)) skipped.push([s,'فُصلت إلى مكوّنات']);
      else good.push({s,d,ne:campExpFor(d.draw_date,nt)});
    });
    const sk=()=>skipped.length?'\n\nلن تُعدَّل '+skipped.length+' قنينة:\n'+skipped.slice(0,8).map(x=>'• '+x[0].bottle_number+' — '+x[1]).join('\n')+(skipped.length>8?'\n• …':''):'';
    if(!good.length){ toast('⛔ لا توجد قنينة قابلة للتعديل.'+sk().replace(/\n/g,' '),'error',9000); return; }
    const dm=typeof bbDmy==='function'?bbDmy:(x=>x);
    const byFrom={}; good.forEach(g=>{ byFrom[g.s.bottle_type]=(byFrom[g.s.bottle_type]||0)+1; });
    const expCh={}; good.forEach(g=>{ if(g.ne&&g.ne!==g.d.expiry_date){ const k='من '+(g.d.expiry_date?dm(g.d.expiry_date):'—')+' إلى '+dm(g.ne); expCh[k]=(expCh[k]||0)+1; } });
    if(!(await bbConfirm('تغيير نوع '+good.length+' قنينة إلى «'+nt+'»؟\n'+Object.entries(byFrom).map(([t,n])=>'• '+n+' من «'+t+'»').join('\n')
        +(Object.keys(expCh).length?'\n\nيتغيّر تاريخ النفاد:\n'+Object.entries(expCh).map(([k,n])=>'• '+k+' ('+n+' قنينة)').join('\n'):'')
        +'\n\nأرقام القناني لا تتغيّر.'+sk()))) return;
    // تطبيق: مجموعات (النوع القديم + النفاد القديم + النفاد الجديد) ثم أرقام الحملة، وأي فشل يتراجع عن كل شيء
    const groups={};
    good.forEach(g=>{ const k=g.s.bottle_type+'|'+(g.d.expiry_date||'')+'|'+(g.ne||''); (groups[k]=groups[k]||{oldType:g.s.bottle_type,oldExp:g.d.expiry_date||null,ne:g.ne,ids:[],nums:[]}); groups[k].ids.push(g.s.donation_id); groups[k].nums.push(g.s.bottle_number); });
    for(const g of Object.values(groups)){
      const u={bottle_type:nt}; if(g.ne) u.expiry_date=g.ne;
      let ok=0;
      for(const c of chunks(g.ids,100)){
        const r=await db.from('blood_donations').update(u).in('id',c).in('status',OK_ST).eq('bottle_type',g.oldType).select('id');
        if(r.error){ applied.push({...g,ids:c,nums:g.nums}); throw new Error(r.error.message); }
        const n=(r.data||[]).length; ok+=n; applied.push({...g,ids:c,nums:g.nums});
        if(n!==c.length) throw new Error('تغيّرت بعض القناني أثناء التنفيذ — أعد المحاولة');
      }
    }
    const byOld={}; good.forEach(g=>{ (byOld[g.s.bottle_type]=byOld[g.s.bottle_type]||{oldType:g.s.bottle_type,ids:[],nums:[]}); byOld[g.s.bottle_type].ids.push(g.s.id); byOld[g.s.bottle_type].nums.push(g.s.bottle_number); });
    for(const g of Object.values(byOld)){
      for(const c of chunks(g.ids,100)){
        const r=await db.from('campaign_slots').update({bottle_type:nt}).in('id',c).eq('status','drawn').select('id');
        slotApplied.push({oldType:g.oldType,ids:c,nums:g.nums});
        if(r.error) throw new Error('تعذر تحديث أرقام الحملة: '+r.error.message);
        if((r.data||[]).length!==c.length) throw new Error('تغيّرت أرقام الحملة أثناء التنفيذ — أعد المحاولة');
      }
    }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:good[0].s.donation_id,
      new_values:{campaign_bulk_type_change:true,to:nt,count:good.length,from:byFrom,bottles:good.map(g=>g.s.bottle_number),skipped:skipped.map(x=>x[0].bottle_number)}}); }catch(e){ console.log('camp bulk audit:',e); }
    toast('✅ تم تغيير نوع '+good.length+' قنينة إلى «'+nt+'»'+(skipped.length?' — لم تُعدَّل '+skipped.length:''),'success',6000);
    window._campSelMode=false; window._campSel=new Set();
    await refreshCampaignSlots();
  }catch(e){
    const bad=await rollback();
    toast('⛔ لم يتغيّر شيء: '+(e.message||e)+(bad.length?' — ⚠️ تعذّر التراجع عن القناني: '+bad.slice(0,10).join('، ')+' راجعها':''),'error',12000);
    try{ await refreshCampaignSlots(); }catch(e2){}
  }finally{ _campBusy=false; load(false); campSelUpdate(); }
}
// ---- تحويل قناني الحملة بين «مسحوبة» و«تالفة» (واحدة أو عدة) ----
// مسحوبة ← تالفة: فقط ما دامت القنينة «بانتظار المختبر» ولم تُفحص (لتعود سليمة كما كانت تماماً)؛ تالفة ← سليمة: الزر الموجود (يعيدها «بانتظار المختبر»).
const CAMP_DMG_NOTE=name=>'تالفة من الحملة «'+name+'»';
function campStripDmgNote(note,name){
  const parts=String(note||'').split(' | ').map(x=>x.trim()).filter(x=>x && !/^تالفة من الحملة «.*»$/.test(x));
  return parts.length?parts.join(' | '):null;
}
function campSelDamage(){ campMarkDamaged([...window._campSel]); }
async function campSelRestore(){
  const M=window._campSlotMap||{}, ids=[...window._campSel].filter(i=>M[i]&&M[i].status==='damaged');
  if(!ids.length){ toast('حدّد قناني تالفة أولاً','error'); return; }
  if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE){ toast('لا يوجد اتصال — لا يمكن التعديل الآن','error',5000); return; }
  if(!(await bbConfirm('جعل '+ids.length+' قنينة سليمة (مسحوبة)؟\nتعود «بانتظار المختبر» ويُزال سبب التلف، بشرط أنها ما زالت بمخزن التالفة ولم تُدرج بتقرير إتلاف.'))) return;
  window._campSelMode=false; window._campSel=new Set();
  await resolveCampSlots(ids,'drawn');
}
async function campMarkDamaged(ids){
  if(_campBusy) return;
  if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE){ toast('لا يوجد اتصال — لا يمكن التعديل الآن','error',5000); return; }
  const M=window._campSlotMap||{}, slots=(ids||[]).map(i=>M[i]).filter(x=>x&&x.status==='drawn');
  if(!slots.length){ toast('حدّد قناني مسحوبة أولاً','error'); return; }
  _campBusy=true; campSelUpdate(); load(true);
  const applied=[];
  const chunks=(a,n)=>{ const o=[]; for(let i=0;i<a.length;i+=n) o.push(a.slice(i,n+i)); return o; };
  const rollback=async()=>{
    const bad=[];
    for(const a of applied.slice().reverse()){
      try{
        if(a.slot){ const r=await db.from('campaign_slots').update({status:'drawn'}).eq('id',a.slot).eq('status','damaged'); if(r.error) bad.push(a.num); }
        if(a.don){ const r=await db.from('blood_donations').update({status:'pending_lab',damage_reason:a.old.damage_reason??null,damaged_date:a.old.damaged_date??null,bottle_note:a.old.bottle_note??null}).eq('id',a.don).eq('status','damaged'); if(r.error) bad.push(a.num); }
      }catch(e){ bad.push(a.num); }
    }
    return bad;
  };
  try{
    const cr=await db.from('campaigns').select('name,campaign_date').eq('id',_currentCampaignId).single();
    if(cr.error||!cr.data) throw new Error('تعذر قراءة بيانات الحملة');
    const camp=cr.data, dons={};
    const withDon=slots.filter(s=>s.donation_id);
    for(const c of chunks(withDon.map(s=>s.donation_id),100)){
      const r=await db.from('blood_donations').select('id,status,serology_result,bottle_note,damage_reason,damaged_date,component_type,is_deleted').in('id',c);
      if(r.error) throw new Error('تعذر قراءة القناني: '+r.error.message);
      if(r._cached) throw new Error('لا يوجد اتصال — النتيجة ليست من الخادم');
      (r.data||[]).forEach(d=>{ dons[d.id]=d; });
    }
    const good=[], skipped=[];
    slots.forEach(s=>{
      const d=s.donation_id?dons[s.donation_id]:null;
      if(!s.donation_id) skipped.push([s,'لا يوجد سجل قنينة مرتبط']);
      else if(!d||d.is_deleted) skipped.push([s,'سجل القنينة غير موجود']);
      else if(d.status!=='pending_lab') skipped.push([s,'حالتها «'+((typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[d.status])||d.status)+'» — تجاوزت «بانتظار المختبر»']);
      else if(d.serology_result) skipped.push([s,'سبق فحصها']);
      else good.push({s,d});
    });
    const sk=()=>skipped.length?'\n\nلن تُعدَّل '+skipped.length+' قنينة:\n'+skipped.slice(0,8).map(x=>'• '+x[0].bottle_number+' — '+x[1]).join('\n')+(skipped.length>8?'\n• …':''):'';
    if(!good.length){ toast('⛔ لا توجد قنينة قابلة للتحويل إلى تالفة. '+skipped.slice(0,5).map(x=>x[0].bottle_number+': '+x[1]).join(' — '),'error',9000); return; }
    if(!(await bbConfirm('جعل '+good.length+' قنينة تالفة؟\nالسبب: «'+CAMP_DMG_REASON+'» وتنتقل إلى مخزن التالفة. يمكن إرجاعها سليمة لاحقاً ما دامت بالمخزن ولم تُدرج بتقرير إتلاف.'+sk()))) return;
    for(const g of good){
      const nt=((g.d.bottle_note)?g.d.bottle_note+' | ':'')+CAMP_DMG_NOTE(camp.name);
      const u1=await db.from('blood_donations').update({status:'damaged',damage_reason:CAMP_DMG_REASON,damaged_date:camp.campaign_date,bottle_note:nt}).eq('id',g.d.id).eq('status','pending_lab').select('id');
      if(u1.error) throw new Error(u1.error.message);
      if(!(u1.data||[]).length) throw new Error('تغيّرت القنينة '+g.s.bottle_number+' أثناء التنفيذ — أعد المحاولة');
      const rec={don:g.d.id,num:g.s.bottle_number,old:{damage_reason:g.d.damage_reason,damaged_date:g.d.damaged_date,bottle_note:g.d.bottle_note}};
      applied.push(rec);
      const u2=await db.from('campaign_slots').update({status:'damaged'}).eq('id',g.s.id).eq('status','drawn').select('id');
      if(u2.error) throw new Error('تعذر تحديث رقم الحملة: '+u2.error.message);
      if(!(u2.data||[]).length) throw new Error('تغيّر رقم الحملة '+g.s.bottle_number+' أثناء التنفيذ — أعد المحاولة');
      rec.slot=g.s.id;
    }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'campaign_slots',record_id:good[0].s.id,
      new_values:{campaign_mark_damaged:true,count:good.length,bottles:good.map(g=>g.s.bottle_number),skipped:skipped.map(x=>x[0].bottle_number)}}); }catch(e){ console.log('camp dmg audit:',e); }
    toast('✅ أصبحت '+good.length+' قنينة تالفة'+(skipped.length?' — لم تُعدَّل '+skipped.length:''),'success',6000);
    window._campSelMode=false; window._campSel=new Set();
    G('campBottleModal')?.classList.remove('on');
    await refreshCampaignSlots();
  }catch(e){
    const bad=await rollback();
    toast('⛔ لم يتغيّر شيء: '+(e.message||e)+(bad.length?' — ⚠️ تعذّر التراجع عن القناني: '+bad.slice(0,10).join('، ')+' راجعها':''),'error',12000);
    try{ await refreshCampaignSlots(); }catch(e2){}
  }finally{ _campBusy=false; load(false); campSelUpdate(); }
}
// Already-resolved numbers of a campaign (drawn / damaged). A damaged one can be put back as a normal drawn bottle.
function campDoneHtml(list){
  const dm=list.filter(s=>s.status==='damaged'), dr=list.filter(s=>s.status==='drawn');
  const mode=!!window._campSelMode, sel=window._campSel||new Set();
  let h='';
  if(mode && (dr.length||dm.length)){
    campEnsureCss();
    h+='<div id="campSelBar" style="position:sticky;top:0;z-index:5;background:#fff;border:1.5px solid #93C5FD;border-radius:12px;padding:10px;margin:14px 0 8px;display:flex;flex-direction:column;gap:8px">'
      +'<div style="font-weight:800;color:#1E3A8A">اضغط الأرقام لتحديدها (أو «تحديد المجموعة»)، ثم اختر الإجراء</div>'
      +'<div id="campSelInfo" style="font-size:14px;color:#334155"></div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center"><select id="campSelType" style="min-width:140px" onchange="campSelUpdate()"></select>'
      +'<button class="btn btn-p" id="campSelGo" onclick="campSelApply()"><i class="ti ti-check"></i> تغيير النوع</button></div>'
      +'<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center">'
      +'<button class="btn" id="campSelDmg" style="color:#991B1B" onclick="campSelDamage()">🗑️ جعل المحدد تالفاً</button>'
      +'<button class="btn" id="campSelOk" style="color:#166534" onclick="campSelRestore()">✅ جعل المحدد سليماً</button>'
      +'<button class="btn" onclick="campSelAll()">تحديد الكل</button>'
      +'<button class="btn" onclick="campSelMode(false)">إلغاء</button></div></div>';
  }
  if(dr.length){
    const types=[...new Set(dr.map(s=>s.bottle_type))];
    h+='<div style="margin-top:14px;display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap"><span style="font-size:16px;font-weight:800;color:#166534">✅ مسحوبة ('+dr.length+')</span>'
      +(mode?'':'<button class="btn" style="font-size:14px;padding:6px 10px" onclick="campSelMode(true)"><i class="ti ti-pencil"></i> تعديل عدة قناني (النوع / تالف / سليم)</button>')+'</div>';
    h+=types.map(tp=>'<div style="margin:6px 0 2px;font-weight:700;display:flex;align-items:center;gap:8px">'+esc(tp)+(mode?' <button class="btn" style="font-size:13px;padding:3px 9px" data-t="'+esc(tp)+'" onclick="campSelGroup(this.dataset.t)">تحديد المجموعة</button>':'')+'</div>'
      +dr.filter(s=>s.bottle_type===tp).map(s=>'<span class="camp-chip'+(mode&&sel.has(s.id)?' camp-sel':'')+'" data-cid="'+s.id+'" style="cursor:pointer" title="'+(mode?'تحديد':'تفاصيل القنينة')+'" onclick="campChipClick(\''+s.id+'\')">'+s.bottle_number+'</span>').join('')).join('');
  } else if(dm.length && !mode){
    h+='<div style="margin-top:14px"><button class="btn" style="font-size:14px;padding:6px 10px" onclick="campSelMode(true)"><i class="ti ti-pencil"></i> تعديل عدة قناني (النوع / تالف / سليم)</button></div>';
  }
  if(dm.length){
    h+='<div style="margin-top:14px;font-size:16px;font-weight:800;color:#991B1B;display:flex;align-items:center;gap:8px;flex-wrap:wrap">🗑️ تالفة ('+dm.length+')'
      +(mode?' <button class="btn" style="font-size:13px;padding:3px 9px" onclick="campSelAllDamaged()">تحديد كل التالفة</button>':'')+'</div>'
      +dm.map(s=>'<div class="flow-card">'+(mode?'<input type="checkbox" class="camp-dsel" data-cid="'+s.id+'"'+(sel.has(s.id)?' checked':'')+' onclick="campChipClick(\''+s.id+'\')" style="width:18px;height:18px;flex-shrink:0">':'')
        +'<div class="fc-av">'+BAG+'</div><div style="flex:1"><div class="fc-name">قنينة رقم '+s.bottle_number+'</div><div class="fc-sub">'+esc(s.bottle_type)+'</div></div><div class="fc-act"><button class="btn" style="font-size:14px;padding:6px 10px" onclick="resolveCampSlots([\''+s.id+'\'],\'drawn\')">سليمة — سجّلها مسحوبة</button></div></div>').join('');
  }
  return h;
}

function updateCampBulkBar(){
  syncSelAll('camp-chk');
  const n=document.querySelectorAll('.camp-chk:checked').length;
  const bar=G('campBulkBar'); if(!bar) return;
  bar.style.display=n?'flex':'none';
  if(n) G('campBulkCount').textContent=n+' محدد';
}
function bulkCampAction(outcome){
  const ids=[...document.querySelectorAll('.camp-chk:checked')].map(c=>c.value);
  if(!ids.length){ toast('يرجى تحديد قنينة واحدة على الأقل','error'); return; }
  resolveCampSlots(ids, outcome);
}

// Single shared resolver for both the per-row buttons and the bulk bar.
// drawn    → creates the real blood_donations row (no donor — "متبرع حملة") and sends it to
//            the lab queue, exactly like a normal draw.
// damaged  → just recorded on the slot; no blood_donations row (nothing was actually usable).
async function resolveCampSlots(slotIds, outcome){
  if(outcome==='damaged' && !(await bbConfirm('تأكيد: '+slotIds.length+' قنينة تلفت أثناء السحب؟'))) return;
  load(true);
  try{
    const{data:campaign}=await db.from('campaigns').select('name,campaign_date,location').eq('id',_currentCampaignId).single();
    const failed=[], blocked=[];
    const days=t=>WHOLE_BLOOD_DAYS[t] ?? 45;
    const expOf=t=>{ const e=new Date(campaign.campaign_date); e.setDate(e.getDate()+days(t)); return e.toISOString().split('T')[0]; };
    const base=slot=>({donor_id:null, bottle_type:slot.bottle_type, bottle_number:slot.bottle_number,
      donation_type:'طوعي', campaign_name:campaign.name, campaign_date:campaign.campaign_date,
      campaign_location:campaign.location, draw_date:campaign.campaign_date,
      donation_date:campaign.campaign_date, expiry_date:expOf(slot.bottle_type), created_by:SES?.user?.id});
    for(const id of slotIds){
      const{data:slot}=await db.from('campaign_slots').select('*').eq('id',id).single();
      if(!slot) continue;
      if(outcome==='drawn' && slot.status==='damaged' && slot.donation_id){
        // put a damaged bottle back: only if it is still sitting in the damaged store (not already in a destruction report)
        const{data:d0}=await db.from('blood_donations').select('id,status,destruction_report_id,bottle_note').eq('id',slot.donation_id).single();
        if(!d0 || d0.status!=='damaged' || d0.destruction_report_id){ blocked.push(slot.bottle_number); continue; }
        const{error:ue}=await db.from('blood_donations').update({status:'pending_lab',damage_reason:null,damaged_date:null,bottle_note:campStripDmgNote(d0.bottle_note,campaign.name)}).eq('id',slot.donation_id);
        if(ue) throw ue;
        { const{error:se}=await db.from('campaign_slots').update({status:'drawn'}).eq('id',id); if(se) throw se; }
        continue;
      }
      if(slot.status!=='reserved' && !(outcome==='drawn' && slot.status==='damaged')) continue;
      if(outcome==='drawn'){
        const{data:don,error:de}=await db.from('blood_donations').insert({...base(slot), status:'pending_lab'}).select().single();
        if(de){
          if(/duplicate key|bottle_number/i.test(de.message||'')){ failed.push(slot.bottle_number); continue; }
          throw de;
        }
        { const{error:se2}=await db.from('campaign_slots').update({status:'drawn', donation_id:don.id}).eq('id',id);
          if(se2) throw new Error('سُجّلت القنينة '+slot.bottle_number+' لكن تعذّر تحديث حالة الرقم المحجوز: '+se2.message); }
      } else if(outcome==='damaged'){
        const{data:don,error:de}=await db.from('blood_donations').insert({...base(slot), status:'damaged', damage_reason:CAMP_DMG_REASON, damaged_date:campaign.campaign_date, bottle_note:'تالفة من الحملة «'+campaign.name+'»'}).select().single();
        if(de){
          if(/duplicate key|bottle_number/i.test(de.message||'')){ failed.push(slot.bottle_number); continue; }
          throw de;
        }
        { const{error:se3}=await db.from('campaign_slots').update({status:'damaged', donation_id:don.id}).eq('id',id); if(se3) throw se3; }
      }
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'campaign_slots',record_id:slotIds[0],new_values:{outcome,count:slotIds.length}});
    if(failed.length) toast('⛔ لم تُسجَّل '+failed.length+' قنينة لأن رقمها مستخدم مسبقاً بقنينة أخرى ('+failed.slice(0,6).join('، ')+')','error',9000);
    else if(blocked.length) toast('⛔ لا يمكن إرجاع القنينة '+blocked.slice(0,6).join('، ')+': لم تعد بمخزن التالفة (أُتلفت رسمياً أو تغيّرت حالتها)','error',9000);
    else toast('✅ تم تحديث '+slotIds.length+' رقم','success',3500);
    await refreshCampaignSlots();
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

// ================================================================
// إحصائيات الفصل — advanced search: weekly / monthly / half-yearly / yearly / custom range.
// A separation event = the component rows created from a whole-blood bottle (parent_donation_id
// set); their created_at is the moment of separation. The numbers come from those rows only, so
// they never depend on what happened to a component afterwards (a component damaged later still
// counts as produced). "Bottles separated" = distinct parent bottles.
// ================================================================
let _sstKind='month', _sstToken=0;
const _SST_KINDS={week:'أسبوعي',month:'شهري',half:'نصف سنوي',year:'سنوي',custom:'فترة مخصصة'};

function _ymd(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function _parseYmd(s){ const [y,m,d]=String(s).split('-').map(Number); return new Date(y,(m||1)-1,d||1); }

// Pure: the date range of the period that contains the anchor date. Week = Saturday → Friday.
function sepPeriodRange(kind, anchorStr){
  const a=_parseYmd(anchorStr), y=a.getFullYear(), m=a.getMonth(), d=a.getDate();
  let from, to;
  if(kind==='week'){ const back=(a.getDay()+1)%7; from=new Date(y,m,d-back); to=new Date(y,m,d-back+6); }
  else if(kind==='month'){ from=new Date(y,m,1); to=new Date(y,m+1,0); }
  else if(kind==='half'){ const h=m<6?0:6; from=new Date(y,h,1); to=new Date(y,h+6,0); }
  else { from=new Date(y,0,1); to=new Date(y,11,31); }
  return {from,to};
}
// Pure: move the anchor one period back (-1) or forward (+1).
function sepShiftAnchor(kind, anchorStr, dir){
  const a=_parseYmd(anchorStr), y=a.getFullYear(), m=a.getMonth(), d=a.getDate();
  if(kind==='week')  return _ymd(new Date(y,m,d+7*dir));
  if(kind==='month') return _ymd(new Date(y,m+dir,1));
  if(kind==='half')  return _ymd(new Date(y,m+6*dir,1));
  return _ymd(new Date(y+dir,m,1));
}
// Pure: turn component rows into the report numbers.
function sepAggregate(rows, from, to, kind){
  const days=Math.round((to-from)/86400000)+1;
  const mode=(kind==='half'||kind==='year'||(kind==='custom'&&days>92))?'month':'day';
  const key=d=>mode==='month'?_ymd(d).slice(0,7):_ymd(d);
  const buckets=new Map();
  if(mode==='day'){ for(let d=new Date(from); d<=to; d=new Date(d.getFullYear(),d.getMonth(),d.getDate()+1)) buckets.set(key(d),{p:new Set(),c:0}); }
  else { for(let d=new Date(from.getFullYear(),from.getMonth(),1); d<=to; d=new Date(d.getFullYear(),d.getMonth()+1,1)) buckets.set(key(d),{p:new Set(),c:0}); }
  const parents=new Set(), byComp={}, byType={}, byBlood={};
  rows.forEach(r=>{
    const pid=r.parent_donation_id;
    parents.add(pid);
    byComp[r.component_type]=(byComp[r.component_type]||0)+1;
    const bt=r.bottle_type||'—', bl=r.blood_type||'غير محدد';
    (byType[bt]=byType[bt]||new Set()).add(pid);
    (byBlood[bl]=byBlood[bl]||new Set()).add(pid);
    const b=buckets.get(key(new Date(r.created_at)));
    if(b){ b.p.add(pid); b.c++; }
  });
  const cnt=o=>Object.fromEntries(Object.entries(o).map(([k,s])=>[k,s.size]));
  return { days, mode, bottles:parents.size, comps:rows.length, perDay:days?parents.size/days:0,
           byComp, byType:cnt(byType), byBlood:cnt(byBlood),
           timeline:[...buckets.entries()].map(([k,v])=>({key:k,bottles:v.p.size,comps:v.c})) };
}

function sepStatsOpen(){
  _sepSelectedType=null;
  const types=Object.keys(COMPONENT_RULES);
  const comps=[...new Set(Object.values(COMPONENT_RULES).flat().map(c=>c.type))];
  const bts=['A+','A-','B+','B-','O+','O-','AB+','AB-'];
  const opt=a=>a.map(x=>`<option value="${esc(x)}">${esc(x)}</option>`).join('');
  G('sepStatsPane').innerHTML=`
    <div style="display:flex;align-items:center;gap:8px;margin-bottom:10px">
      <button class="btn" onclick="loadSeparationBoard()"><i class="ti ti-arrow-right"></i> رجوع</button>
      <div style="font-size:18px;font-weight:800;color:#BE123C">📊 إحصائيات الفصل</div>
    </div>
    <div class="tabs" id="sstKinds" style="flex-wrap:wrap">
      ${Object.entries(_SST_KINDS).map(([k,l])=>`<div class="tab" data-k="${k}" onclick="sepStatsKind('${k}')">${l}</div>`).join('')}
    </div>
    <div id="sstAnchorRow" style="display:flex;gap:6px;align-items:center;margin:10px 0">
      <button class="btn" onclick="sepStatsShift(-1)" title="الفترة السابقة"><i class="ti ti-chevron-right"></i></button>
      <input type="date" id="sstAnchor" class="sinp" style="flex:1" onchange="sepStatsRun()">
      <button class="btn" onclick="sepStatsShift(1)" title="الفترة التالية"><i class="ti ti-chevron-left"></i></button>
    </div>
    <div id="sstCustomRow" style="display:none;gap:6px;margin:10px 0">
      <input type="date" id="sstFrom" class="sinp" style="flex:1" onchange="sepStatsRun()">
      <input type="date" id="sstTo" class="sinp" style="flex:1" onchange="sepStatsRun()">
    </div>
    <div class="fgrid" style="margin-bottom:6px">
      <div class="fgrp"><label>نوع القنينة</label><select id="sstBt" onchange="sepStatsRun()"><option value="">الكل</option>${opt(types)}</select></div>
      <div class="fgrp"><label>المكوّن</label><select id="sstComp" onchange="sepStatsRun()"><option value="">الكل</option>${opt(comps)}</select></div>
      <div class="fgrp"><label>فصيلة الدم</label><select id="sstBl" onchange="sepStatsRun()"><option value="">الكل</option>${opt(bts)}</select></div>
    </div>
    <div id="sstRange" style="font-size:15px;color:#6B7280;margin-bottom:8px"></div>
    <div id="sstResult"></div>`;
  const today=_ymd(new Date());
  G('sstAnchor').value=today; G('sstFrom').value=_ymd(new Date(new Date().getFullYear(),new Date().getMonth(),1)); G('sstTo').value=today;
  window._sstCache=null;   // v367: دخول جديد للشاشة = تحميل جديد؛ بعدها تغيير الفلاتر لا يطلب من السيرفر
  _sepShowLevel(3);
  sepStatsKind('month');
}

function sepStatsKind(k){
  _sstKind=k;
  document.querySelectorAll('#sstKinds .tab').forEach(t=>t.classList.toggle('on', t.dataset.k===k));
  G('sstAnchorRow').style.display = k==='custom' ? 'none' : 'flex';
  G('sstCustomRow').style.display = k==='custom' ? 'flex' : 'none';
  sepStatsRun();
}
function sepStatsShift(dir){
  if(_sstKind==='custom') return;
  G('sstAnchor').value=sepShiftAnchor(_sstKind, G('sstAnchor').value||_ymd(new Date()), dir);
  sepStatsRun();
}

async function sepStatsRun(){
  const my=++_sstToken, kind=_sstKind;
  let from, to;
  if(kind==='custom'){
    const f=G('sstFrom').value, t=G('sstTo').value;
    if(!f||!t){ G('sstResult').innerHTML=''; return; }
    from=_parseYmd(f); to=_parseYmd(t);
    if(from>to){ [from,to]=[to,from]; }
  } else {
    const a=G('sstAnchor').value; if(!a){ G('sstResult').innerHTML=''; return; }
    ({from,to}=sepPeriodRange(kind,a));
  }
  const bt=G('sstBt').value, comp=G('sstComp').value, bl=G('sstBl').value;
  G('sstRange').textContent='من '+fd(_ymd(from))+' إلى '+fd(_ymd(to))+(kind==='week'?'  (السبت ← الجمعة)':'');
  G('sstResult').innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  try{
    const fromIso=new Date(from.getFullYear(),from.getMonth(),from.getDate(),0,0,0,0).toISOString();
    const toIso=new Date(to.getFullYear(),to.getMonth(),to.getDate(),23,59,59,999).toISOString();
    // v367: نحمّل المدى مرة واحدة بلا فلاتر (يُحتفظ به 5 دقائق ما دمنا بالشاشة) ثم نطبّق الفلاتر على الجهاز — النتيجة نفسها بلا طلب جديد عند كل فلتر
    const _key=fromIso+'|'+toIso;
    let base=null;
    if(window._sstCache && _sstCache.key===_key && Date.now()-_sstCache.at<5*60e3) base=_sstCache.rows;
    else{
      base=[];
      for(let p=0;;p+=1000){
        const q=db.from('blood_donations').select('id,parent_donation_id,component_type,bottle_type,blood_type,created_at')
          .not('parent_donation_id','is',null).gte('created_at',fromIso).lte('created_at',toIso)
          .order('created_at').order('id');
        const{data,error}=await q.range(p,p+999);
        if(error) throw error;
        base=base.concat(data||[]);
        if((data||[]).length<1000) break;
      }
      if(my===_sstToken) window._sstCache={key:_key,at:Date.now(),rows:base};
    }
    const rows=base.filter(r=>(!bt||r.bottle_type===bt)&&(!comp||r.component_type===comp)&&(!bl||r.blood_type===bl));
    if(my!==_sstToken) return;            // a newer selection superseded this one
    const agg=sepAggregate(rows,from,to,kind);
    window._SST_LAST={agg,kind,from:_ymd(from),to:_ymd(to),filters:[bt&&('نوع القنينة: '+bt),comp&&('المكوّن: '+comp),bl&&('الفصيلة: '+bl)].filter(Boolean)};
    G('sstResult').innerHTML=sepStatsHtml(window._SST_LAST);
  }catch(e){
    if(my===_sstToken) G('sstResult').innerHTML='<div class="empty"><i class="ti ti-alert-triangle"></i><p>تعذّر التحميل: '+esc(e.message||'')+'</p></div>';
  }
}

function _sstLabel(agg,key){
  if(agg.mode==='month'){ const [y,m]=key.split('-').map(Number); return new Date(y,m-1,1).toLocaleDateString('ar-IQ-u-nu-latn',{month:'long',year:'numeric'}); }
  return fd(key);
}
function sepStatsHtml(S){
  const a=S.agg;
  if(!a.comps) return '<div class="empty"><i class="ti ti-search-off"></i><p>لا توجد عمليات فصل ضمن هذه الفترة والفلاتر</p></div>';
  const rr=(l,v,st)=>`<div class="rr"${st?` style="${st}"`:''}><span>${esc(l)}</span><span class="rv">${v}</span></div>`;
  const sortRows=o=>Object.entries(o).sort((x,y)=>y[1]-x[1]);
  const max=Math.max(1,...a.timeline.map(t=>t.bottles));
  return `
  <div style="display:flex;gap:8px;margin-bottom:10px">
    <button class="btn" onclick="sepStatsPrint()"><i class="ti ti-printer"></i> طباعة</button>
    <button class="btn" onclick="sepStatsExcel()"><i class="ti ti-file-spreadsheet"></i> Excel</button>
  </div>
  <div class="rpt" id="sstRpt">
    <div class="rpt-hd" style="background:#BE123C;color:#fff;padding:14px 18px">
      <div class="rh-t" style="font-size:16px;font-weight:700">إحصائيات الفصل — ${_SST_KINDS[S.kind]}</div>
      <div class="rh-s" style="font-size:13px;opacity:.85;margin-top:2px">${fd(S.from)} إلى ${fd(S.to)}${S.filters.length?' — '+esc(S.filters.join(' | ')):''}</div>
    </div>
    <div class="rpt-body">
      <div class="rs"><div class="rs-t">الملخص</div>
        ${rr('قناني دم كامل مفصولة',fnum(a.bottles))}
        ${rr('مكوّنات ناتجة',fnum(a.comps))}
        ${rr('المعدل اليومي (قنينة/يوم)',a.perDay.toLocaleString('en',{maximumFractionDigits:1}))}
      </div>
      <div class="rs"><div class="rs-t">حسب المكوّن</div>${sortRows(a.byComp).map(([k,v])=>rr(k,fnum(v))).join('')}</div>
      <div class="rs"><div class="rs-t">حسب نوع القنينة (قناني مفصولة)</div>${sortRows(a.byType).map(([k,v])=>rr(k,fnum(v))).join('')}</div>
      <div class="rs"><div class="rs-t">حسب فصيلة الدم (قناني مفصولة)</div>${sortRows(a.byBlood).map(([k,v])=>rr(k,fnum(v))).join('')}</div>
      <div class="rs"><div class="rs-t">التوزيع الزمني — ${a.mode==='month'?'شهرياً':'يومياً'} (قناني / مكوّنات)</div>
        ${a.timeline.map(t=>`<div class="rr" style="align-items:center;gap:8px"><span style="min-width:110px">${esc(_sstLabel(a,t.key))}</span>
          <span style="flex:1;height:8px;background:#f1f1f1;border-radius:4px;overflow:hidden"><span style="display:block;height:100%;width:${(t.bottles/max*100).toFixed(0)}%;background:#BE123C"></span></span>
          <span class="rv" style="min-width:70px;text-align:left">${fnum(t.bottles)} / ${fnum(t.comps)}</span></div>`).join('')}
      </div>
    </div>
  </div>`;
}

function sepStatsPrint(){
  const el=G('sstRpt'); if(!el){ toast('لا يوجد تقرير للطباعة','warning'); return; }
  printHtmlDocument(`<!DOCTYPE html><html lang="ar" dir="rtl"><head><meta charset="UTF-8"><title>إحصائيات الفصل</title>
  <style>body{font-family:'Segoe UI',Arial,sans-serif;direction:rtl;padding:20px;background:#fff;font-size:15px}
  .rpt{border:1px solid #ddd;border-radius:8px;overflow:hidden}.rpt-body{padding:14px}.rs{margin-bottom:12px}
  .rs-t{font-size:14px;font-weight:700;color:#757575;padding:4px 8px;background:#fafafa;border-radius:4px;margin-bottom:6px}
  .rr{display:flex;justify-content:space-between;padding:4px 8px;border-bottom:1px solid #f5f5f5;font-size:14px}.rv{font-weight:700;color:#BE123C}
  @media print{@page{margin:10mm}}</style></head><body>${el.outerHTML}</body></html>`);
}
function sepStatsExcel(){
  const S=window._SST_LAST; if(!S||!S.agg.comps){ toast('لا يوجد تقرير للتصدير','warning'); return; }
  const a=S.agg;
  const sec=(t,rows)=>`<tr><td colspan="3" style="background:#1E293B;color:#fff;font-weight:bold;padding:6px">${esc(t)}</td></tr>`+
    rows.map(r=>`<tr>${r.map(c=>`<td>${esc(String(c))}</td>`).join('')}</tr>`).join('')+`<tr><td>&nbsp;</td></tr>`;
  const cnt=o=>Object.entries(o).sort((x,y)=>y[1]-x[1]);
  const body=`<tr><td colspan="3" style="background:#BE123C;color:#fff;font-weight:bold;padding:8px">إحصائيات الفصل — ${_SST_KINDS[S.kind]} (${S.from} إلى ${S.to})${S.filters.length?' — '+esc(S.filters.join(' | ')):''}</td></tr><tr><td>&nbsp;</td></tr>`+
    sec('الملخص',[['قناني دم كامل مفصولة',a.bottles],['مكوّنات ناتجة',a.comps],['المعدل اليومي (قنينة/يوم)',a.perDay.toFixed(1)]])+
    sec('حسب المكوّن',cnt(a.byComp))+sec('حسب نوع القنينة (قناني مفصولة)',cnt(a.byType))+sec('حسب فصيلة الدم (قناني مفصولة)',cnt(a.byBlood))+
    sec('التوزيع الزمني ('+(a.mode==='month'?'شهرياً':'يومياً')+')',a.timeline.map(t=>[_sstLabel(a,t.key),t.bottles,t.comps]));
  const blob=new Blob(['\uFEFF<html dir="rtl"><head><meta charset="UTF-8"></head><body><table border="1">'+body+'</table></body></html>'],{type:'application/vnd.ms-excel;charset=utf-8'});
  const l=document.createElement('a'); l.href=URL.createObjectURL(blob); l.download='إحصائيات_الفصل_'+S.from+'_'+S.to+'.xls'; l.click();
  toast('✅ تم تصدير التقرير لإكسل','success',3500);
}


// ================================================================
// مخزن صفيحات الريفيوس المؤقت (داخل الفصل): صفيحات قناني الريفيوس المفصولة تنتظر هنا.
// تحديد أكثر من واحدة (سليمة، نفس الفصيلة A/B/AB/O) ← دمجها بقنينة واحدة باسم «Bolling» تُكتب أرقام القناني المدموجة تحتها،
// وتذهب القنينة المدموجة مباشرة لرصيد الصفيحات (التجهيز) بدون أي تأكيد. الأصلية تصير «separated» مربوطة بالجديدة (pooled_into) وتبقى بالأرشيف.
// صفيحة منفردة يمكن نقلها للتجهيز بدون دمج. التي لم يكتمل فحصها تظهر بإطار أحمر ولا تُحدَّد.
// ================================================================
let _splRows=[];
function _splCan(){ return UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission('separation')); }
async function sepPltOpen(){ _splAbo=null; await sepPltReload(); try{ G('sepBoardList').scrollIntoView({block:'start'}); }catch(e){} }
function sepPltBack(){ FV.back('sep'); }
async function sepPltReload(){
  const host=G('sepBoardList'); if(!host) return;
  host.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  try{
    _splRows=await bbFetchAll(()=>db.from('blood_donations')
      .select('id,bottle_number,bottle_type,blood_type,component_type,status,draw_date,expiry_date,serology_result,campaign_name,donors(full_name)')
      .eq('component_type','صفائح دموية').eq('bottle_type','ريفيوس').in('status',['pending_lab','pending_release']).is('pool_numbers',null).is('pooled_into',null).eq('is_deleted',false)
      .order('bottle_number'));
  }catch(e){ host.innerHTML='<div class="empty"><i class="ti ti-alert-triangle"></i><p>تعذّر التحميل: '+esc(e.message||'')+(/pool_numbers|pooled_into|column/i.test(e.message||'')?'<br>شغّل SQL الدمج في Supabase':'')+'</p></div>'; return; }
  sepPltRender();
}
let _splAbo=null;
function sepPltAbo(k){ _splAbo=k; sepPltRender(); try{ G('sepBoardList').scrollIntoView({block:'start'}); }catch(e){} }
function _splCard(r,can){
  const ok=r.status==='pending_release';
  let h=bloodBagCard(Object.assign({},r,{component_type:'صفائح دموية'}),`openBottleDetail('${r.id}')`,true);
  const chk=(ok&&can)?`<input type="checkbox" class="spl-chk" value="${r.id}" data-bn="${r.bottle_number||''}" onclick="event.stopPropagation();sepPltBar()" style="position:absolute;top:6px;right:6px;width:20px;height:20px;z-index:2">`:'';
  h=h.replace('<div class="bb-card-wrap">','<div class="bb-card-wrap"'+(ok?'':' style="opacity:.55" title="بانتظار اكتمال الفحص/التصنيف"')+'>'+chk);
  return h;
}
function sepPltRender(){
  const host=G('sepBoardList'); if(!host) return;
  const abo=x=>String(x||'').replace(/[+-]/g,'')||'—';
  const can=_splCan();
  const head=`<div class="fv-back" onclick="${_splAbo?'sepPltAbo(null)':'sepPltBack()'}"><i class="ti ti-arrow-right"></i> ${_splAbo?'رجوع للفصائل':'رجوع لاستمارات الفصل'}</div>
    <div style="font-weight:800;font-size:18px;color:#92400E;margin-bottom:10px">🟡 مخزن صفيحات الريفيوس المؤقت${_splAbo?' — فصيلة '+_splAbo:''}</div>`;
  if(!_splAbo){   // الطبقة الأولى: الفصائل
    const keys=['A','B','AB','O']; if(_splRows.some(r=>!keys.includes(abo(r.blood_type)))) keys.push('—');
    host.innerHTML=head+(_splRows.length?`<div style="display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:14px">${keys.map(k=>{
      const all=_splRows.filter(r=>abo(r.blood_type)===k), rd=all.filter(r=>r.status==='pending_release').length;
      return `<div onclick="sepPltAbo('${k}')" style="cursor:pointer;text-align:center;border:2px solid #FDE68A;background:linear-gradient(180deg,#FFFBEB,#fff);border-radius:18px;padding:22px 10px;box-shadow:0 4px 14px rgba(180,83,9,.10);transition:transform .15s"><div style="font-weight:900;font-size:34px;color:#92400E">${k}</div><div style="font-weight:800;font-size:26px;margin-top:4px">${all.length}</div><div style="font-size:13.5px;color:#6B7280;font-weight:700;margin-top:2px">${rd} جاهزة${all.length-rd?' · '+(all.length-rd)+' بانتظار الفحص':''}</div></div>`;}).join('')}</div>`
      :'<div class="empty"><i class="ti ti-check"></i><p>لا توجد صفيحات ريفيوس بالمخزن</p></div>');
    return;
  }
  const list=_splRows.filter(r=>abo(r.blood_type)===_splAbo);
  const ready=list.filter(r=>r.status==='pending_release');
  host.innerHTML=head+`<div id="splBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
      <span id="splCount">0 محدد</span>
      <div style="display:flex;gap:6px;flex-wrap:wrap">
        <button class="btn" style="background:#B45309;color:#fff;border:none" onclick="sepPltPool()"><i class="ti ti-layers-union"></i> دمج بقنينة واحدة (Bolling)</button>
        <button class="btn" style="background:#166534;color:#fff;border:none" onclick="sepPltMove()"><i class="ti ti-arrow-move-right"></i> للتجهيز بدون دمج</button>
      </div></div>
    ${list.length?(ready.length&&can?selAllRow('spl-chk','sepPltBar',true):'')+'<div class="bb-grid">'+list.map(r=>_splCard(r,can)).join('')+'</div>':'<div class="empty"><i class="ti ti-check"></i><p>لا توجد صفيحات بهذه الفصيلة</p></div>'}`;
  sepPltBar();
}
function sepPltBar(){
  syncSelAll('spl-chk');
  const n=document.querySelectorAll('.spl-chk:checked').length, bar=G('splBar'); if(!bar) return;
  bar.style.display=n?'flex':'none'; G('splCount').textContent=n+' محدد';
}
function _splSel(){
  const ids=[...document.querySelectorAll('.spl-chk:checked')].map(c=>c.value);
  return {ids, rows:_splRows.filter(r=>ids.includes(r.id))};
}
async function sepPltMove(){
  if(!_splCan()){ toast('⛔ ما عندك صلاحية','error'); return; }
  const{ids,rows}=_splSel(); if(!ids.length){ toast('حدد صفيحة واحدة على الأقل','error'); return; }
  if(rows.some(r=>r.status!=='pending_release')){ toast('بعض المحدد لم يكتمل فحصه','error'); return; }
  if(!(await bbConfirm('نقل '+ids.length+' صفيحة ('+bbSelNums(ids).join('، ')+') إلى التجهيز بدون دمج؟ تدخل رصيد الصفيحات مباشرة.'))) return;
  load(true);
  try{
    // تخرج من مخزن الريفيوس (الذي يشترط pool_numbers فارغاً) وتدخل رصيد الصفيحات برقم قنينتها
    for(const r of rows){
      const{data,error}=await db.from('blood_donations').update({pool_numbers:String(r.bottle_number),status:'in_stock'}).eq('id',r.id).eq('status','pending_release').is('pool_numbers',null).select('id');
      if(error) throw error; if(!data||data.length!==1) throw new Error('تغيّرت حالة الصفيحة '+r.bottle_number+' — حدّث وأعد المحاولة');
    }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:ids[0],new_values:{platelets_to_stock_no_pool:ids.length}});
    toast('✅ انتقلت '+ids.length+' صفيحة إلى التجهيز','success',4500);
    await sepPltReload(); if(typeof refreshPltBox==='function') refreshPltBox();
  }catch(e){ toast('خطأ: '+(e.message||e),'error'); }
  finally{ load(false); }
}
async function sepPltPool(){
  if(!_splCan()){ toast('⛔ ما عندك صلاحية','error'); return; }
  const{ids,rows}=_splSel();
  if(ids.length<2){ toast('اختر صفيحتين على الأقل للدمج','error'); return; }
  if(rows.length!==ids.length){ toast('تعذّر قراءة المحدد، حدّث الصفحة','error'); return; }
  if(rows.some(r=>r.status!=='pending_release')){ toast('الدمج للصفيحات السليمة (المكتمل فحصها) فقط','error'); return; }
  const abo=x=>String(x||'').replace(/[+-]/g,'');
  if(rows.some(r=>!r.blood_type)){ toast('بعض الصفيحات بلا فصيلة','error'); return; }
  if(new Set(rows.map(r=>abo(r.blood_type))).size>1){ toast('⛔ لازم تكون كل الصفيحات من نفس الفصيلة (A / B / AB / O)','error',6000); return; }
  const nums=rows.map(r=>r.bottle_number).sort((a,b)=>a-b);
  if(!(await bbConfirm('دمج '+rows.length+' صفيحات ('+nums.join('، ')+') بقنينة واحدة باسم '+POOL_NAME+' وتدخل التجهيز مباشرة؟ لا يمكن التراجع من التطبيق.'))) return;
  load(true);
  let poolId=null;
  try{
    const{data:full,error:fe}=await db.from('blood_donations').select('id,bottle_number,bottle_type,blood_type,donation_type,draw_date,expiry_date').in('id',ids);
    if(fe) throw fe;
    const bts=new Set(full.map(r=>r.blood_type)); const bt = bts.size===1 ? [...bts][0] : abo(full[0].blood_type);
    const draws=full.map(r=>r.draw_date).filter(Boolean).sort(), exps=full.map(r=>r.expiry_date).filter(Boolean).sort();
    const first=full.slice().sort((a,b)=>a.bottle_number-b.bottle_number)[0];
    const row={donor_id:null,bottle_number:first.bottle_number,bottle_type:first.bottle_type,blood_type:bt,donation_type:first.donation_type,component_type:'صفائح دموية',
      draw_date:draws[0]||null,donation_date:draws[0]||null,expiry_date:exps[0]||null,serology_result:'Negative',serology_type:null,status:'in_stock',
      pool_numbers:nums.join('، '),created_by:SES?.user?.id};
    const ins=await db.from('blood_donations').insert(row).select('id').single();
    if(ins.error) throw ins.error;
    poolId=ins.data.id;
    const up=await db.from('blood_donations').update({status:'separated',pooled_into:poolId}).in('id',ids);
    if(up.error){ await db.from('blood_donations').update({is_deleted:true}).eq('id',poolId); throw up.error; }
    await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'blood_donations',record_id:poolId,new_values:{pool:POOL_NAME,members:nums,blood_type:bt,expiry:row.expiry_date,to:'in_stock'}});
    toast('✅ تم الدمج: '+POOL_NAME+' ('+nums.join('، ')+') — دخلت التجهيز','success',6000);
    await sepPltReload(); if(typeof refreshPltBox==='function') refreshPltBox();
  }catch(e){ toast('خطأ: '+(e.message||e)+(/pool_numbers|pooled_into|column/i.test(e.message||'')?' — شغّل SQL الدمج في Supabase':''),'error',9000); }
  finally{ load(false); }
}
