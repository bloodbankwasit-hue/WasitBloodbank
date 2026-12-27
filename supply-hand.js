// ================================================================
// التجهيز by hand — تجهيز قناني الرصيد لمريض/مستشفى بإدخال أرقام القناني يدوياً.
// اسم المريض والمستشفى ونوع التعويض مرة واحدة؛ كل صف = رقم قنينة + مكوّن موجود فعلاً بالرصيد.
// التجهيز يتم بعملية واحدة (RPC dispatch_bottles): إما تُجهَّز كل القناني أو لا شيء.
// ================================================================
const SH_LABEL = { 'دم كامل':'دم', 'دم مضغوط':'دم مضغوط', 'دم مفلتر':'دم مفلتر', 'بلازما':'بلازما', 'صفائح دموية':'صفيحات دموية', 'بروتين بارد':'Cryo' };
const SH_ORDER = ['دم كامل','دم مضغوط','دم مفلتر','صفائح دموية','بلازما','بروتين بارد'];
let _shRows = [], _shSeq = 0, _shBusy = false;
const shEsc = s => (typeof esc==='function' ? esc(s) : String(s==null?'':s));

function shEnsureModal(){
  if(G('supplyHandModal')) return;
  const hosp = [...(G('rc-hosp')?.options||[])].filter(o=>o.value && o.value!=='أخرى').map(o=>o.value);
  const m = document.createElement('div');
  m.className='overlay'; m.id='supplyHandModal';
  m.innerHTML = `<style>
    #supplyHandModal input,#supplyHandModal select{font-size:22px;min-height:56px;padding:10px 14px;box-sizing:border-box}
    #supplyHandModal label{font-size:16px}
    #supplyHandModal #sh-rows input,#supplyHandModal #sh-rows select{width:100%;max-width:100%;min-width:0}
    #supplyHandModal #sh-rows button{width:56px;min-width:56px;padding:0;justify-content:center;flex:none}
    #supplyHandModal .shr-info{font-size:22px}
  </style><div class="modal" style="width:min(1400px,98vw);max-height:94vh">
    <div class="modal-title"><i class="ti ti-hand-grab"></i> تجهيز by hand</div>
    <div class="modal-body">
      <div class="fgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <div class="fgrp"><label>اسم المريض *</label><input type="text" id="sh-pat" placeholder="اسم المريض"></div>
        <div class="fgrp"><label>المستشفى *</label>
          <select id="sh-hosp" onchange="G('sh-hosp-o').style.display=this.value==='أخرى'?'block':'none'"><option value="">— اختر —</option>${hosp.map(h=>`<option value="${shEsc(h)}">${shEsc(h)}</option>`).join('')}<option value="أخرى">أخرى</option></select>
          <input type="text" id="sh-hosp-o" placeholder="اكتب اسم المستشفى" style="display:none;margin-top:5px"></div>
      </div>
      <div id="sh-rows" style="margin-top:12px"></div>
      <button class="btn" id="sh-add" onclick="shAddRow()" style="margin-top:6px"><i class="ti ti-plus"></i> إضافة تجهيز</button>
      <div id="sh-sum" style="margin-top:12px;padding:10px 12px;border:1px solid #BBF7D0;background:#F0FDF4;border-radius:10px;font-size:15px;line-height:1.9;display:none"></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="G('supplyHandModal').classList.remove('on')"><i class="ti ti-x"></i> إلغاء</button>
      <button class="btn btn-p" id="sh-go" onclick="shSubmit()"><i class="ti ti-check"></i> تجهيز</button>
    </div></div>`;
  document.body.appendChild(m);
}

function shOpen(){
  shEnsureModal();
  ['sh-pat','sh-hosp-o'].forEach(i=>G(i).value='');
  G('sh-hosp').value=''; G('sh-hosp-o').style.display='none';
  _shRows=[]; G('sh-rows').innerHTML=''; shAddRow(true);
  shSummary(); shCompChange();
  G('supplyHandModal').classList.add('on');
  setTimeout(()=>G('sh-pat').focus(),50);
}

