// ================================================================
// تجهيز مستشفيات — نافذة: (المستشفى + عدد القناني + رقم الكتاب + تاريخ الكتاب + نوع المكوّن مرة واحدة) ثم تتولّد أسطر بعدد القناني.
// نوع المكوّن يُختار مرة واحدة بالأعلى ويسري على كل الأسطر (دم / بلازما / Cryo / صفيحات)؛ كل سطر: رقم القنينة فقط ← تُملأ الفصيلة ونوع القنينة تلقائياً،
// و«دم» يشمل الكامل والمضغوط والمفلتر (يُحدَّد من رقم القنينة). قنينة ليس لها المكوّن المختار جاهزاً تُرفض برسالة واضحة.
// الحفظ بعملية واحدة (RPC dispatch_hospital): إما تُجهَّز كل القناني أو لا شيء.
// ================================================================
const SHP_COMPS = [ ['__blood','دم'], ['بلازما','بلازما'], ['بروتين بارد','Cryo'], ['صفائح دموية','صفيحات دموية'] ];
const SHP_SANE = 3000;   // لا حد عملي للعدد؛ هذا فقط حارس ضد خطأ كتابة (مثل 100000) يجمّد الصفحة
let _shpRows = [], _shpSeq = 0, _shpBusy = false;
const shpEsc = s => (typeof esc==='function' ? esc(s) : String(s==null?'':s));
const SHP_BLOOD = ['دم كامل','دم مضغوط','دم مفلتر'];   // «دم» = أي واحد منها؛ نوع كل قنينة يُحدَّد تلقائياً من رقمها
const shpIsBlood = t => SHP_BLOOD.includes(t||'دم كامل');
// قنينة الدمج (Bolling): صف واحد يحمل أرقام كل الأعضاء بـ pool_numbers — تُكتب كلها مرتبة تحت الاسم
function shpPoolNums(x){
  if(!x || typeof bbIsPool!=='function' || !bbIsPool(x)) return [];
  const v=x.pool_numbers, a=Array.isArray(v)?v:String(v).split(/[^0-9]+/);
  return [...new Set(a.filter(Boolean).map(Number))].sort((p,q)=>p-q);
}
const shpLbl = k => (SHP_COMPS.find(c=>c[0]===k)||[k,k])[1];

function shpEnsureModal(){
  if(G('supplyHospModal')) return;
  const hosp = [...(G('rc-hosp')?.options||[])].filter(o=>o.value && o.value!=='أخرى').map(o=>o.value);
  const m = document.createElement('div');
  m.className='overlay'; m.id='supplyHospModal';
  m.innerHTML = `<style>
    #supplyHospModal .modal{overflow-x:hidden}
    #supplyHospModal input,#supplyHospModal select{font-size:22px;min-height:56px;padding:10px 14px;box-sizing:border-box}
    #supplyHospModal .shp-info{font-size:22px}
    #supplyHospModal .shp-row{grid-template-columns:44px 230px minmax(0,1fr) 44px}
    #supplyHospModal .modal-body{overflow-x:hidden;min-width:0}
    #supplyHospModal .shp-head{display:grid;grid-template-columns:minmax(0,2fr) minmax(0,.8fr) minmax(0,1fr) minmax(0,1.1fr) minmax(0,1fr);gap:10px;align-items:start;direction:rtl}
    #supplyHospModal .shp-head>*{min-width:0}
    #supplyHospModal .shp-head input,#supplyHospModal .shp-head select{width:100%;box-sizing:border-box;min-width:0}
    #supplyHospModal .shp-row{display:grid;grid-template-columns:34px 130px minmax(0,1fr) 34px;gap:10px;align-items:center;padding:7px 10px;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:7px;background:#fff;direction:rtl;box-sizing:border-box;width:100%}
    #supplyHospModal .shp-row>*{min-width:0}
    #supplyHospModal .shp-row input{width:100%;box-sizing:border-box}
    #supplyHospModal .shp-row.ok{border-color:#86EFAC;background:#F0FDF4}
    #supplyHospModal .shp-row.bad{border-color:#FECACA;background:#FEF2F2}
    #supplyHospModal .shp-n{font-weight:800;color:#9CA3AF;text-align:center}
    #supplyHospModal .shp-info{font-weight:700;color:#374151;min-height:22px;overflow-wrap:anywhere}
    #supplyHospModal .shp-msg{grid-column:2 / -1;font-size:13.5px;font-weight:600;margin-top:-2px}
    #supplyHospModal .shp-hint{border:1.5px dashed #D1D5DB;border-radius:12px;padding:26px 12px;text-align:center;color:#6B7280;font-size:15px}
    @media(max-width:760px){ #supplyHospModal .shp-head{grid-template-columns:1fr 1fr} #supplyHospModal .shp-row{grid-template-columns:28px 100px minmax(0,1fr) 30px;} }
  </style>
  <div class="modal" style="width:min(1400px,98vw);max-height:94vh">
    <div class="modal-title"><i class="ti ti-building-hospital"></i> تجهيز مستشفيات</div>
    <div class="modal-body">
      <div class="shp-head">
        <div class="fgrp"><label>اسم المستشفى *</label>
          <select id="shp-hosp" onchange="G('shp-hosp-o').style.display=this.value==='أخرى'?'block':'none';shpBuild()"><option value="">— اختر —</option>${hosp.map(h=>`<option value="${shpEsc(h)}">${shpEsc(h)}</option>`).join('')}<option value="أخرى">أخرى</option></select>
          <input type="text" id="shp-hosp-o" placeholder="اكتب اسم المستشفى" oninput="shpBuild()" style="display:none;margin-top:5px"></div>
        <div class="fgrp"><label>عدد القناني *</label>
          <input type="text" inputmode="numeric" id="shp-cnt" placeholder="مثال: 10" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');shpBuild()"></div>
        <div class="fgrp"><label>رقم الكتاب *</label>
          <input type="text" id="shp-book" placeholder="رقم الكتاب" oninput="shpBuild()"></div>
        <div class="fgrp"><label>تاريخ الكتاب *</label>
          <input type="date" id="shp-bdate" onchange="shpBuild()"></div>
        <div class="fgrp"><label>نوع المكوّن * <small style="color:#6B7280;font-weight:600">(لكل القناني)</small></label>
          <select id="shp-comp" onchange="shpBuild();shpApplyAll()">${SHP_COMPS.map(c=>`<option value="${c[0]}">${c[1]}</option>`).join('')}</select></div>
      </div>
      <div id="shp-prog" style="margin:12px 0 8px;font-size:14.5px;font-weight:700;color:#374151"></div>
      <div id="shp-rows"></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="G('supplyHospModal').classList.remove('on')"><i class="ti ti-x"></i> إلغاء</button>
      <button class="btn btn-p" id="shp-go" onclick="shpSubmit()" disabled><i class="ti ti-check"></i> تجهيز</button>
    </div></div>`;
  document.body.appendChild(m);
}

