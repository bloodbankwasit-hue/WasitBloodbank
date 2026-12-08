// ================================================================
// DONORS LIST
// ================================================================
function openDonorsExport(){
  openAdvExport(()=>({
    title:'تصدير متقدم — سجل المتبرعين', filename:'سجل_المتبرعين',
    table:'blood_donations',
    select:'bottle_number,bottle_type,blood_type,component_type,donation_type,donation_date,status,donors(full_name)',
    dates:[{key:'don',label:'تاريخ التبرع',col:'donation_date',type:'date'}],
    orderBy:'bottle_number',
    filters:[bbxBT(), bbxBL(), bbxMulti('comp','المكوّن','component_type',BBX_COMP), bbxMulti('dt','نوع التبرع','donation_type',['طوعي','تعويضي']),
      bbxMulti('st','الحالة','status',BBX_STATUS), ...bbxBN(), bbxName()],
    headers:['رقم القنينة','اسم المتبرع','نوع القنينة','الفصيلة','المكوّن','نوع التبرع','تاريخ التبرع','الحالة'],
    rowMap:r=>[r.bottle_number, r.donors?.full_name||'—', r.bottle_type, r.blood_type||'—', r.component_type||'دم كامل',
      r.donation_type||'—', fd(r.donation_date), AUDIT_STATUS_LABELS[r.status]||r.status]
  }));
}