// قنينة الدمج (Bolling): صف واحد يحمل أرقام كل الأعضاء في pool_numbers (أصغر رقم هو رقم الصف). تُكتب كل الأرقام مرتبة تحت الاسم.
function shPoolNums(x){
  if(!x || typeof bbIsPool!=='function' || !bbIsPool(x)) return [];
  const v=x.pool_numbers, a=Array.isArray(v)?v:String(v).split(/[^0-9]+/);
  return [...new Set(a.filter(Boolean).map(Number))].sort((p,q)=>p-q);
}
function shInfoTxt(r,opt){
  const ready=r.opts||[]; if(!ready.length) return '—';
  // عزل اتجاه النص (RLI للنوع، LRI للفصيلة) كي لا تنقلب إشارة +/− عن الفصيلة (مثل «رباعي SAG / O+»)
  const _iso=(t,l)=>(l?'\u2066':'\u2067')+t+'\u2069';
  return opt ? (_iso(opt.bottle_type||'—')+' / '+_iso(bbBt(opt.blood_type,opt.component_type)||'—',true))
             : (_iso(ready[0].bottle_type||'—')+' / '+_iso(bbBt(ready[0].blood_type,ready.every(x=>bbNoSign(x.component_type))?'بلازما':'')||'—',true));
}
// opt = الخيار المحدد (أو الوحيد): إن كان قنينة دمج يظهر «Bolling» وتحته أرقام الدمج بخط أصغر
function shInfoSet(id,txt,opt){
  const info=G('shi-'+id); if(!info) return;
  const nums=shPoolNums(opt);
  if(!nums.length){ info.textContent=txt; return; }
  info.innerHTML='<div><span style="color:#B45309">Bolling</span> — '+shEsc(txt)+'</div>'
    +'<div style="font-size:14px;font-weight:600;color:#64748B;line-height:1.7;margin-top:2px">أرقام الدمج ('+nums.length+'): '+nums.map(shEsc).join('، ')+'</div>';
}
function shInfoRefresh(id){
  const r=_shRows.find(x=>x.id===id); if(!r || !(r.opts||[]).length) return;
  const opt=r.opts.find(o=>o.id===r.pick)||null;
  shInfoSet(id,shInfoTxt(r,opt),opt||(r.opts.length===1?r.opts[0]:null));
}
const SH_BOOK='تجهيز بكتاب';
// «تجهيز بكتاب»: قيد فقط (يُسجَّل ويظهر بالإحصائيات) — لا قناني ولا سحب من الرصيد
function shRowComp(id){
  const v=G('shc-'+id)?.value, o=G('shco-'+id), book=v===SH_BOOK;
  if(o) o.style.display = v==='أخرى' ? 'block' : 'none';
  // «تجهيز بكتاب»: قيد فقط — لا قنينة ولا سحب من الرصيد
  const n=G('shn-'+id), sl=G('shs-'+id), m=G('shm-'+id), i=G('shi-'+id);
  if(n){ n.disabled=book; if(book){ n.value=''; } }
  if(book){ const r=_shRows.find(x=>x.id===id); if(r){ r.num=''; r.opts=[]; r.pick=''; r.looked=0; } if(sl){ sl.innerHTML='<option value="">—</option>'; sl.disabled=true; } if(i) i.textContent='—'; if(m){ m.style.color='#0F766E'; m.textContent='🧾 تجهيز بكتاب — قيد فقط، لا تُسحب قنينة من الرصيد'; } shRefreshOptions(); shSummary(); }
  else if(m && m.textContent.indexOf('تجهيز بكتاب')>=0){ m.textContent=''; }
  shCompChange();
}
function shCompChange(){
  const go=G('sh-go'); if(!go) return;
  const only=_shRows.length>0 && _shRows.every(r=>(G('shc-'+r.id)?.value)===SH_BOOK);
  go.innerHTML = only ? '<i class="ti ti-device-floppy"></i> حفظ' : '<i class="ti ti-check"></i> تجهيز';
}