function shpOpen(nums,pre){   // nums: أرقام قديماً، أو أزواج {id,num} (القناني المحددة بمعرّفها الدقيق)
  shpEnsureModal();
  ['shp-hosp-o','shp-cnt','shp-book','shp-bdate'].forEach(i=>G(i).value='');
  G('shp-hosp').value=''; G('shp-hosp-o').style.display='none';
  { const sc=(typeof _supplySelectedComponent!=='undefined'&&_supplySelectedComponent)||''; G('shp-comp').value=(nums&&nums.length&&SHP_COMPS.some(c=>c[0]===sc&&c[0]!=='__blood'))?sc:'__blood'; }   // من قائمة قناني بلازما/Cryo/صفيحات يُختار مكوّنها، وإلا «دم»
  _shpRows=[]; G('shp-rows').innerHTML='';
  shpBuild();
  G('supplyHospModal').classList.add('on');
  // pre = {hosp,book,bdate}: إضافة قناني لكتاب موجود (تُجهَّز بنفس المستشفى ورقم/تاريخ الكتاب فتنضم إليه بالأرشيف)
  if(pre && pre.hosp){
    const sel=G('shp-hosp'); const has=[...sel.options].some(o=>o.value===pre.hosp);
    if(has){ sel.value=pre.hosp; } else { sel.value='أخرى'; G('shp-hosp-o').style.display='block'; G('shp-hosp-o').value=pre.hosp; }
    G('shp-book').value=pre.book||''; G('shp-bdate').value=pre.bdate||'';
    shpBuild();
  }
  setTimeout(()=>G(pre&&pre.hosp?'shp-cnt':'shp-hosp').focus(),50);
  if(nums && nums.length){
    G('shp-cnt').value=String(nums.length);
    G('shp-rows').innerHTML='';
    nums.forEach(p=>{ const o=(p&&typeof p==='object')?p:{id:'',num:p}; shpAddRow(); const r=_shpRows[_shpRows.length-1]; G('shpn-'+r.id).value=o.num; r.want=o.id||''; r.wantNum=String(o.num); });
    shpRenumber(); shpProgress();
    _shpRows.slice().forEach(r=>shpLookup(r.id));
  }
}

function shpHeader(){
  let hosp=G('shp-hosp').value; if(hosp==='أخرى') hosp=G('shp-hosp-o').value.trim();
  const cnt=parseInt(G('shp-cnt').value)||0, book=G('shp-book').value.trim(), bdate=G('shp-bdate').value;
  const comp=G('shp-comp')?.value||'';
  return { hosp, cnt, book, bdate, comp, ok: !!(hosp && cnt>0 && cnt<=SHP_SANE && book && bdate && comp) };
}

// (re)generate the rows to match the count — rows already filled are never thrown away by accident
function shpBuild(){
  const h=shpHeader(), box=G('shp-rows');
  if(!h.ok){
    const why = h.cnt>SHP_SANE ? 'العدد '+h.cnt+' كبير جداً — تأكد من الرقم' : 'أكمل الحقول (المستشفى، العدد، رقم الكتاب، تاريخه، نوع المكوّن) لتظهر أسطر القناني';
    if(!_shpRows.length) box.innerHTML='<div class="shp-hint"><i class="ti ti-list-numbers" style="font-size:26px;display:block;margin-bottom:6px"></i>'+why+'</div>';
    else { const hint=G('shp-hint2'); if(!hint){ const d=document.createElement('div'); d.id='shp-hint2'; d.style.cssText='color:#B45309;font-size:13.5px;font-weight:700;margin-bottom:6px'; box.prepend(d); } G('shp-hint2').textContent='⚠️ '+why; }
    shpProgress(); return;
  }
  G('shp-hint2')?.remove();
  if(!_shpRows.length) box.innerHTML='';
  while(_shpRows.length<h.cnt) shpAddRow();
  // تقليل العدد: الأسطر الفارغة بالنهاية تُحذف تلقائياً؛ أي سطر فيه قنينة لا يُحذف إلا بزر الحذف (حتى لا يضيع إدخال بالخطأ)
  while(_shpRows.length>h.cnt){
    const last=_shpRows[_shpRows.length-1];
    if(last.num) break;
    G('shpr-'+last.id)?.remove(); _shpRows.pop();
  }
  shpRenumber(); shpProgress();
}
function shpRenumber(){ _shpRows.forEach((r,i)=>{ const n=G('shpN-'+r.id); if(n) n.textContent=i+1; }); }

function shpAddRow(){
  const id=++_shpSeq; _shpRows.push({id, num:'', opts:[], pick:'', looked:0, state:''});
  const d=document.createElement('div'); d.className='shp-row'; d.id='shpr-'+id;
  d.innerHTML=`<div class="shp-n" id="shpN-${id}"></div>
    <input type="text" inputmode="numeric" id="shpn-${id}" placeholder="رقم القنينة" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')" onchange="shpLookup(${id})" onkeydown="if(event.key==='Enter'){event.preventDefault();shpLookup(${id},true)}">
    <div class="shp-info" id="shpi-${id}">—</div>
    <button class="btn" title="حذف هذا السطر" onclick="shpDelRow(${id})" style="padding:3px 6px;color:#B91C1C"><i class="ti ti-trash"></i></button>
    <div class="shp-msg" id="shpm-${id}"></div>`;
  G('shp-rows').appendChild(d);
}