function _dvLocalDay(d){ d=d||new Date(); const z=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate()); }
// الشاشة تفتح على متبرعي اليوم مباشرة (مثل برنامج المتبرعين القديم): قائمة اليوم + تفاصيل المتبرع المختار.
function _dvSetDay(v){
  if(G('dDateFrom')) G('dDateFrom').value=v;
  if(G('dDateTo'))   G('dDateTo').value=v;
  if(G('dDay'))      G('dDay').value=v;
}
function showDonorsPlaceholder(){
  dvCss();
  _dvSetDay(_dvLocalDay());
  if(G('dSrch')) G('dSrch').value='';
  loadDonors(1);
}
function dvShiftDay(delta){
  const cur=(G('dDateFrom')?.value)||_dvLocalDay();
  const d=new Date(cur+'T12:00:00'); d.setDate(d.getDate()+delta);
  _dvSetDay(_dvLocalDay(d));
  if(G('dSrch')) G('dSrch').value='';
  loadDonors(1);
}
function dvGoToday(){
  _dvSetDay(_dvLocalDay());
  if(G('dSrch')) G('dSrch').value='';
  loadDonors(1);
}
function dvPickDay(v){
  if(!v) return;
  _dvSetDay(v);
  if(G('dSrch')) G('dSrch').value='';
  loadDonors(1);
}
function dvSearchSoon(){
  clearTimeout(window._dvT);
  const v=(G('dSrch')?.value||'').trim();
  // كلمة فارغة = الرجوع لقائمة اليوم؛ غير ذلك ينتظر توقف الكتابة ثم يبحث
  window._dvT=setTimeout(()=>{ if(v===''||v.length>=2) loadDonors(1); }, 450);
}
function dvCss(){
  if(document.getElementById('dvCss')) return;
  const st=document.createElement('style'); st.id='dvCss';
  st.textContent=`
  .dv-wrap{display:grid;grid-template-columns:minmax(0,.8fr) minmax(0,1.5fr);gap:10px;align-items:start}
  @media(max-width:820px){.dv-wrap{grid-template-columns:1fr}}
  .dv-list{background:#fff;border:1px solid #EEF2F6;border-radius:14px;overflow:hidden}
  .dv-lh{display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#334155;color:#fff;font-size:15px;font-weight:700}
  .dv-cnt{background:#DC2626;color:#fff;border-radius:6px;padding:1px 10px;font-size:15px}
  .dv-rows{max-height:64vh;overflow:auto}
  .dv-row{display:flex;align-items:center;gap:10px;padding:9px 12px;border-bottom:1px solid #F1F5F9;cursor:pointer}
  .dv-row:hover{background:#F8FAFC}
  .dv-row.sel{background:#FEF2F2;box-shadow:inset -4px 0 0 #DC2626}
  .dv-bn{min-width:64px;text-align:center;font-weight:800;color:#BE123C;font-size:17px}
  .dv-bt{font-size:12px;color:#757575;display:block;font-weight:500}
  .dv-nm{flex:1;font-size:16px;font-weight:600;color:#1F2937;line-height:1.35}
  .dv-det{background:#fff;border:1px solid #EEF2F6;border-radius:14px;padding:8px;position:sticky;top:4px;display:grid;grid-template-columns:1fr 1fr;column-gap:10px;row-gap:0}
  .dv-det>.dv-full,.dv-det>.dv-btns,.dv-det>.dv-empty{grid-column:1/-1}
  @media(max-width:1000px){.dv-det{grid-template-columns:1fr}}
  .dv-f{display:grid;grid-template-columns:92px 1fr;gap:4px;margin-bottom:4px;align-items:stretch}
  .dv-l{background:#1E1B4B;color:#fff;border-radius:6px;padding:4px 6px;font-size:12.5px;font-weight:700;text-align:center;display:flex;align-items:center;justify-content:center}
  .dv-v{background:#F1F5F9;border:1px solid #E2E8F0;border-radius:6px;padding:4px 8px;font-size:14px;color:#111827;min-height:18px;word-break:break-word}
  .dv-btns{display:grid;grid-template-columns:repeat(auto-fit,minmax(130px,1fr));gap:8px;margin-top:6px}
  .dv-btns button{padding:9px 8px;border:1px solid #CBD5E1;border-radius:8px;font-family:inherit;font-size:15px;font-weight:700;cursor:pointer}
  .dv-empty{padding:34px 12px;text-align:center;color:#9CA3AF;font-size:15px}
  `;
  document.head.appendChild(st);
}
let _dvSel=null;
function _dvStatusLabel(st){ try{ return (typeof AUDIT_STATUS_LABELS!=='undefined' && AUDIT_STATUS_LABELS[st]) || st || ''; }catch(e){ return st||''; } }
async function dvSelect(id){
  _dvSel=id;
  document.querySelectorAll('.dv-row').forEach(el=>el.classList.toggle('sel', el.dataset.id===id));
  const box=G('dvDetail'); if(!box) return;
  box.innerHTML='<div class="dv-empty">جاري التحميل...</div>';
  try{
    const{data:r,error}=await db.from('blood_donations').select('*,donors(*)').eq('id',id).single();
    if(error) throw error;
    if(_dvSel!==id) return;
    const dn=r.donors||{};
    const age=dn.birth_year ? (new Date().getFullYear()-dn.birth_year) : '';
    const sexAge=[age?('العمر '+age):'', dn.gender||''].filter(Boolean).join(' — ');
    const exp=r.expiry_date&&new Date(r.expiry_date)<new Date();
    const f=(l,v,x,full)=>`<div class="dv-f${full?' dv-full':''}"><div class="dv-l">${l}</div><div class="dv-v"${x||''}>${(v===null||v===undefined||v==='')?'&nbsp;':esc(v)}</div></div>`;
    const name=dn.full_name||(r.campaign_name?('🚐 '+r.campaign_name):'');
    const ser=r.serology_result?(r.serology_result==='Negative'?'سالبة':'موجبة'):'لم يُفحص';
    const pid=storeDonorForPrint({id:r.id,donor_name:dn.full_name||'',donor_number:dn.donor_number||'',draw_date:r.draw_date||'',bottle_number:r.bottle_number||0,bottle_type:r.bottle_type||'',
      donation_date:r.donation_date||'',donation_type:r.donation_type||'',birth_year:dn.birth_year||0,gender:dn.gender||'',
      mobile:dn.mobile||'',national_id:dn.national_id||'',address:dn.address||'',expiry_date:r.expiry_date||'',blood_type:r.blood_type||'',
      mother_name:dn.mother_name||'',id_type:dn.id_type||'',patient_name:r.patient_name||'',hospital_name:r.hospital_name||''});
    box.innerHTML=
      f('ID',dn.donor_number)+f('اسم المتبرع',name,'',1)+f('العمر والجنس',sexAge)+f('اسم الأم',dn.mother_name)+
      f('رقم الموبايل',dn.mobile)+f('عنوان السكن',dn.address,'',1)+f('نوع القنينة',r.bottle_type)+f('نوع التبرع',r.donation_type)+
      f('اسم المريض',r.patient_name)+f('تاريخ التبرع',r.donation_date?fd(r.donation_date):'')+
      f('تاريخ النفاد',r.expiry_date?fd(r.expiry_date)+(exp?' ⚠':''):'', exp?' style="color:#BE123C;font-weight:700"':'')+
      f('رقم القنينة',r.bottle_number,' style="font-weight:800;color:#BE123C;font-size:16px"')+
      f('وقت التبرع',r.donation_time?String(r.donation_time).slice(0,8):'')+
      f('الفصيلة / الفحص',(r.blood_type||'—')+' / '+ser)+f('الحالة',_dvStatusLabel(r.status))+
      `<div class="dv-btns">
        <button onclick="printDonorFromList(${pid})" style="background:#DBEAFE;color:#1D4ED8"><i class="ti ti-barcode"></i> طباعة باركود</button>
        <button onclick="editDonorRow('${r.id}')" style="background:#FFEDD5;color:#C2410C"><i class="ti ti-eye"></i> عرض البيانات</button>
      </div>`;
    if(window.innerWidth<=820) box.scrollIntoView({behavior:'smooth',block:'start'});
  }catch(e){ box.innerHTML='<div class="dv-empty">تعذر تحميل التفاصيل: '+esc(e.message||e)+'</div>'; }
}

function showGlobalSearchPlaceholder(){
  G('gsResults').innerHTML='<div class="empty"><i class="ti ti-database-search"></i><p>اكتب أي تفصيلة أعلاه — اسم، هاتف، رقم قنينة، سبب رفض...</p></div>';
}

// Searches across donors/donations AND the rejected-donors list in one pass — the "شامل"
// archive search. Donor identity fields are matched on the donors table itself first (see the
// note in loadDonors about why PostgREST's or() can't reference an embedded table directly).
// The two search modes were separate screens before ("الأرشيف الشامل" and "البحث المتقدم")
// — merged into one, switched by this tab toggle, since they served nearly the same purpose.
function switchSearchMode(mode){
  G('gsModeQuick').classList.toggle('on', mode==='quick');
  G('gsModeAdvanced').classList.toggle('on', mode==='advanced');
  G('quickSearchPane').style.display = mode==='quick' ? 'block' : 'none';
  G('advancedSearchPane').style.display = mode==='advanced' ? 'block' : 'none';
}