function shAddRow(noFocus){
  const id=++_shSeq; _shRows.push({id, num:'', opts:[], pick:'', msg:''});
  const d=document.createElement('div'); d.id='shr-'+id;
  d.style.cssText='display:flex;gap:8px;align-items:flex-start;flex-wrap:wrap;padding:8px;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:8px;background:#fff';
  d.innerHTML=`<div class="fgrp" style="width:220px"><label>رقم القنينة</label><input type="text" inputmode="numeric" id="shn-${id}" placeholder="رقم" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');clearTimeout(window._shT${id});window._shT${id}=setTimeout(()=>shLookup(${id}),700)" onchange="shLookup(${id})" onkeydown="if(event.key==='Enter'){event.preventDefault();shLookup(${id},true)}"></div>
    <div class="fgrp" style="flex:1;min-width:150px"><label>النوع / الفصيلة</label><div id="shi-${id}" class="shr-info" style="padding:9px 4px;font-weight:700;color:#374151">—</div></div>
    <div class="fgrp" style="width:260px"><label>المكوّن</label><select id="shs-${id}" onchange="shPick(${id})" disabled><option value="">—</option></select></div>
    <div class="fgrp" style="width:300px"><label>نوع التعويض</label><select id="shc-${id}" onchange="shRowComp(${id})"><option value="">— اختر —</option><option value="عوض">عوض</option><option value="بثمن">بثمن</option><option value="مجاني (الإدارة)">مجاني (الإدارة)</option><option value="أخرى">أخرى</option></select><input type="text" id="shco-${id}" placeholder="اكتب نوع التعويض" style="display:none;margin-top:5px;width:100%"></div>
    <button class="btn" title="حذف الصف" onclick="shDelRow(${id})" style="margin-top:26px;color:#B91C1C;min-height:56px"><i class="ti ti-x"></i></button>
    <div id="shm-${id}" style="flex-basis:100%;font-size:14px;font-weight:600"></div>`;
  G('sh-rows').appendChild(d);
  if(!noFocus) G('shn-'+id).focus();
}
function shDelRow(id){
  if(_shRows.length<=1){ const r=_shRows[0]; G('shn-'+r.id).value=''; shLookup(r.id); return; }
  _shRows=_shRows.filter(r=>r.id!==id); G('shr-'+id)?.remove(); shSummary();
}

async function shLookup(id,enter){
  const r=_shRows.find(x=>x.id===id); if(!r) return;
  const num=parseInt(G('shn-'+id).value);
  if(num && num===r.looked){ if(enter){ if(r.pick) shAddRowIfLast(id); else G('shs-'+id)?.focus(); } return; }
  r.looked=num||0;
  r.num=num||''; r.opts=[]; r.pick='';
  shCompVis(id);
  const sel=G('shs-'+id), info=G('shi-'+id), msg=G('shm-'+id);
  sel.innerHTML='<option value="">—</option>'; sel.disabled=true; info.textContent='—'; msg.textContent=''; msg.style.color='';
  if(!num){ shSummary(); return; }
  let{data,error}=await db.from('blood_donations')
    .select('id,bottle_number,bottle_type,blood_type,component_type,status,expiry_date,is_deleted,unit_suffix,pool_numbers')
    .eq('bottle_number',num).eq('is_deleted',false);
  if(error && /unit_suffix|pool_numbers/.test(error.message||'')) ({data,error}=await db.from('blood_donations').select('id,bottle_number,bottle_type,blood_type,component_type,status,expiry_date,is_deleted').eq('bottle_number',num).eq('is_deleted',false));
  if(error){ msg.style.color='#B91C1C'; msg.textContent='تعذر البحث: '+error.message; return; }
  const today=bbToday();
  let rows=data||[];
  { const pooled=await bbPooledPlatelets(num); pooled.forEach(p=>{ if(!rows.some(x=>x.id===p.id)) rows.push(p); }); }
  if(!rows.length){ msg.style.color='#B91C1C'; msg.textContent='⛔ القنينة '+num+' غير موجودة'; shSummary(); return; }
  const ready=rows.filter(x=>x.status==='in_stock' && (!x.expiry_date || x.expiry_date>=today));
  if(!ready.length){
    const expired=rows.some(x=>x.status==='in_stock');
    const st=expired ? 'منتهية الصلاحية' : [...new Set(rows.map(x=>AUDIT_STATUS_LABELS[x.status]||x.status))].join('، ');
    msg.style.color='#B91C1C'; msg.textContent='⛔ القنينة '+num+' غير جاهزة للتجهيز — حالتها: '+st; shSummary(); return;
  }
  ready.sort((a,b)=>(SH_ORDER.indexOf(a.component_type||'دم كامل')-SH_ORDER.indexOf(b.component_type||'دم كامل'))||String(a.unit_suffix||'').localeCompare(String(b.unit_suffix||'')));
  if(r.want && String(num)!==String(r.wantNum)) r.want='';   // غُيّر الرقم يدوياً: لا علاقة له بالقنينة المحددة سابقاً
  const wOpt = r.want ? ready.find(x=>x.id===r.want) : null;
  if(r.want && !wOpt){ msg.style.color='#B91C1C'; msg.textContent='⛔ المكوّن المحدد للقنينة '+num+' لم يعد جاهزاً للتجهيز (تغيّرت حالته) — أعد التحديد'; shSummary(); return; }
  r.opts=ready;
  shInfoSet(id,shInfoTxt(r,wOpt),wOpt||(ready.length===1?ready[0]:null));
  sel.innerHTML='<option value="">— اختر —</option>'+ready.map(x=>`<option value="${x.id}">${shEsc(SH_LABEL[x.component_type||'دم كامل']||x.component_type)}${x.unit_suffix?' — '+shEsc(String(x.bottle_number)+'-'+x.unit_suffix):''}${shPoolNums(x).length?' — Bolling':''}</option>`).join('');
  sel.disabled=false;
  shRefreshOptions();
  if(wOpt){ sel.value=wOpt.id; shPick(id); }   // المكوّن/الوحدة التي حدّدها المستخدم بالتجهيز تُختار تلقائياً
  else { const vis=[...sel.options].filter(o=>o.value && !o.disabled && !o.hidden); if(vis.length===1){ sel.value=vis[0].value; shPick(id); } }   // نوع واحد متاح → يُختار تلقائياً (مع حرفه)
  if(enter){ if(!sel.value) sel.focus(); else shAddRowIfLast(id); }
  shSummary();
}
function shAddRowIfLast(id){ if(_shRows[_shRows.length-1].id===id){ shAddRow(); } else { const i=_shRows.findIndex(x=>x.id===id); G('shn-'+_shRows[i+1].id)?.focus(); } }