// حذف سطر. إذا عدد الأسطر أكبر من العدد المطلوب نكتفي بحذفه (تقترب من العدد)؛ وإلا ينقص العدد المكتوب معه ليبقيا متطابقين.
function shpDelRow(id){
  const r=_shpRows.find(x=>x.id===id); if(!r) return;
  if(_shpRows.length<=1){ G('shpn-'+id).value=''; shpLookup(id); return; }
  const h=shpHeader(), wasOver=_shpRows.length>h.cnt;
  _shpRows=_shpRows.filter(x=>x.id!==id); G('shpr-'+id)?.remove();
  if(!wasOver) G('shp-cnt').value=String(_shpRows.length);
  shpRenumber(); shpApplyAll(); shpProgress();
}

// القنينة المدخلة (r.opts = مكوّناتها الجاهزة): إن كان لها مكوّن واحد جاهز يُعتمد تلقائياً، وإن كان أكثر يُختار من قائمة بالسطر
function shpSel(id,v){ const r=_shpRows.find(x=>x.id===id); if(r){ r.sel=v; shpApplyAll(); } }
function shpApply(r){
  const row=G('shpr-'+r.id), msg=G('shpm-'+r.id), info=G('shpi-'+r.id); if(!row) return;
  r.pick=''; r.state=''; r.real='';
  if(!r.num){ row.className='shp-row'; msg.textContent=''; return; }
  if(!r.opts.length) return;                                    // الخطأ (غير موجودة / غير جاهزة) يبقى كما كتبه البحث
  msg.style.color=''; msg.textContent=''; row.className='shp-row';
  // القنينة قد يكون لها أكثر من وحدة من نفس المكوّن (التريما: A/B/C) — يُختار النوع فقط ويُضاف الحرف تلقائياً (أول وحدة غير مستعملة بسطر آخر)
  const g=G('shp-comp')?.value||'__blood', inG=c=> g==='__blood' ? shpIsBlood(c) : c===g;
  const optsG=r.opts.filter(x=>inG(x.component_type||'دم كامل'));     // فقط المكوّن المختار بالأعلى
  if(!optsG.length){
    const have=[...new Set(r.opts.map(x=>shpIsBlood(x.component_type||'دم كامل')?'دم':shpLbl(x.component_type)))].join('، ');
    r.state='bad'; row.className='shp-row bad'; msg.style.color='#B91C1C'; msg.textContent='⛔ القنينة '+r.num+' ليس لها «'+shpLbl(g)+'» جاهز — المتوفر منها: '+have; if(info) info.textContent=r.infoTxt||'—'; return;
  }
  const comps=[...new Set(optsG.map(x=>x.component_type||'دم كامل'))];
  const comp = comps.length===1 ? comps[0] : r.sel;
  const takenIds=new Set(_shpRows.filter(x=>x.id!==r.id && x.pick).map(x=>x.pick));
  const cands=comp ? optsG.filter(x=>(x.component_type||'دم كامل')===comp).sort((a,b)=>String(a.unit_suffix||'').localeCompare(String(b.unit_suffix||''))) : [];
  const wantHit = r.want ? cands.find(x=>x.id===r.want && !takenIds.has(x.id)) : null;   // الوحدة المحددة بالضبط (مثلاً A/B/C) إن وُجدت
  const hit = wantHit || cands.find(x=>!takenIds.has(x.id)) || (cands.length?null:undefined);
  if(info){
    let h=shpEsc(r.infoTxt||'—');
    { const pn=shpPoolNums(hit||(comps.length===1?optsG[0]:null));
      if(pn.length) h='<span style="color:#B45309">Bolling</span> — '+h+'<div style="font-size:13.5px;font-weight:600;color:#64748B;line-height:1.7;margin-top:2px">أرقام الدمج ('+pn.length+'): '+pn.join('، ')+'</div>'; }
    if(comps.length>1) h+=' <select onchange="shpSel('+r.id+',this.value)" style="font-size:16px;min-height:40px;padding:4px 8px"><option value="">— اختر المكوّن —</option>'+comps.map(c=>'<option value="'+shpEsc(c)+'"'+(r.sel===c?' selected':'')+'>'+shpEsc(shpLbl(c))+'</option>').join('')+'</select>';
    info.innerHTML=h;
  }
  if(hit===null){ r.state='bad'; row.className='shp-row bad'; msg.style.color='#B91C1C'; msg.textContent='⛔ كل وحدات «'+shpLbl(comp)+'» للقنينة '+r.num+' مُستعملة بالأسطر'; return; }
  if(!hit){ row.className='shp-row'; msg.style.color='#B45309'; msg.textContent='اختر المكوّن المراد تجهيزه للقنينة '+r.num; return; }
  r.pick=hit.id; r.state='ok'; row.className='shp-row ok'; r.real=hit.component_type||'دم كامل';
  if(hit.unit_suffix){ msg.style.color='#0F766E'; msg.textContent='✓ '+r.num+'-'+hit.unit_suffix; }
}
function shpApplyAll(){ _shpRows.forEach(r=>{ r.pick=''; }); _shpRows.forEach(shpApply); shpProgress(); }