async function runGlobalSearch(){
  const raw=(G('gsQuery')?.value||'').trim();
  if(!raw){ toast('يرجى كتابة كلمة بحث','error'); return; }
  const clean=raw.replace(/[,()%*:]/g,'').trim();
  const isNum=!isNaN(clean)&&clean!=='';
  load(true);
  try{
    // 1) Matching donors, by identity fields
    // Split into separate queries instead of one .or() mixing ilike with an eq condition —
    // that combination was confirmed to silently fail to match (see reception.js's rejected-
    // donor check for the full diagnosis); three ilike conditions together are fine, but adding
    // donor_number.eq alongside them in the SAME or() string is not.
    let donorIds=[];
    if(clean){
      const idQueries=[db.from('donors').select('id').eq('is_deleted',false)
        .or(`national_id.ilike.*${clean}*,full_name.ilike.*${clean}*,mobile.ilike.*${clean}*`).limit(500)];
      if(isNum) idQueries.push(db.from('donors').select('id').eq('is_deleted',false).eq('donor_number',clean).limit(500));
      const idResults=await Promise.all(idQueries);
      donorIds=[...new Set(idResults.flatMap(r=>(r.data||[]).map(x=>x.id)))];
    }
    // 2) Matching donations, by bottle number or by the matched donor ids — same reasoning:
    // separate queries instead of mixing eq and in() inside one or() string.
    let donationRows=[];
    const donQueries=[];
    if(isNum) donQueries.push(db.from('blood_donations')
      .select('id,bottle_number,bottle_type,blood_type,component_type,status,donation_date,campaign_name,donors(donor_number,full_name,mobile)')
      .eq('is_deleted',false).eq('bottle_number',clean).limit(100));
    if(donorIds.length) donQueries.push(db.from('blood_donations')
      .select('id,bottle_number,bottle_type,blood_type,component_type,status,donation_date,campaign_name,donors(donor_number,full_name,mobile)')
      .eq('is_deleted',false).in('donor_id',donorIds).order('created_at',{ascending:false}).limit(100));
    if(donQueries.length){
      const donResults=await Promise.all(donQueries);
      const seen=new Set();
      donationRows=donResults.flatMap(r=>r.data||[]).filter(r=>{
        if(seen.has(r.id)) return false;
        seen.add(r.id); return true;
      });
    }
    // 3) Matching rejected donors, by name or reason
    let rejectedRows=[];
    if(clean){
      const{data}=await db.from('rejected_donors').select('id,full_name,rejection_reason,rejection_date,rejection_type')
        .or(`full_name.ilike.*${clean}*,rejection_reason.ilike.*${clean}*`).limit(50);
      rejectedRows=data||[];
    }

    const sections=[];
    if(donationRows.length){
      sections.push(`<div class="sh-t" style="font-size:17px;margin:14px 0 8px"><i class="ti ti-droplet"></i> تبرعات (${donationRows.length})</div>` +
        donationRows.map(r=>`<div class="flow-card">
          <div class="fc-av">${BAG}</div>
          <div style="flex:1">
            <div class="fc-name">${r.donors?.full_name?esc(r.donors.full_name):(r.campaign_name?'متبرع حملة — '+esc(r.campaign_name):'—')} — قنينة ${r.bottle_number||'—'}</div>
            <div class="fc-sub">${r.blood_type||'—'} | ${r.component_type||'دم كامل'} | ${AUDIT_STATUS_LABELS[r.status]||r.status} | ${fd(r.donation_date)}</div>
          </div>
        </div>`).join(''));
    }
    if(rejectedRows.length){
      sections.push(`<div class="sh-t" style="font-size:17px;margin:14px 0 8px"><i class="ti ti-ban"></i> قائمة المرفوضين (${rejectedRows.length})</div>` +
        rejectedRows.map(r=>`<div class="flow-card">
          <div class="fc-av">⛔</div>
          <div style="flex:1">
            <div class="fc-name">${esc(r.full_name||'—')}</div>
            <div class="fc-sub">${esc(r.rejection_reason||'—')} | ${r.rejection_type||'—'} | ${fd(r.rejection_date)}</div>
          </div>
        </div>`).join(''));
    }
    G('gsResults').innerHTML = sections.length ? sections.join('') : '<div class="empty"><i class="ti ti-search"></i><p>لا توجد نتائج</p></div>';
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

async function loadDonors(page=1){
  DPAGE=page; dvCss();
  const PSD=60;
  const s     = G('dSrch')?.value.trim()||'';
  const bgF   = G('dBGFilter')?.value.trim()||'';
  const typeF = G('dTypeFilter')?.value.trim()||'';
  const dFrom = G('dDateFrom')?.value||'';
  const dTo   = G('dDateTo')?.value||'';
  load(true);
  try{
    const SEL='bottle_number,bottle_type,donation_type,donation_date,expiry_date,blood_type,serology_result,status,component_type,campaign_name,id,donors(id,donor_number,full_name,birth_year,national_id)';
    let q;
    if(s){
      // PostgREST's or()/and() only accepts columns on the table being queried — it cannot
      // reference an embedded/joined table's columns (e.g. "donors.full_name") inside or().
      // So donor identity fields (name/mobile/national id/donor number) are matched first,
      // against the donors table directly, then we filter blood_donations by donor_id.
      const clean=s.replace(/[,()%*:]/g,'').trim();
      const isNum=!isNaN(clean)&&clean!=='';
      let donorIds=[];
      if(clean){
        // Two separate queries instead of one .or() mixing ilike with an eq condition — that
        // combination silently fails to match (confirmed while diagnosing the rejected-donor
        // check in reception.js); three ilike conditions together are fine on their own.
        const idQueries=[db.from('donors').select('id').eq('is_deleted',false)
          .or(`national_id.ilike.*${clean}*,full_name.ilike.*${clean}*,mobile.ilike.*${clean}*`).limit(500)];
        if(isNum) idQueries.push(db.from('donors').select('id').eq('is_deleted',false).eq('donor_number',clean).limit(500));
        const idResults=await Promise.all(idQueries);
        donorIds=[...new Set(idResults.flatMap(r=>(r.data||[]).map(x=>x.id)))];
      }
      const orParts=[];
      if(isNum) orParts.push(`bottle_number.eq.${clean}`);
      if(donorIds.length) orParts.push(`donor_id.in.(${donorIds.join(',')})`);
      if(!orParts.length){
        G('dTbl').innerHTML='<div class="empty"><i class="ti ti-users"></i><p>لا توجد نتائج</p></div>';
        G('dPag').innerHTML='';
        load(false);
        return;
      }
      q=db.from('blood_donations').select(SEL,{count:'exact'})
        .eq('is_deleted',false)
        .or(orParts.join(','));
    } else {
      q=db.from('blood_donations').select(SEL,{count:'exact'}).eq('is_deleted',false);
    }
    if(bgF)   q=q.eq('blood_type',bgF);
    if(typeF) q=q.eq('donation_type',typeF);
    // البحث بكلمة يشمل كل التواريخ ما لم يُحدَّد مدى أيام صريح (من ≠ إلى)؛ بدون كلمة = قائمة اليوم المختار
    const _useDates = s ? (dFrom!==dTo) : true;
    if(dFrom && _useDates) q=q.gte('donation_date',dFrom);
    if(dTo   && _useDates) q=q.lte('donation_date',dTo);
    // One row per DONATION, never per resulting component — a separated bottle's components
    // share this same donor/date and would otherwise show up as repeated "duplicate" rows for
    // the same person. The original whole-blood row (component_type stays 'دم كامل' even after
    // separation — only its status changes) already carries a "تم الفصل" tag when that happened,
    // so nothing about the separation is actually hidden, just not repeated per component here.
    q=q.eq('component_type','دم كامل');
    q=q.order('created_at',{ascending:false}).range((page-1)*PSD,page*PSD-1);
    const {data,count,error}=await q; if(error) throw error;
    if(data&&data.length){
      const lbl = s ? 'نتائج البحث (كل التواريخ)' : ('متبرعو يوم '+(dFrom&&dFrom===dTo?fd(dFrom):'المدى المحدد'));
      G('dTbl').innerHTML=`<div class="dv-wrap">
        <div class="dv-list"><div class="dv-lh"><span>${lbl}</span><span class="dv-cnt">${fnum(count)}</span></div>
        <div class="dv-rows">${data.map(r=>{
          const nm=r.donors?.full_name?esc(r.donors.full_name):(r.campaign_name?'🚐 '+esc(r.campaign_name):'—');
          const sub=(s && r.donation_date)?(' · '+fd(r.donation_date)):'';
          return`<div class="dv-row${_dvSel===r.id?' sel':''}" data-id="${r.id}" onclick="dvSelect('${r.id}')">
            <div class="dv-bn">${r.bottle_number!=null?r.bottle_number:'—'}<span class="dv-bt">${esc(r.bottle_type||'')}</span></div>
            <div class="dv-nm">${nm}<span class="dv-bt">${esc(_dvStatusLabel(r.status))}${sub}</span></div>
          </div>`;}).join('')}</div></div>
        <div class="dv-det" id="dvDetail"><div class="dv-empty"><i class="ti ti-user-search" style="font-size:30px;display:block;margin-bottom:6px"></i>اختر متبرعاً من القائمة لعرض تفاصيله</div></div>
      </div>`;
      const tp=Math.ceil(count/PSD);
      G('dPag').innerHTML=tp>1?`<span>إجمالي: ${fnum(count)} سجل — الصفحة ${page} من ${tp}</span>
        <div class="pag-btns">
          <button class="pbtn" onclick="loadDonors(${page-1})" ${page<=1?'disabled':''}>→</button>
          <button class="pbtn on">${page}</button>
          <button class="pbtn" onclick="loadDonors(${page+1})" ${page>=tp?'disabled':''}>←</button>
        </div>`:'';
      if(data.length===1) dvSelect(data[0].id);
      else if(_dvSel && data.some(x=>x.id===_dvSel)) dvSelect(_dvSel);
    } else {
      G('dTbl').innerHTML='<div class="empty"><i class="ti ti-users"></i><p>'+(s?'لا توجد نتائج':'لا توجد تبرعات في هذا اليوم')+'</p></div>';
      G('dPag').innerHTML='';
    }
  }catch(e){toast('خطأ: '+e.message,'error');}
  finally{load(false);}
}

async function editDonorRow(id,opts){
  opts=opts||{};
  load(true);
  try{
    const{data:r,error}=await db.from('blood_donations')
      .select('*,donors(*)').eq('id',id).single();
    if(error) throw error;
    G('ed-donid').value=r.id;
    G('ed-donorid').value=r.donor_id||'';
    if(r.donor_id){
      G('ed-name').value=r.donors?.full_name||'';
      G('ed-name').removeAttribute('readonly');
    } else {
      G('ed-name').value='🚐 '+(r.campaign_name||'متبرع حملة')+' — لا يمكن تعديل بيانات المتبرع (بلا هوية)';
      G('ed-name').setAttribute('readonly','readonly');
    }
    G('ed-by').value=r.donors?.birth_year||'';
    G('ed-gen').value=r.donors?.gender||'ذكر';
    G('ed-mom').value=r.donors?.mother_name||'';
    G('ed-nid').value=r.donors?.national_id||'';
    G('ed-mob').value=r.donors?.mobile||'';
    G('ed-nid').dataset.idt=r.donors?.id_type||''; G('ed-nid').dataset.orig=G('ed-nid').value; G('ed-mob').dataset.orig=G('ed-mob').value;
    G('ed-addr').value=r.donors?.address||'';
    G('ed-job').value=r.donors?.occupation||'';
    G('ed-dtyp').value=r.donation_type||'تعويضي';
    // التبرع الطوعي مقفل نهائياً: لا يُغيَّر نوعه أبداً بعد حفظه
    { const dt=G('ed-dtyp'), lk=(r.donation_type==='طوعي'); dt.disabled=lk; dt.dataset.lock=lk?'طوعي':'';
      dt.title=lk?'التبرع الطوعي لا يمكن تعديل نوعه':''; let h=G('ed-dtyp-lock'); if(h) h.remove();
      if(lk){ h=document.createElement('div'); h.id='ed-dtyp-lock'; h.style.cssText='font-size:13px;color:#B45309;margin-top:3px'; h.textContent='🔒 طوعي — لا يمكن تعديله'; dt.parentNode.appendChild(h); } }
    G('ed-btyp').value=r.bottle_type||'مفلتر';
    G('ed-bnum').value=r.bottle_number||'';
    G('ed-pat').value=r.patient_name||'';
    G('ed-hosp').value=r.hospital_name||'';
    G('ed-ddate').value=r.donation_date||'';
    G('ed-dtime').value=r.donation_time||'';
    G('ed-draw').value=r.draw_date||'';
    G('ed-exp').value=r.expiry_date||'';
    G('ed-bt').value=r.blood_type||'';
    G('ed-bp').value=r.blood_pressure||'';
    G('ed-wt').value=r.weight||'';
    G('ed-pulse').value=r.pulse||'';
    G('ed-hgb').value=r.hemoglobin||'';
    if(G('ed-temp')) G('ed-temp').value=r.temperature||'';
    G('ed-ser').value=r.serology_result||'';   // '' = not tested yet (never default to Negative)
    G('ed-sert').value=r.serology_type||'HIV';
    toggleEdSer();
    { const _f=G('ed-bnum'); if(_f) delete _f.dataset.keep; const _h=G('ed-bnum-hint'); if(_h) _h.style.display='none'; }
    const md=G('editDonorModal'); md.dataset.status=r.status||''; md.dataset.origType=r.bottle_type||''; md.dataset.noEdit=opts.noEdit?'1':'';
    edSetMode(!!opts.edit && !opts.noEdit);
    md.classList.add('on');
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

// View mode = every field locked + «تعديل الاستمارة» button; edit mode = unlocked. Bottle type can change only before the draw.
function edSetMode(editable){
  const md=G('editDonorModal'); if(!md) return;
  md.classList.toggle('view',!editable);
  md.querySelectorAll('.modal-body input,.modal-body select,.modal-body textarea').forEach(el=>{ if(el.type!=='hidden') el.disabled=!editable; });
  // نتيجة الفحوصات (سالب/موجب) تُحدَّد من قسم الفيروسات فقط — تُعرض هنا للاطلاع ولا تُعدَّل من نافذة التعديل
  ['ed-ser','ed-sert'].forEach(i=>{ const e=G(i); if(e){ e.disabled=true; e.title='تُحدَّد من قسم الفيروسات فقط'; } });
  { const e=G('ed-bt'); if(e){ e.disabled=true; e.title='الفصيلة تُحدَّد من وحدة التصنيف فقط'; } }
  const bt=G('ed-btyp');
  if(editable && md.dataset.status!=='pending_draw'){ bt.disabled=true; bt.title='لا يمكن تغيير نوع القنينة بعد السحب'; } else bt.title='';
  G('edTitleTx').textContent = editable ? 'تعديل بيانات المتبرع' : 'معاينة بيانات المتبرع';
  G('edTitleIc').className = 'ti ' + (editable ? 'ti-edit' : 'ti-eye');
  G('edGoEdit').style.display = (!editable && !md.dataset.noEdit) ? '' : 'none';
  G('edBtnPrint').style.display = G('edBtnSave').style.display = editable ? '' : 'none';
  G('edBtnCancel').innerHTML = editable ? '<i class="ti ti-x"></i> إلغاء' : '<i class="ti ti-x"></i> إغلاق';
}
function edUnlock(){ edSetMode(true); }
// Bottle type picked in the editor: the new number is only taken from the server at SAVE time (so two PCs can never get the same
// one) — make that visible instead of leaving the old number on screen as if nothing will change.
function edTypeChanged(){
  const md=G('editDonorModal'), nt=G('ed-btyp').value, h=G('ed-bnum-hint'), f=G('ed-bnum');
  if(!md||!f) return;
  const changed = md.dataset.status==='pending_draw' && nt && nt!==md.dataset.origType;
  if(changed){
    if(!f.dataset.keep) f.dataset.keep=f.value;
    if(!(typeof seqKey==='function' && seqKey(nt)===seqKey(md.dataset.origType))) f.value='— يُحدَّد عند الحفظ —';
    if(h){ h.style.display='block'; h.textContent = (typeof seqKey==='function' && seqKey(nt)===seqKey(md.dataset.origType))
      ? 'النوعان ضمن تسلسل واحد: يبقى رقم القنينة '+f.dataset.keep+' كما هو.'
      : 'سيأخذ رقماً جديداً من تسلسل «'+nt+'» عند الحفظ، ويرجع الرقم '+f.dataset.keep+' للتسلسل.'; }
  } else {
    if(f.dataset.keep){ f.value=f.dataset.keep; delete f.dataset.keep; }
    if(h) h.style.display='none';
  }
}

function toggleEdSer(){ G('edSerTypGrp').style.display=G('ed-ser').value==='Positive'?'flex':'none'; }

async function saveDonorEdit(printAfter){
  const donId=G('ed-donid').value, donorId=G('ed-donorid').value;
  const dd=G('ed-ddate').value;
  // Campaign-drawn bottles have no linked donor — skip the identity requirement/update for them.
  if(donorId){
    const nm=G('ed-name').value.trim(), by=parseInt(G('ed-by').value);
    if(!nm||!by||!dd){ toast('يرجى تعبئة: الاسم، سنة التولد، تاريخ التبرع','error'); return; }
  } else if(!dd){
    toast('يرجى تعبئة تاريخ التبرع','error'); return;
  }
  { const _m=G('ed-mob'), _n=G('ed-nid'); const _e=(_m.value.trim()!==(_m.dataset.orig||'').trim()?bbIdLenError(_m):'')||(_n.value.trim()!==(_n.dataset.orig||'').trim()?bbIdLenError(_n):''); if(_e){ toast('⚠️ '+_e,'error',3500); return; } }
  load(true);
  try{
    // Bottle type changed before the draw: one atomic RPC returns the old number to the pool and takes a new one
    // from the new type (pool first, then its sequence) — nothing is lost if it fails.
    const md=G('editDonorModal'), newType=G('ed-btyp').value;
    let sameSeqType=false;
    if(md.dataset.status==='pending_draw' && newType && newType!==md.dataset.origType && typeof seqKey==='function' && seqKey(newType)===seqKey(md.dataset.origType)){
      // النوعان ضمن تسلسل واحد (أحادي/ثنائي/رباعي/رباعي SAG/مفلتر): الرقم نفسه يبقى، يتغيّر النوع فقط ولا حاجة لدالة السيرفر
      sameSeqType=true;
    } else if(md.dataset.status==='pending_draw' && newType && newType!==md.dataset.origType){
      if(!IS_ONLINE){
        // بدون إنترنت: الرقم الجديد من حاسبة الجهاز (يُطبع على الملصق فوراً)، والقديم يرجع لمخزن نوعه محلياً، ويُثبَّت كله بالسيرفر عند المزامنة بنفس ترتيب دالة السيرفر
        const oldType=md.dataset.origType, oldNum=parseInt(G('ed-bnum').dataset.keep)||null, nk=seqKey(newType);
        if(!(window.bbm && bbm.allocBN)) throw new Error('تغيير النوع بدون إنترنت غير متاح على هذا الجهاز (لا توجد نسخة محلية للتسلسل)');
        const a=await bbm.allocBN(nk);
        if(a && a.finished){ try{ showSeqEndModal(nk,true); }catch(x){} throw new Error('انتهى تسلسل «'+newType+'» — لا يمكن تغيير النوع'); }
        if(!a || !a.number) throw new Error('لا توجد نسخة محلية لتسلسل «'+newType+'» على هذا الجهاز — اتصل بالإنترنت مرة واحدة ثم أعد المحاولة');
        const q=await enqueueOp('typechange',{donation_id:donId,old_type:oldType,new_type:newType,old_number:oldNum,new_number:a.number,pool_id:a.poolId||null,seq_id:a.seqId||null,renewed:!!a.renewed});
        if(q==null) throw new Error('تعذر حفظ العملية محلياً — لم يتغيّر شيء');
        await bbm.commitBN(nk,a.number);
        try{ await bbm.applyLocal('blood_donations',[['update',[{bottle_type:newType,bottle_number:a.number}]],['eq',['id',donId]]]); }catch(x){}
        if(oldNum){ try{ await bbm.applyWrite('bottle_number_pool',[['insert',[{bottle_type:seqKey(oldType),bottle_number:oldNum}]]]); }catch(x){} }
        G('ed-bnum').value=a.number; delete G('ed-bnum').dataset.keep; md.dataset.origType=newType;
        sameSeqType=false;
        try{ const _q=await getPendingQueue(); updateOfflineBar('offline',_q.length+' عملية معلّقة'); }catch(x){}
        toast('🔁 (بدون إنترنت) تغيّر النوع إلى «'+newType+'» — رقم القنينة الجديد: '+a.number+(oldNum?(' (الرقم القديم '+oldNum+' رجع للمخزن)'):'')+'. أعد طباعة الملصق. يُثبَّت بالسيرفر عند عودة الإنترنت.','warning',9000);
      } else {
      const{data:cr,error:ce}=await db.rpc('change_bottle_type',{p_donation:donId,p_new_type:newType});
      if(ce) throw new Error(ce.message||'تعذر تغيير نوع القنينة');
      G('ed-bnum').value=cr.bottle_number; delete G('ed-bnum').dataset.keep; md.dataset.origType=newType;
      sameSeqType=false;
      toast('🔁 تغيّر النوع إلى «'+newType+'» — رقم القنينة الجديد: '+cr.bottle_number+' (الرقم القديم '+cr.old_number+' رجع للمخزن). أعد طباعة الملصق إن كان مطبوعاً.','info',9000);
      }
    }
    if(donorId){
      const nm=G('ed-name').value.trim();
      const{error:de}=await db.from('donors').update({
        full_name:nm, birth_year:parseInt(G('ed-by').value), gender:G('ed-gen').value,
        mother_name:G('ed-mom').value.trim()||null, national_id:G('ed-nid').value.trim()||null,
        mobile:G('ed-mob').value.trim()||null, address:G('ed-addr').value.trim()||null,
        occupation:G('ed-job').value.trim()||null
      }).eq('id',donorId);
      if(de) throw de;
    }

    const{error:doe}=await db.from('blood_donations').update({
      donation_type:G('ed-dtyp').dataset.lock||G('ed-dtyp').value,
      patient_name:G('ed-pat').value.trim()||null, hospital_name:G('ed-hosp').value.trim()||null,
      donation_date:dd, donation_time:G('ed-dtime').value||null,
      draw_date:G('ed-draw').value||null, expiry_date:G('ed-exp').value||null,
      blood_pressure:G('ed-bp').value.trim()||null,
      weight:parseFloat(G('ed-wt').value)||null, pulse:parseInt(G('ed-pulse').value)||null,
      hemoglobin:parseFloat(G('ed-hgb').value)||null,
      temperature:parseFloat(G('ed-temp')?.value)||null,
      ...(sameSeqType?{bottle_type:newType}:{})
    }).eq('id',donId);
    if(doe) throw doe;

    await db.from('audit_log').insert({
      user_id:SES?.user?.id, user_name:UPROF?.full_name,
      action:'UPDATE', table_name:'blood_donations',
      record_id:donId, new_values:{donor:donorId?G('ed-name').value.trim():'حملة', bottle:G('ed-bnum').value}
    });

    toast('✅ تم حفظ التعديلات','success');
    G('editDonorModal').classList.remove('on');
    // Refresh whichever screens show this record (the data is already saved — a refresh problem must never look like a failed save).
    try{
      if(G('s-donors')?.classList.contains('on')) await loadDonors(DPAGE);
      else if((G('s-draw')?.classList.contains('on')||G('s-trima')?.classList.contains('on')) && typeof reloadDrawView==='function') await reloadDrawView();
      else if(typeof FV!=='undefined' && FV.refresh){
        for(const [sec,u] of [['classification','classification'],['virology','virology'],['separation','sep']]){ if(G('s-'+sec)?.classList.contains('on')){ try{ await FV.refresh(u); }catch(e){} } }
      }
      if(G('collectionModal')?.classList.contains('on') && typeof colRender==='function') await colRender();
    }catch(re){ console.log('refresh after edit:',re); toast('تم الحفظ — حدّث الصفحة لرؤية التغيير','info',4000); }
    if(printAfter===true){
      // The print routine re-reads the saved record from the database (by id), so the new data is what prints.
      _lastDonation={id:donId, donor_name:G('ed-name').value.trim(), bottle_number:G('ed-bnum').value, bottle_type:G('ed-btyp').value,
        donation_type:G('ed-dtyp').dataset.lock||G('ed-dtyp').value, donation_date:dd, donation_time:G('ed-dtime').value||'',
        birth_year:parseInt(G('ed-by').value)||0, gender:G('ed-gen').value, mother_name:G('ed-mom').value.trim(),
        national_id:G('ed-nid').value.trim(), mobile:G('ed-mob').value.trim(), address:G('ed-addr').value.trim(),
        occupation:G('ed-job').value, patient_name:G('ed-pat').value.trim(), hospital_name:G('ed-hosp').value.trim(),
        blood_pressure:G('ed-bp').value.trim(), pulse:G('ed-pulse').value, temperature:G('ed-temp')?.value||'',
        weight:G('ed-wt').value, hemoglobin:G('ed-hgb').value};
      await exportDonorFormPDF();
    }
  }catch(e){ toast('خطأ في الحفظ: '+e.message,'error'); }
  finally{ load(false); }
}

async function deleteDonorRow(id,name){
  if(!(await bbConfirm(`هل تريد حذف تبرع "${name}"؟ سيتم إخفاؤه من كل القوائم والتقارير، ولا يمكن التراجع عن هذا الإجراء من الواجهة. (إذا كان بانتظار السحب يرجع رقم القنينة للاستخدام)`))) return;
  load(true);
  try{
    // Still waiting for the draw → no blood was taken, so release the bottle number for reuse (same as «انسحب»).
    const{data:cur}=await db.from('blood_donations').select('status,bottle_number,bottle_type').eq('id',id).single();
    const{error}=await markDonationExit(id,'deleted');
    if(error) throw error;
    // release only AFTER the delete really succeeded
    if(cur?.status==='pending_draw' && cur.bottle_number && cur.bottle_type){
      await releaseBottleNumber(cur.bottle_type,cur.bottle_number);
    }
    await db.from('audit_log').insert({
      user_id:SES?.user?.id, user_name:UPROF?.full_name,
      action:'DELETE', table_name:'blood_donations',
      record_id:id, new_values:{donor:name}
    });
    toast('تم حذف الإدخال','success');
    await loadDonors(DPAGE);
  }catch(e){ toast('خطأ: '+e.message,'error'); }
  finally{ load(false); }
}

async function exportDonors(){
  toast('جاري تحضير الملف...','info'); load(true);
  const {data}=await db.from('blood_donations')
    .select('*,donors(donor_number,full_name,birth_year,gender,mother_name,national_id,mobile,address,occupation)')
    .eq('is_deleted',false).order('bottle_number',{ascending:false});
  load(false); if(!data) return;
  const hd=['رقم المتبرع','الاسم','سنة التولد','الجنس','اسم الأم','البطاقة','الموبايل','العنوان','المهنة','رقم القنينة','نوع القنينة','نوع التبرع','اسم المريض','المستشفى','تاريخ التبرع','وقت التبرع','تاريخ السحب','تاريخ النفاد','فصيلة الدم','ضغط الدم','الوزن','النبض','الهيموكلوبين','الفحوصات'];
  const rows=data.map(r=>[r.donors?.donor_number,r.donors?.full_name,r.donors?.birth_year,r.donors?.gender,r.donors?.mother_name,r.donors?.national_id,r.donors?.mobile,r.donors?.address,r.donors?.occupation,r.bottle_number,r.bottle_type,r.donation_type,r.patient_name,r.hospital_name,r.donation_date,r.donation_time,r.draw_date,r.expiry_date,r.blood_type,r.blood_pressure,r.weight,r.pulse,r.hemoglobin,r.serology_result].map(v=>`"${v??''}"`));
  const csv='\uFEFF'+[hd.join(','),...rows.map(r=>r.join(','))].join('\n');
  const a=document.createElement('a');
  a.href=URL.createObjectURL(new Blob([csv],{type:'text/csv;charset=utf-8'}));
  a.download=`مصرف_الدم_${new Date().toISOString().split('T')[0]}.csv`; a.click();
  toast('تم التصدير بنجاح','success');
}


// ── المنسحبون والمرفوضون طبياً (لم يُسحب منهم دم): صفوف محذوفة ناعماً تخفيها سياسة القراءة، فتُقرأ بدالة donation_exits_list ──
function openExitsList(){
  let m=G('exitsModal');
  if(!m){
    m=document.createElement('div'); m.className='overlay'; m.id='exitsModal'; m.style.zIndex=9000;
    m.innerHTML=`<div class="modal" style="width:min(820px,97vw);max-height:92vh"><div class="modal-title"><i class="ti ti-user-off"></i> المنسحبون والمرفوضون طبياً</div>
      <div class="modal-body" style="min-width:0">
        <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:10px;align-items:end">
          <div class="fgrp" style="margin:0"><label>من</label><input type="date" id="ex-from"></div>
          <div class="fgrp" style="margin:0"><label>إلى</label><input type="date" id="ex-to"></div>
          <div class="fgrp" style="margin:0"><label>النوع</label><select id="ex-why"><option value="">الكل</option><option value="withdrawn">انسحب</option><option value="medical_reject">رفض طبي</option></select></div>
          <button class="btn btn-p" onclick="loadExitsList()"><i class="ti ti-search"></i> عرض</button></div>
        <div id="ex-body"></div></div>
      <div class="modal-foot"><button class="btn" onclick="G('exitsModal').classList.remove('on')"><i class="ti ti-x"></i> إغلاق</button></div></div>`;
    document.body.appendChild(m);
    const t=new Date(), f=new Date(t.getTime()-30*864e5), y=d=>d.toLocaleDateString('en-CA');
    G('ex-from').value=y(f); G('ex-to').value=y(t);
  }
  m.classList.add('on'); loadExitsList();
}
async function loadExitsList(){
  const body=G('ex-body'); body.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  try{
    const{data,error}=await db.rpc('donation_exits_list',{p_from:G('ex-from').value||null,p_to:G('ex-to').value||null}); if(error) throw error;
    const why=G('ex-why').value, L={withdrawn:'انسحب',medical_reject:'رفض طبي'};
    const rows=(data||[]).filter(r=>!why||r.exit_reason===why);
    if(!rows.length){ body.innerHTML='<div class="empty"><i class="ti ti-check"></i><p>لا يوجد منسحبون أو مرفوضون طبياً في هذه الفترة</p></div>'; return; }
    const nw=rows.filter(r=>r.exit_reason==='withdrawn').length;
    body.innerHTML=`<div style="font-weight:700;margin-bottom:8px">${rows.length} حالة — انسحاب ${nw} · رفض طبي ${rows.length-nw}${rows.length>=3000?' (معروض أحدث 3000)':''}</div>
      <div class="tw"><table><thead><tr><th>#</th><th>التاريخ</th><th>الاسم</th><th>رقم المتبرع</th><th>النوع</th><th>الحالة</th></tr></thead><tbody>${rows.map((r,i)=>`<tr><td>${i+1}</td><td>${r.donation_date?fd(r.donation_date):'—'}</td><td>${esc(r.full_name||'—')}</td><td>${esc(r.donor_number||'—')}</td><td>${esc(r.bottle_type||r.donation_type||'—')}</td><td>${r.exit_reason==='withdrawn'?'<span style="color:#B45309">انسحب</span>':'<span style="color:#B91C1C">رفض طبي</span>'}</td></tr>`).join('')}</tbody></table></div>`;
  }catch(e){ body.innerHTML='<div class="empty"><p style="color:#B91C1C">⛔ '+esc(e.message||e)+'</p><p style="font-size:13px">إذا كانت أول مرة: شغّل SQL الدالة في Supabase، ويلزم اتصال بالإنترنت.</p></div>'; }
}