// a component picked in one row is unavailable in the others (same bottle can't be dispatched twice)
function shRefreshOptions(){
  const taken=new Set(_shRows.map(r=>r.pick).filter(Boolean));
  _shRows.forEach(r=>{ const sel=G('shs-'+r.id); if(!sel) return;
    const shownComp=new Set();   // وحدات المكوّن الواحد (A/B/C): تظهر أول وحدة متاحة فقط، والحرف يُضاف تلقائياً
    [...sel.options].forEach(o=>{ if(!o.value) return;
      const x=(r.opts||[]).find(y=>y.id===o.value), comp=x?(x.component_type||'دم كامل'):o.value;
      const free = !taken.has(o.value) || o.value===r.pick;
      const show = free && !shownComp.has(comp);
      if(show) shownComp.add(comp);
      o.disabled=!free; o.hidden=!show; });
  });
}
// الصفيحات / البلازما / Cryo: لا يُسأل عن نوع التعويض (يختفي الحقل بمجرد اختيار المكوّن)
const SH_NOCOMP=['صفائح دموية','بلازما','بروتين بارد'];
function shNoComp(r){ const o=(r.opts||[]).find(x=>x.id===r.pick); return !!(o && SH_NOCOMP.includes(o.component_type)); }
function shCompVis(id){
  const r=_shRows.find(x=>x.id===id); if(!r) return;
  const sel=G('shc-'+id); const grp=sel&&sel.closest('.fgrp'); if(!grp) return;
  const no=shNoComp(r); grp.style.display=no?'none':'';
  if(no){ sel.value=''; const o=G('shco-'+id); if(o){ o.value=''; o.style.display='none'; } }
}
function shPick(id){
  const r=_shRows.find(x=>x.id===id); r.pick=G('shs-'+id).value;
  shRefreshOptions(); shCompVis(id); shInfoRefresh(id); shSummary();
}

function shSummary(){
  const box=G('sh-sum'); if(!box) return;
  const picked=_shRows.map(r=>r.opts.find(o=>o.id===r.pick)).filter(Boolean);
  if(!picked.length){ box.style.display='none'; return; }
  const by={}; picked.forEach(o=>{ const c=o.component_type||'دم كامل'; (by[c]=by[c]||{}); const k=bbBt(o.blood_type,c)||'—'; by[c][k]=(by[c][k]||0)+1; });
  box.style.display='block';
  box.innerHTML='<b>الملخص ('+picked.length+' قنينة):</b><br>'+SH_ORDER.filter(c=>by[c]).map(c=>
    '• '+shEsc(SH_LABEL[c])+': '+Object.entries(by[c]).map(([bt,n])=>shEsc(bt)+' ← '+n).join('، ')).join('<br>');
}