async function shpLookup(id,enter){
  const r=_shpRows.find(x=>x.id===id); if(!r) return;
  const num=parseInt(G('shpn-'+id).value)||0;
  if(num && num===r.looked){ if(enter) shpNext(id); return; }
  r.looked=num; r.num=num||''; r.opts=[]; r.pick=''; r.state='';
  const info=G('shpi-'+id), msg=G('shpm-'+id), row=G('shpr-'+id);
  info.textContent='—'; msg.textContent=''; msg.style.color=''; row.className='shp-row';
  if(!num){ shpApplyAll(); return; }
  const bad=(t)=>{ r.state='bad'; row.className='shp-row bad'; msg.style.color='#B91C1C'; msg.textContent=t; shpProgress(); };
  try{
    let{data,error}=await db.from('blood_donations')
      .select('id,bottle_number,bottle_type,blood_type,component_type,status,expiry_date,unit_suffix,pool_numbers')
      .eq('bottle_number',num).eq('is_deleted',false);
    if(error && /unit_suffix|pool_numbers/.test(error.message||'')) ({data,error}=await db.from('blood_donations').select('id,bottle_number,bottle_type,blood_type,component_type,status,expiry_date').eq('bottle_number',num).eq('is_deleted',false));
    if(error) return bad('تعذر البحث: '+error.message);
    if(r.looked!==num) return;                                   // the user already typed another number
    const today=bbToday(), rows=(data||[]).slice();
    { const pooled=await bbPooledPlatelets(num); pooled.forEach(p=>{ if(!rows.some(x=>x.id===p.id)) rows.push(p); }); }
    if(!rows.length) return bad('⛔ القنينة '+num+' غير موجودة');
    const ready=rows.filter(x=>x.status==='in_stock' && (!x.expiry_date || x.expiry_date>=today));
    if(!ready.length){
      const expired=rows.some(x=>x.status==='in_stock');
      const st=expired ? 'منتهية الصلاحية' : [...new Set(rows.map(x=>(typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[x.status])||x.status))].join('، ');
      return bad('⛔ القنينة '+num+' غير جاهزة للتجهيز — حالتها: '+st);
    }
    if(r.want && String(num)!==String(r.wantNum)) r.want='';   // غُيّر الرقم يدوياً: لا علاقة له بالقنينة المحددة سابقاً
    const w = r.want ? ready.find(x=>x.id===r.want) : null;
    if(r.want && !w) return bad('⛔ المكوّن المحدد للقنينة '+num+' لم يعد جاهزاً للتجهيز (تغيّرت حالته) — أعد التحديد');
    r.opts=ready;
    { const g0=G('shp-comp')?.value||'__blood', gr=ready.filter(x=> g0==='__blood' ? shpIsBlood(x.component_type||'دم كامل') : (x.component_type||'دم كامل')===g0), f=w||gr[0]||ready[0], c0=f.component_type||'دم كامل'; r.sel=w?c0:''; r.infoTxt=(bbBt(f.blood_type,shpIsBlood(c0)?'دم':c0)||'—')+'  /  '+(f.bottle_type||'—'); }   // الفصيلة + نوع القنينة تلقائياً
    shpApplyAll();
    if(enter && r.pick) shpNext(id);
  }catch(e){ bad('تعذر البحث: '+(e.message||e)); }
}
function shpNext(id){ const i=_shpRows.findIndex(x=>x.id===id); const nx=_shpRows[i+1]; if(nx) G('shpn-'+nx.id)?.focus(); }

function shpProgress(){
  const p=G('shp-prog'), go=G('shp-go'); if(!p) return;
  const h=shpHeader(), done=_shpRows.filter(r=>r.pick).length, total=_shpRows.length;
  const over = h.ok ? total-h.cnt : 0;
  p.innerHTML = total ? `مكتمل <span style="color:#166534">${done}</span> من ${total}`
    + (over>0 ? ` <span style="color:#B45309">— العدد المطلوب ${h.cnt}: احذف ${over} سطراً بزر 🗑️ ثم احفظ</span>` : '')
    + (_shpRows.some(r=>r.state==='bad')?' <span style="color:#B91C1C">— فيه أسطر فيها خطأ</span>':'') : '';
  if(go) go.disabled = !(h.ok && total && total===h.cnt && done===total && !_shpRows.some(r=>r.state==='bad')) || _shpBusy;
}

async function shpSubmit(){
  if(_shpBusy) return;
  const h=shpHeader(); if(!h.ok){ toast('أكمل بيانات الكتاب والمستشفى','error'); return; }
  const ids=_shpRows.map(r=>r.pick).filter(Boolean);
  if(!ids.length || ids.length!==_shpRows.length || ids.length!==h.cnt){ toast('أكمل كل الأسطر ليتطابق العدد','error'); return; }
  if(new Set(ids).size!==ids.length){ toast('قنينة مكررة بأكثر من سطر','error'); return; }
  if(!(await bbConfirm('تأكيد تجهيز '+ids.length+' قنينة ('+shpLbl(h.comp)+') إلى «'+h.hosp+'»\nكتاب رقم '+h.book+' بتاريخ '+bbDmy(h.bdate)+'؟ ستُسحب من الرصيد.'))) return;
  _shpBusy=true; shpProgress(); load(true);
  const _q0=bbqEnter();
  try{
    const{error,_queued}=await db.rpc('dispatch_hospital',{p_ids:ids,p_hospital:h.hosp,p_book:h.book,p_bdate:h.bdate});
    if(error) throw error;
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:ids[0],new_values:{status:'dispatched',dispatch_count:ids.length,hospital:h.hosp,book_no:h.book,book_date:h.bdate,component:[...new Set(_shpRows.map(r=>r.real).filter(Boolean))].join('، ')}}); }catch(e){}
    if(!_queued) toast('✅ تم تجهيز '+ids.length+' قنينة لـ '+h.hosp+' وسُحبت من الرصيد','success',5000);
    G('supplyHospModal').classList.remove('on');
    if(typeof _supplyRefreshCurrentLevel==='function') await _supplyRefreshCurrentLevel();
    try{ if(G('supplyArchModal')?.classList.contains('on') && typeof saLoad==='function') await saLoad(); }catch(e){}   // الأرشيف المفتوح يتحدّث بالقناني المضافة
  }catch(e){ toast('⛔ '+(e.message||e),'error',8000); }
  finally{ _shpBusy=false; load(false); shpProgress(); await bbqLeave(_q0); }
}


// ================================================================
// إتلاف من التجهيز — نافذة: (عدد القناني + نوع المكوّن + السبب) ثم تتولّد أسطر بعدد القناني.
// كل سطر: رقم القنينة فقط ← تُملأ الفصيلة ونوع القنينة تلقائياً. عند التأكيد تُسحب القناني من الرصيد (تتحول إلى «تالفة»)
// وتظهر في مخزن القناني التالفة تحت مجلد واحد «المُتلَفة من التجهيز» (يُعرَف بأن سببها يبدأ بـ SHD_PREFIX).
// ================================================================
const SHD_PREFIX = 'إتلاف من التجهيز';          // نفسها DST_SUP_PREFIX في damaged-store.js
const SHD_REASONS = ['انتهاء الصلاحية','تلف','تسرّب','أخرى'];
let _shdRows = [], _shdSeq = 0, _shdBusy = false;

function shdEnsureModal(){
  if(G('supplyDestroyModal')) return;
  const m = document.createElement('div');
  m.className='overlay'; m.id='supplyDestroyModal';
  m.innerHTML = `<style>
    #supplyDestroyModal .modal{overflow-x:hidden;padding:0;border-radius:20px;display:flex;flex-direction:column;background:#F8FAFC}
    #supplyDestroyModal .modal-title{margin:0;padding:16px 20px;background:linear-gradient(135deg,#9F1239,#E11D48);color:#fff;font-size:19px;gap:10px}
    #supplyDestroyModal .modal-title .shd-ic{width:38px;height:38px;border-radius:12px;background:rgba(255,255,255,.2);display:flex;align-items:center;justify-content:center;font-size:21px;flex:none}
    #supplyDestroyModal .modal-title .bb-back-btn{background:rgba(255,255,255,.18);color:#fff;border-color:rgba(255,255,255,.35)}
    #supplyDestroyModal .modal-body{overflow-x:hidden;overflow-y:auto;min-width:0;padding:16px 18px;flex:1}
    #supplyDestroyModal .modal-foot{background:#fff;padding:12px 18px 16px}
    #supplyDestroyModal input,#supplyDestroyModal select{font-size:20px;min-height:54px;padding:8px 14px;box-sizing:border-box;border-radius:12px;border:1.5px solid #D1D5DB;background:#fff;width:100%;min-width:0}
    #supplyDestroyModal input:focus,#supplyDestroyModal select:focus{outline:none;border-color:#E11D48;box-shadow:0 0 0 3px rgba(225,29,72,.15)}
    #supplyDestroyModal .shd-note{display:flex;gap:8px;align-items:flex-start;background:#FFF1F2;border:1px solid #FECDD3;color:#9F1239;border-radius:12px;padding:10px 12px;font-size:14px;font-weight:600;line-height:1.7;margin-bottom:12px}
    #supplyDestroyModal .shd-card{background:#fff;border:1px solid #E5E7EB;border-radius:16px;padding:14px;box-shadow:0 1px 3px rgba(0,0,0,.05)}
    #supplyDestroyModal .shd-head{display:grid;grid-template-columns:minmax(0,.7fr) minmax(0,1fr) minmax(0,1.3fr);gap:12px;align-items:start;direction:rtl}
    #supplyDestroyModal .shd-head label{display:block;font-size:14px;font-weight:700;color:#475569;margin-bottom:6px}
    #supplyDestroyModal .shd-head small{color:#94A3B8;font-weight:600}
    #supplyDestroyModal .shd-pw{position:sticky;top:-16px;z-index:3;background:#F8FAFC;padding:12px 0 8px;margin-top:6px}
    #supplyDestroyModal .shd-bar{position:relative;height:8px;border-radius:99px;background:#E2E8F0;overflow:hidden}
    #supplyDestroyModal .shd-bar div{position:static;display:block;height:100%;width:0;background:linear-gradient(90deg,#22C55E,#16A34A);border-radius:99px;transition:width .25s}
    #supplyDestroyModal #shd-prog{margin-top:7px;font-size:14.5px;font-weight:700;color:#334155}
    #supplyDestroyModal .shd-row{display:grid;grid-template-columns:38px 200px minmax(0,1fr) 46px;gap:10px;align-items:center;padding:10px 12px;border:1.5px solid #E5E7EB;border-radius:14px;margin-bottom:9px;background:#fff;direction:rtl;box-sizing:border-box;width:100%;transition:border-color .15s,background .15s}
    #supplyDestroyModal .shd-row>*{min-width:0}
    #supplyDestroyModal .shd-row.ok{border-color:#86EFAC;background:#F0FDF4}
    #supplyDestroyModal .shd-row.bad{border-color:#FCA5A5;background:#FEF2F2}
    #supplyDestroyModal .shd-n{width:34px;height:34px;border-radius:50%;background:#F1F5F9;color:#64748B;font-weight:800;display:flex;align-items:center;justify-content:center;font-size:15px}
    #supplyDestroyModal .shd-row.ok .shd-n{background:#22C55E;color:#fff}
    #supplyDestroyModal .shd-row.bad .shd-n{background:#EF4444;color:#fff}
    #supplyDestroyModal .shd-info{display:flex;flex-wrap:wrap;gap:6px;align-items:center;min-height:30px}
    #supplyDestroyModal .shd-info:empty::before{content:'الفصيلة ونوع القنينة تظهر هنا تلقائياً';color:#9CA3AF;font-size:14px;font-weight:600}
    #supplyDestroyModal .shd-chip{display:inline-flex;align-items:center;padding:4px 12px;border-radius:99px;background:#F1F5F9;color:#334155;font-weight:800;font-size:16px;border:1px solid #E2E8F0}
    #supplyDestroyModal .shd-chip.bt{background:#FFE4E6;color:#BE123C;border-color:#FDA4AF;font-size:20px;padding:3px 14px}
    #supplyDestroyModal .shd-chip.cp{background:#E0F2FE;color:#075985;border-color:#BAE6FD}
    #supplyDestroyModal .shd-chip.pl{background:#FEF3C7;color:#92400E;border-color:#FCD34D}
    #supplyDestroyModal .shd-pn{flex-basis:100%;font-size:14px;font-weight:600;color:#64748B;line-height:1.7}
    #supplyDestroyModal .shd-info select{font-size:15px;min-height:40px;padding:4px 8px;width:auto}
    #supplyDestroyModal .shd-del{width:46px;height:46px;min-width:46px;padding:0;display:flex;align-items:center;justify-content:center;color:#B91C1C;border-radius:12px;font-size:18px}
    #supplyDestroyModal .shd-msg{grid-column:2 / -1;font-size:14px;font-weight:700;margin-top:-2px}
    #supplyDestroyModal .shd-msg:empty{display:none}
    #supplyDestroyModal .shd-hint{border:2px dashed #CBD5E1;border-radius:16px;padding:30px 12px;text-align:center;color:#64748B;font-size:15px;background:#fff}
    #supplyDestroyModal #shd-go{background:#BE123C;border-color:#BE123C;color:#fff;font-weight:800;font-size:17px;padding:12px 22px;border-radius:12px}
    #supplyDestroyModal #shd-go:disabled{background:#E5E7EB;border-color:#E5E7EB;color:#9CA3AF}
    @media(max-width:640px){
      #supplyDestroyModal .shd-head{grid-template-columns:minmax(0,.8fr) minmax(0,1.2fr)}
      #supplyDestroyModal .shd-head .shd-rs{grid-column:1 / -1}
      #supplyDestroyModal .shd-row{grid-template-columns:36px minmax(0,1fr) 46px;row-gap:8px}
      #supplyDestroyModal .shd-row .shd-del{grid-column:3;grid-row:1}
      #supplyDestroyModal .shd-row .shd-info{grid-column:1 / -1;grid-row:2}
      #supplyDestroyModal .shd-row .shd-msg{grid-column:1 / -1;grid-row:3}
      #supplyDestroyModal .modal-title{font-size:17px;padding:14px 14px}
    }
  </style>
  <div class="modal" style="width:min(980px,98vw);max-height:94vh">
    <div class="modal-title"><span class="shd-ic"><i class="ti ti-trash"></i></span> إتلاف — من رصيد التجهيز</div>
    <div class="modal-body">
      <div class="shd-note"><i class="ti ti-info-circle" style="font-size:19px;flex:none"></i><span>القناني المُتلَفة تُسحب من الرصيد وتنتقل إلى «مخزن القناني التالفة» تحت مجلد «المُتلَفة من التجهيز».</span></div>
      <div class="shd-card"><div class="shd-head">
        <div><label>عدد القناني *</label>
          <input type="text" inputmode="numeric" id="shd-cnt" placeholder="مثال: 5" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');shdBuild()"></div>
        <div><label>نوع المكوّن * <small>(لكل القناني)</small></label>
          <select id="shd-comp" onchange="shdBuild();shdApplyAll()">${SHP_COMPS.map(c=>`<option value="${c[0]}">${c[1]}</option>`).join('')}</select></div>
        <div class="shd-rs"><label>السبب *</label>
          <select id="shd-reason" onchange="G('shd-reason-o').style.display=this.value==='أخرى'?'block':'none';shdBuild();shdFocusFirst()"><option value="">— اختر —</option>${SHD_REASONS.map(x=>`<option value="${x}">${x}</option>`).join('')}</select>
          <input type="text" id="shd-reason-o" placeholder="اكتب السبب" oninput="shdBuild()" style="display:none;margin-top:8px"></div>
      </div></div>
      <div class="shd-pw"><div class="shd-bar"><div id="shd-fill"></div></div><div id="shd-prog"></div></div>
      <div id="shd-rows"></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="G('supplyDestroyModal').classList.remove('on')"><i class="ti ti-x"></i> إلغاء</button>
      <button class="btn" id="shd-go" onclick="shdSubmit()" disabled><i class="ti ti-trash"></i> إتلاف</button>
    </div></div>`;
  document.body.appendChild(m);
}
// بعد اكتمال الحقول العلوية يذهب المؤشر لأول سطر فارغ
function shdFocusFirst(){ const h=shdHeader(); if(!h.ok) return; const r=_shdRows.find(x=>!x.num); if(r) G('shdn-'+r.id)?.focus(); }