async function shSubmit(){
  if(_shBusy) return;
  const pat=G('sh-pat').value.trim();
  let hosp=G('sh-hosp').value; if(hosp==='أخرى') hosp=G('sh-hosp-o').value.trim();
  if(!pat){ toast('اكتب اسم المريض','error'); G('sh-pat').focus(); return; }
  if(!hosp){ toast('اختر المستشفى','error'); return; }
  const rowType=r=>shNoComp(r)?'':(G('shc-'+r.id)?.value||'');
  const bookRows=_shRows.filter(r=>rowType(r)===SH_BOOK);
  const normRows=_shRows.filter(r=>rowType(r)!==SH_BOOK);
  const empty=normRows.find(r=>!r.pick && (r.num || (_shRows.length===1 && !bookRows.length)));
  if(empty){ toast('أكمل الصف: '+(empty.num?'اختر المكوّن للقنينة '+empty.num:'اكتب رقم القنينة'),'error'); return; }
  const _picked=normRows.filter(r=>r.pick);
  const ids=_picked.map(r=>r.pick);
  if(!ids.length && !bookRows.length){ toast('أضف قنينة واحدة على الأقل','error'); return; }
  // نوع التعويض لكل قنينة على حدة
  for(const r of _picked){
    const h=rowType(r), ho=(G('shco-'+r.id)?.value||'').trim();
    if(!h && !shNoComp(r)){ toast('اختر نوع التعويض للقنينة '+(r.num||''),'error'); G('shc-'+r.id)?.focus(); return; }
    if(h==='أخرى' && !ho){ toast('اكتب نوع التعويض للقنينة '+(r.num||''),'error'); G('shco-'+r.id)?.focus(); return; }
  }
  const _groups={}; _picked.forEach(r=>{ const h=rowType(r), ho=(G('shco-'+r.id)?.value||'').trim(); const k=h==='أخرى'?('أخرى|'+ho):h; (_groups[k]=_groups[k]||{comp:h,note:h==='أخرى'?ho:'',ids:[]}).ids.push(r.pick); });
  const msg=(ids.length?('تجهيز '+ids.length+' قنينة (ستُسحب من الرصيد)'):'')+(ids.length&&bookRows.length?' + ':'')+(bookRows.length?(bookRows.length+' «تجهيز بكتاب» (قيد فقط)'):'');
  if(!(await bbConfirm('تأكيد '+msg+' للمريض «'+pat+'» — '+hosp+'؟'))) return;
  _shBusy=true; load(true);
  const _q0=bbqEnter();
  try{
    let _queued=false, _done=0;
    // قيود «تجهيز بكتاب» أولاً (لا تمس الرصيد): فشلها لا يترك سحباً ناقصاً
    for(let i=0;i<bookRows.length;i++){
      const today=new Date().toLocaleDateString('en-CA');
      const{data,error}=await db.from('dispatch_book_records').insert({record_date:today,patient:pat,hospital:hosp,comp:SH_BOOK}).select().single();
      if(error) throw new Error(error.message+(/dispatch_book_records|relation|does not exist/i.test(error.message||'')?' — شغّل SQL جدول «التجهيز بكتاب» في Supabase':''));
      try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'dispatch_book_records',record_id:data?.id||null,new_values:{patient:pat,hospital:hosp,type:SH_BOOK}}); }catch(e){}
    }
    for(const g of Object.values(_groups)){
      let rr;
      try{ rr=await db.rpc('dispatch_bottles',{p_ids:g.ids,p_patient:pat,p_hospital:hosp,p_comp:g.comp,p_note:g.note}); }
      catch(e){ throw new Error((_done?('جُهّزت '+_done+' قنينة قبل الخطأ. '):'')+(e.message||e)); }
      if(rr.error) throw new Error((_done?('جُهّزت '+_done+' قنينة قبل الخطأ (راجع المخزن قبل إعادة المحاولة). '):'')+rr.error.message);
      if(rr._queued) _queued=true;
      _done+=g.ids.length;
      try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:g.ids[0],new_values:{status:'dispatched',dispatch_count:g.ids.length,patient:pat,hospital:hosp,compensation:g.comp+(g.note?': '+g.note:'')}}); }catch(e){}
    }
    if(!_queued) toast('✅ تم '+msg.replace('ستُسحب من الرصيد','وسُحبت من الرصيد'),'success',5000);
    G('supplyHandModal').classList.remove('on');
    if(typeof _supplyRefreshCurrentLevel==='function') await _supplyRefreshCurrentLevel();
  }catch(e){ toast('⛔ '+(e.message||e),'error',8000); }
  finally{ _shBusy=false; load(false); await bbqLeave(_q0); }
}