function shdOpen(){
  shdEnsureModal();
  G('shd-cnt').value=''; G('shd-comp').value='__blood'; G('shd-reason').value=''; G('shd-reason-o').value=''; G('shd-reason-o').style.display='none';
  _shdRows=[]; G('shd-rows').innerHTML='';
  shdBuild();
  G('supplyDestroyModal').classList.add('on');
  setTimeout(()=>G('shd-cnt').focus(),50);
}

function shdHeader(){
  const cnt=parseInt(G('shd-cnt').value)||0, comp=G('shd-comp')?.value||'';
  let reason=G('shd-reason').value; if(reason==='أخرى') reason=G('shd-reason-o').value.trim();
  return { cnt, comp, reason, ok: !!(cnt>0 && cnt<=SHP_SANE && comp && reason) };
}

function shdBuild(){
  const h=shdHeader(), box=G('shd-rows');
  if(!h.ok){
    const why = h.cnt>SHP_SANE ? 'العدد '+h.cnt+' كبير جداً — تأكد من الرقم' : 'أكمل الحقول (العدد، نوع المكوّن، السبب) لتظهر أسطر القناني';
    if(!_shdRows.length) box.innerHTML='<div class="shd-hint"><i class="ti ti-list-numbers" style="font-size:26px;display:block;margin-bottom:6px"></i>'+why+'</div>';
    else { if(!G('shd-hint2')){ const d=document.createElement('div'); d.id='shd-hint2'; d.style.cssText='color:#B45309;font-size:13.5px;font-weight:700;margin-bottom:6px'; box.prepend(d); } G('shd-hint2').textContent='⚠️ '+why; }
    shdProgress(); return;
  }
  G('shd-hint2')?.remove();
  if(!_shdRows.length) box.innerHTML='';
  while(_shdRows.length<h.cnt) shdAddRow();
  // تقليل العدد: الأسطر الفارغة بالنهاية تُحذف تلقائياً؛ السطر الذي فيه قنينة لا يُحذف إلا بزر الحذف
  while(_shdRows.length>h.cnt){ const last=_shdRows[_shdRows.length-1]; if(last.num) break; G('shdr-'+last.id)?.remove(); _shdRows.pop(); }
  shdRenumber(); shdProgress();
}
function shdRenumber(){ _shdRows.forEach((r,i)=>{ const n=G('shdN-'+r.id); if(n) n.textContent=i+1; }); }

function shdAddRow(){
  const id=++_shdSeq; _shdRows.push({id, num:'', opts:[], pick:'', hit:null, looked:0, state:'', sel:''});
  const d=document.createElement('div'); d.className='shd-row'; d.id='shdr-'+id;
  d.innerHTML=`<div class="shd-n" id="shdN-${id}"></div>
    <input type="text" inputmode="numeric" id="shdn-${id}" placeholder="رقم القنينة" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')" onchange="shdLookup(${id})" onkeydown="if(event.key==='Enter'){event.preventDefault();shdLookup(${id},true)}">
    <div class="shd-info" id="shdi-${id}"></div>
    <button class="btn shd-del" title="حذف هذا السطر" onclick="shdDelRow(${id})"><i class="ti ti-trash"></i></button>
    <div class="shd-msg" id="shdm-${id}"></div>`;
  G('shd-rows').appendChild(d);
}
function shdDelRow(id){
  if(!_shdRows.find(x=>x.id===id)) return;
  if(_shdRows.length<=1){ G('shdn-'+id).value=''; shdLookup(id); return; }
  const h=shdHeader(), wasOver=_shdRows.length>h.cnt;
  _shdRows=_shdRows.filter(x=>x.id!==id); G('shdr-'+id)?.remove();
  if(!wasOver) G('shd-cnt').value=String(_shdRows.length);
  shdRenumber(); shdApplyAll();
}
function shdSel(id,v){ const r=_shdRows.find(x=>x.id===id); if(r){ r.sel=v; shdApplyAll(); } }

// المرشَّح للإتلاف: القنينة الجاهزة بالرصيد (in_stock) من المكوّن المختار بالأعلى. «دم» = كامل/مضغوط/مفلتر.
function shdApply(r){
  const row=G('shdr-'+r.id), msg=G('shdm-'+r.id), info=G('shdi-'+r.id); if(!row) return;
  r.pick=''; r.hit=null; r.state='';
  if(!r.num){ row.className='shd-row'; msg.textContent=''; info.textContent=''; return; }
  if(!r.opts.length) return;                                    // الخطأ (غير موجودة / ليست بالرصيد) يبقى كما كتبه البحث
  msg.style.color=''; msg.textContent=''; row.className='shd-row';
  const g=G('shd-comp')?.value||'__blood', inG=c=> g==='__blood' ? shpIsBlood(c) : c===g;
  const optsG=r.opts.filter(x=>inG(x.component_type||'دم كامل'));
  if(!optsG.length){
    const have=[...new Set(r.opts.map(x=>shpIsBlood(x.component_type||'دم كامل')?'دم':shpLbl(x.component_type)))].join('، ');
    r.state='bad'; row.className='shd-row bad'; msg.style.color='#B91C1C'; msg.textContent='⛔ القنينة '+r.num+' ليس لها «'+shpLbl(g)+'» بالرصيد — المتوفر منها: '+have; info.textContent=''; return;
  }
  const comps=[...new Set(optsG.map(x=>x.component_type||'دم كامل'))];
  const comp = comps.length===1 ? comps[0] : r.sel;
  const takenIds=new Set(_shdRows.filter(x=>x.id!==r.id && x.pick).map(x=>x.pick));
  const cands=comp ? optsG.filter(x=>(x.component_type||'دم كامل')===comp).sort((a,b)=>String(a.unit_suffix||'').localeCompare(String(b.unit_suffix||''))) : [];
  const hit = cands.find(x=>!takenIds.has(x.id)) || (cands.length?null:undefined);
  const f = hit || optsG[0], fc=f.component_type||'دم كامل';
  let h='<span class="shd-chip bt">'+shpEsc(bbBt(f.blood_type,shpIsBlood(fc)?'دم':fc)||'—')+'</span><span class="shd-chip">'+shpEsc(f.bottle_type||'—')+'</span><span class="shd-chip cp">'+shpEsc(shpIsBlood(fc)?fc:shpLbl(fc))+'</span>';
  { const pn=shpPoolNums(hit||(comps.length===1?optsG[0]:null));
    if(pn.length) h='<span class="shd-chip pl">Bolling</span>'+h+'<div class="shd-pn">أرقام الدمج ('+pn.length+'): '+pn.join('، ')+'</div>'; }
  if(comps.length>1) h+=' <select onchange="shdSel('+r.id+',this.value)"><option value="">— اختر المكوّن —</option>'+comps.map(c=>'<option value="'+shpEsc(c)+'"'+(r.sel===c?' selected':'')+'>'+shpEsc(shpIsBlood(c)?c:shpLbl(c))+'</option>').join('')+'</select>';
  info.innerHTML=h;
  if(hit===null){ r.state='bad'; row.className='shd-row bad'; msg.style.color='#B91C1C'; msg.textContent='⛔ كل وحدات «'+shpLbl(g)+'» للقنينة '+r.num+' مُستعملة بالأسطر'; return; }
  if(!hit){ msg.style.color='#B45309'; msg.textContent='اختر المكوّن المراد إتلافه للقنينة '+r.num; return; }
  r.pick=hit.id; r.hit=hit; r.state='ok'; row.className='shd-row ok';
  if(shpPoolNums(hit).length){ msg.style.color='#B45309'; msg.textContent='⚠️ يُتلَف الدمج كله (كل الأرقام أعلاه)'; }
  else if(hit.unit_suffix){ msg.style.color='#0F766E'; msg.textContent='✓ '+r.num+'-'+hit.unit_suffix; }
}
function shdApplyAll(){ _shdRows.forEach(r=>{ r.pick=''; }); _shdRows.forEach(shdApply); shdProgress(); }

async function shdLookup(id,enter){
  const r=_shdRows.find(x=>x.id===id); if(!r) return;
  const num=parseInt(G('shdn-'+id).value)||0;
  if(num && num===r.looked){ if(enter) shdNext(id); return; }
  r.looked=num; r.num=num||''; r.opts=[]; r.pick=''; r.hit=null; r.state=''; r.sel='';
  const info=G('shdi-'+id), msg=G('shdm-'+id), row=G('shdr-'+id);
  info.textContent=''; msg.textContent=''; msg.style.color=''; row.className='shd-row';
  if(!num){ shdApplyAll(); return; }
  const bad=(t)=>{ r.state='bad'; row.className='shd-row bad'; msg.style.color='#B91C1C'; msg.textContent=t; shdProgress(); };
  try{
    let{data,error}=await db.from('blood_donations')
      .select('id,bottle_number,bottle_type,blood_type,component_type,status,expiry_date,unit_suffix,pool_numbers')
      .eq('bottle_number',num).eq('is_deleted',false);
    if(error && /unit_suffix|pool_numbers/.test(error.message||'')) ({data,error}=await db.from('blood_donations').select('id,bottle_number,bottle_type,blood_type,component_type,status,expiry_date').eq('bottle_number',num).eq('is_deleted',false));
    if(error) return bad('تعذر البحث: '+error.message);
    if(r.looked!==num) return;                                   // المستخدم كتب رقماً آخر أثناء البحث
    const rows=(data||[]).slice();
    { const pooled=await bbPooledPlatelets(num); pooled.forEach(p=>{ if(!rows.some(x=>x.id===p.id)) rows.push(p); }); }
    if(r.looked!==num) return;
    if(!rows.length) return bad('⛔ القنينة '+num+' غير موجودة');
    const ready=rows.filter(x=>x.status==='in_stock');
    if(!ready.length){
      const st=[...new Set(rows.map(x=>(typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[x.status])||x.status))].join('، ');
      return bad('⛔ القنينة '+num+' ليست بالرصيد — حالتها: '+st);
    }
    r.opts=ready;
    shdApplyAll();
    if(enter && r.pick) shdNext(id);
  }catch(e){ bad('تعذر البحث: '+(e.message||e)); }
}
function shdNext(id){ const i=_shdRows.findIndex(x=>x.id===id); const nx=_shdRows[i+1]; if(nx) G('shdn-'+nx.id)?.focus(); }

function shdProgress(){
  const p=G('shd-prog'), go=G('shd-go'); if(!p) return;
  const h=shdHeader(), done=_shdRows.filter(r=>r.pick).length, total=_shdRows.length;
  const over = h.ok ? total-h.cnt : 0;
  p.innerHTML = total ? `جاهزة للإتلاف: <span style="color:#166534">${done}</span> من ${total}`
    + (over>0 ? ` <span style="color:#B45309">— العدد المطلوب ${h.cnt}: احذف ${over} سطراً بزر 🗑️ ثم احفظ</span>` : '')
    + (_shdRows.some(r=>r.state==='bad')?' <span style="color:#B91C1C">— فيه أسطر فيها خطأ</span>':'') : '';
  { const fl=G('shd-fill'); if(fl) fl.style.width=(total?Math.round(done/total*100):0)+'%'; }
  if(go) go.disabled = !(h.ok && total && total===h.cnt && done===total && !_shdRows.some(r=>r.state==='bad')) || _shdBusy;
}

async function shdSubmit(){
  if(_shdBusy) return;
  const h=shdHeader(); if(!h.ok){ toast('أكمل العدد والمكوّن والسبب','error'); return; }
  const picked=_shdRows.filter(r=>r.pick && r.hit);
  const ids=picked.map(r=>r.pick);
  if(!ids.length || ids.length!==_shdRows.length || ids.length!==h.cnt){ toast('أكمل كل الأسطر ليتطابق العدد','error'); return; }
  if(new Set(ids).size!==ids.length){ toast('قنينة مكررة بأكثر من سطر','error'); return; }
  const label=r=>String(r.num)+(r.hit.unit_suffix?'-'+r.hit.unit_suffix:'');
  const nums=picked.map(label).sort((a,b)=>parseInt(a)-parseInt(b)||a.localeCompare(b));
  const reasonFull=SHD_PREFIX+' — '+h.reason;
  if(!(await bbConfirm('تأكيد إتلاف '+ids.length+' قنينة ('+shpLbl(h.comp)+') — السبب: '+h.reason+'\nالقناني: '+nums.join('، ')+'\nستُسحب من الرصيد وتنتقل لمخزن القناني التالفة.'))) return;
  _shdBusy=true; shdProgress(); load(true);
  const _q0=bbqEnter();
  try{
    const upd={status:'damaged', damage_reason:reasonFull, damaged_date:bbToday()};
    const done=new Set(); let queued=false;
    for(let i=0;i<ids.length;i+=100){
      const chunk=ids.slice(i,i+100);
      // الشرط status=in_stock: قنينة تغيّرت حالتها (جُهّزت من جهاز آخر مثلاً) لا تُمسّ ولا تُحسب
      const res=await db.from('blood_donations').update(upd).in('id',chunk).eq('status','in_stock').select('id');
      if(res.error) throw new Error((done.size?('أُتلفت '+done.size+' قنينة قبل الخطأ (راجع مخزن التالفة قبل إعادة المحاولة). '):'')+res.error.message);
      if(res._queued) queued=true; else (res.data||[]).forEach(x=>done.add(x.id));
    }
    const failed = queued ? [] : picked.filter(r=>!done.has(r.pick));
    const okRows = queued ? picked : picked.filter(r=>done.has(r.pick));
    if(okRows.length){
      try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:okRows[0].pick,new_values:{status:'damaged',source:'إتلاف من التجهيز',reason:h.reason,count:okRows.length,component:shpLbl(h.comp),bottles:okRows.map(label).join('، ')}}); }catch(e){}
    }
    if(failed.length) toast('⚠️ أُتلفت '+okRows.length+' قنينة، ولم تُتلَف: '+failed.map(label).join('، ')+' (تغيّرت حالتها — راجعها)','warning',9000);
    else if(!queued) toast('✅ أُتلفت '+okRows.length+' قنينة وانتقلت لمخزن القناني التالفة','success',5000);
    G('supplyDestroyModal').classList.remove('on');
    if(typeof _supplyRefreshCurrentLevel==='function') await _supplyRefreshCurrentLevel();
  }catch(e){ toast('⛔ '+(e.message||e),'error',8000); }
  finally{ _shdBusy=false; load(false); shdProgress(); await bbqLeave(_q0); }
}
