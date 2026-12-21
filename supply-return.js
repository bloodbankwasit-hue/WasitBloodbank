// ================================================================
// الاسترجاع (التجهيز) — قنينة رجعت من المريض الذي سُحبت له أو من المستشفى فتُضاف للرصيد الخارجي (دم كامل).
// نافذة: المستشفى (قائمة) + عدد القناني (أي أرقام عربية/إنكليزية تُحوَّل إنكليزية) + ملاحظات، ثم تتولّد أسطر بعدد القناني.
// كل سطر: رقم القنينة (يدوي) ← إن كانت مجهَّزة سابقاً تُملأ بياناتها تلقائياً (وتُقفل حتى لا تُغيَّر فصيلة قنينة معروفة)،
//   وإن لم تكن مسجّلة أصلاً تُدخل بياناتها يدوياً (الفصيلة، نوع القنينة، المكوّن، تاريخ السحب، تاريخ النفاد) وتُضاف كقنينة جديدة.
// الحفظ: الاسترجاع للدم الكامل فقط، وتُضاف القناني دائماً إلى «الرصيد الخارجي» (أعداد فقط) بدالة opening_stock_return (الكل أو لا شيء).
//   سجل القنينة المجهَّزة سابقاً يبقى «مجهَّزة» بالنظام وأرشيف التجهيز مع ملاحظة «رجعت للرصيد الخارجي»، وتُوثَّق العملية بأرشيف الاسترجاع.
// مطابقة القناني تحتاج اتصالاً (تُقرأ من الخادم)؛ لا يُحفظ شيء قبل أن يكتمل كل الأسطر.
// ================================================================
const SRV_COMPS = [ ['دم كامل','دم كامل'], ['دم مضغوط','دم مضغوط'], ['دم مفلتر','دم مفلتر'], ['بلازما','بلازما'], ['صفائح دموية','صفيحات دموية'], ['بروتين بارد','Cryo'] ];
const SRV_BTYPES = ['مفلتر','ريفيوس','رباعي','رباعي SAG','ثنائي','أحادي','تريما'];
const SRV_BT8 = ['A+','A-','B+','B-','O+','O-','AB+','AB-'], SRV_ABO = ['A','B','AB','O'];
const SRV_WB = ['دم كامل','دم مضغوط','دم مفلتر'], SRV_RET_MARK = 'رجعت للرصيد الخارجي';
const SRV_SANE = 500, SRV_PATIENT = '__patient__', SRV_PATIENT_LBL = 'المريض / المتبرع (استرجاع مباشر)';
const srvRid=()=>{ try{ return crypto.randomUUID(); }catch(e){ return 'r'+Date.now()+Math.random().toString(36).slice(2,8); } };
let _srvRows = [], _srvSeq = 0, _srvBusy = false;
const srvEsc = s => (typeof esc==='function' ? esc(s) : String(s==null?'':s));
const srvCompLbl = c => (SRV_COMPS.find(x=>x[0]===c)||[c,c])[1];
const srvOnline = () => !(navigator.onLine===false || (typeof IS_ONLINE!=='undefined' && IS_ONLINE===false));
const srvBtList = c => (typeof bbNoSign==='function' && bbNoSign(c)) ? SRV_ABO : SRV_BT8;
function srvStLbl(s){ return (typeof _BB_ST!=='undefined' && _BB_ST[s]) || (typeof AUDIT_STATUS_LABELS!=='undefined' && AUDIT_STATUS_LABELS[s]) || s; }

function srvEnsureModal(){
  let m = G('supplyReturnModal');
  if(!m){
    m = document.createElement('div'); m.className='overlay'; m.id='supplyReturnModal';
    m.innerHTML = `<style>
      #supplyReturnModal .modal{overflow-x:hidden;border-radius:20px;background:#F8FAFC}
      #supplyReturnModal .modal-body{padding-top:6px}
      #supplyReturnModal input,#supplyReturnModal select,#supplyReturnModal textarea{font-family:inherit;font-size:16px;font-weight:600;min-height:46px;padding:8px 12px;box-sizing:border-box;width:100%;min-width:0;background:#fff;border:1.5px solid #E2E8F0;border-radius:12px;color:#0F172A;transition:border-color .15s,box-shadow .15s}
      #supplyReturnModal input:focus,#supplyReturnModal select:focus,#supplyReturnModal textarea:focus{outline:none;border-color:#BE123C;box-shadow:0 0 0 3px rgba(190,18,60,.12)}
      #supplyReturnModal textarea{min-height:46px;resize:vertical;line-height:1.5}
      #supplyReturnModal select:disabled,#supplyReturnModal input:disabled{background:#F1F5F9;color:#0F172A;opacity:1;border-color:#E2E8F0}
      #supplyReturnModal .srv-lbl{display:block;font-size:12.5px;font-weight:800;color:#64748B;margin:0 2px 5px;letter-spacing:.2px}
      #supplyReturnModal .srv-lbl b{color:#BE123C}
      #supplyReturnModal .srv-card{background:#fff;border:1px solid #E8ECF2;border-radius:16px;padding:14px;box-shadow:0 1px 2px rgba(15,23,42,.04)}
      #supplyReturnModal .srv-head{display:grid;grid-template-columns:minmax(0,1.5fr) minmax(0,.7fr) minmax(0,2fr);gap:12px;align-items:start;direction:rtl}
      #supplyReturnModal .srv-head>*{min-width:0}
      #supplyReturnModal .srv-prog{display:flex;align-items:center;gap:12px;margin:14px 2px 10px;flex-wrap:wrap}
      #supplyReturnModal .srv-bar{flex:1;min-width:120px;height:8px;border-radius:8px;background:#E2E8F0;overflow:hidden}
      #supplyReturnModal .srv-bar>i{display:block;height:100%;width:0;background:linear-gradient(90deg,#16A34A,#22C55E);border-radius:8px;transition:width .25s}
      #supplyReturnModal .srv-pt{font-size:13.5px;font-weight:800;color:#334155}
      #supplyReturnModal .srv-row{background:#fff;border:1px solid #E8ECF2;border-right:4px solid #CBD5E1;border-radius:16px;margin-bottom:10px;padding:12px 14px;direction:rtl;box-shadow:0 1px 2px rgba(15,23,42,.04);transition:border-color .15s,background .15s}
      #supplyReturnModal .srv-row.ok{border-right-color:#22C55E}
      #supplyReturnModal .srv-row.bad{border-right-color:#EF4444;background:#FFFBFB}
      #supplyReturnModal .srv-row.done{border-right-color:#16A34A;background:#F0FDF4}
      #supplyReturnModal .srv-top{display:flex;align-items:center;gap:10px;margin-bottom:10px;min-height:30px}
      #supplyReturnModal .srv-n{width:30px;height:30px;border-radius:50%;background:#F1F5F9;color:#475569;font-weight:900;font-size:14px;display:flex;align-items:center;justify-content:center;flex:none}
      #supplyReturnModal .srv-row.ok .srv-n,#supplyReturnModal .srv-row.done .srv-n{background:#DCFCE7;color:#166534}
      #supplyReturnModal .srv-row.bad .srv-n{background:#FEE2E2;color:#B91C1C}
      #supplyReturnModal .srv-msg{flex:1;min-width:0;font-size:13.5px;font-weight:700;overflow-wrap:anywhere;line-height:1.5}
      #supplyReturnModal .srv-del{border:none;background:#F8FAFC;color:#94A3B8;width:34px;height:34px;border-radius:10px;cursor:pointer;font-size:17px;display:flex;align-items:center;justify-content:center;flex:none}
      #supplyReturnModal .srv-del:hover{background:#FEE2E2;color:#B91C1C}
      #supplyReturnModal .srv-grid{display:grid;grid-template-columns:minmax(0,1.25fr) repeat(2,minmax(0,1fr)) minmax(0,1.2fr) repeat(2,minmax(0,1.05fr));gap:10px;align-items:end}
      #supplyReturnModal .srv-grid>*{min-width:0}
      #supplyReturnModal .srv-grid .srv-num input{font-size:18px;font-weight:800;letter-spacing:.5px}
      #supplyReturnModal .srv-info{font-size:13.5px;font-weight:700;color:#334155;margin-top:10px;padding:8px 12px;background:#F1F5F9;border-radius:10px;overflow-wrap:anywhere;line-height:1.6}
      #supplyReturnModal .srv-info:empty{display:none}
      #supplyReturnModal .srv-info select{display:inline-block;width:auto;min-height:34px;font-size:14px;padding:2px 8px;border-radius:8px;margin-right:6px}
      #supplyReturnModal .srv-hint{border:2px dashed #CBD5E1;border-radius:16px;padding:34px 14px;text-align:center;color:#64748B;font-size:15px;background:#fff}
      #supplyReturnModal .srv-hint i{font-size:34px;display:block;margin-bottom:8px;color:#94A3B8}
      #supplyReturnModal .srv-hist{border:1.5px solid #E2E8F0;background:#fff;border-radius:10px;font-weight:800;font-size:13.5px;padding:6px 12px;cursor:pointer;color:#334155}
      #supplyReturnModal .srv-hist:hover{border-color:#BE123C;color:#BE123C}
      @media(max-width:1000px){ #supplyReturnModal .srv-grid{grid-template-columns:repeat(3,minmax(0,1fr))} #supplyReturnModal .srv-head{grid-template-columns:1fr 1fr} #supplyReturnModal .srv-head>:last-child{grid-column:1/-1} }
      @media(max-width:560px){ #supplyReturnModal .srv-grid{grid-template-columns:repeat(2,minmax(0,1fr))} #supplyReturnModal .srv-grid .srv-num{grid-column:1/-1} #supplyReturnModal .srv-head{grid-template-columns:1fr} }
    </style>
    <div class="modal" style="width:min(1240px,97vw);max-height:94vh">
      <div class="modal-title" style="display:flex;align-items:center;justify-content:space-between;gap:8px"><span><i class="ti ti-arrow-back-up"></i> الاسترجاع</span>
        <button class="srv-hist" onclick="srvHistory()"><i class="ti ti-archive"></i> أرشيف الاسترجاع</button></div>
      <div class="modal-body">
        <div class="srv-card"><div class="srv-head">
          <div><label class="srv-lbl">اسم المستشفى <b>*</b></label>
            <select id="srv-hosp" onchange="G('srv-hosp-o').style.display=this.value==='أخرى'?'block':'none';srvBuild()"></select>
            <input type="text" id="srv-hosp-o" placeholder="اكتب اسم المستشفى" oninput="srvBuild()" style="display:none;margin-top:6px"></div>
          <div><label class="srv-lbl">عدد القناني المسترجعة <b>*</b></label>
            <input type="text" inputmode="numeric" id="srv-cnt" placeholder="مثال: 4" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');srvBuild()"></div>
          <div><label class="srv-lbl">ملاحظات</label>
            <textarea id="srv-notes" rows="1" placeholder="سبب الاسترجاع أو أي ملاحظة (اختياري)"></textarea></div>
        </div></div>
        <div id="srv-prog" class="srv-prog"></div>
        <div id="srv-rows"></div>
      </div>
      <div class="modal-foot">
        <button class="btn" onclick="srvClose()"><i class="ti ti-x"></i> إلغاء</button>
        <button class="btn btn-p" id="srv-go" onclick="srvSubmit()" disabled><i class="ti ti-check"></i> إضافة للرصيد الخارجي</button>
      </div></div>`;
    document.body.appendChild(m);
  }
  // قائمة المستشفيات تُبنى بكل فتح (لتشمل أي إضافة/تعديل من الإعدادات)
  const act = (typeof hospActive==='function') ? hospActive() : [...(G('rc-hosp')?.options||[])].map(o=>o.value).filter(v=>v && v!=='أخرى');
  G('srv-hosp').innerHTML = '<option value="">— اختر —</option>' + act.map(h=>'<option value="'+srvEsc(h)+'">'+srvEsc(h)+'</option>').join('')
    + '<option value="أخرى">أخرى</option><option value="'+SRV_PATIENT+'">'+SRV_PATIENT_LBL+'</option>';
}

function srvClose(){ G('supplyReturnModal')?.classList.remove('on'); }

async function srvOpen(){
  if(typeof bbViewOnly==='function' && bbViewOnly()){ toast('👁️ حسابك للمعاينة فقط','warning',3500); return; }
  if(!(UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission('supply')))){ toast('⛔ ما عندك صلاحية التجهيز','error'); return; }
  if(!srvOnline()){ toast('الاسترجاع يحتاج اتصالاً بالإنترنت لمطابقة القناني مع الخادم','error',5000); return; }
  srvEnsureModal();
  ['srv-hosp-o','srv-cnt','srv-notes'].forEach(i=>G(i).value='');
  G('srv-hosp').value=''; G('srv-hosp-o').style.display='none';
  _srvRows=[]; G('srv-rows').innerHTML='';
  srvBuild();
  G('supplyReturnModal').classList.add('on');
  setTimeout(()=>G('srv-hosp').focus(),50);
}

function srvHeader(){
  const sel=G('srv-hosp').value; let hosp=sel, label=sel;
  if(sel==='أخرى'){ hosp=G('srv-hosp-o').value.trim(); label=hosp; }
  else if(sel===SRV_PATIENT){ hosp=SRV_PATIENT; label=SRV_PATIENT_LBL; }
  const cnt=parseInt(G('srv-cnt').value)||0;
  return { hosp, label, cnt, notes:(G('srv-notes').value||'').trim(), ok: !!(hosp && cnt>0 && cnt<=SRV_SANE) };
}

// يولّد/يُنقص الأسطر لتطابق العدد — سطر فيه قنينة لا يُحذف تلقائياً (فقط بزر الحذف) حتى لا يضيع إدخال بالخطأ
function srvBuild(){
  const h=srvHeader(), box=G('srv-rows');
  if(!h.ok){
    const why = h.cnt>SRV_SANE ? 'العدد '+h.cnt+' كبير جداً — تأكد من الرقم' : 'اختر المستشفى واكتب عدد القناني المسترجعة لتظهر أسطر القناني';
    if(!_srvRows.length) box.innerHTML='<div class="srv-hint"><i class="ti ti-list-numbers" style="font-size:26px;display:block;margin-bottom:6px"></i>'+why+'</div>';
    else { if(!G('srv-hint2')){ const d=document.createElement('div'); d.id='srv-hint2'; d.style.cssText='color:#B45309;font-size:13.5px;font-weight:700;margin-bottom:6px'; box.prepend(d); } G('srv-hint2').textContent='⚠️ '+why; }
    srvProgress(); return;
  }
  G('srv-hint2')?.remove();
  if(!_srvRows.length) box.innerHTML='';
  while(_srvRows.length<h.cnt) srvAddRow();
  while(_srvRows.length>h.cnt){
    const last=_srvRows[_srvRows.length-1];
    if(last.num || last.done) break;
    G('srvr-'+last.id)?.remove(); _srvRows.pop();
  }
  srvRenumber(); srvProgress();
}
function srvRenumber(){ _srvRows.forEach((r,i)=>{ const n=G('srvN-'+r.id); if(n) n.textContent=i+1; }); }

function srvAddRow(){
  const id=++_srvSeq;
  _srvRows.push({id, num:'', mode:'', cands:[], pick:null, comp:'', candId:'', looked:0, done:false, queued:false, err:''});
  const d=document.createElement('div'); d.className='srv-row'; d.id='srvr-'+id;
  d.innerHTML=`<div class="srv-top"><div class="srv-n" id="srvN-${id}"></div><div class="srv-msg" id="srvm-${id}"></div>
      <div id="srvx-${id}"><button class="srv-del" title="حذف هذا السطر" onclick="srvDelRow(${id})"><i class="ti ti-trash"></i></button></div></div>
    <div class="srv-grid">
      <div class="srv-num"><span class="srv-lbl">رقم القنينة</span><input type="text" inputmode="numeric" id="srvn-${id}" placeholder="اكتب الرقم" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')" onchange="srvLookup(${id})" onkeydown="if(event.key==='Enter'){event.preventDefault();srvLookup(${id},true)}"></div>
      <div><span class="srv-lbl">الفصيلة</span><select id="srvb-${id}" onchange="srvEdit(${id})"></select></div>
      <div id="srvw-t-${id}" style="display:none"><span class="srv-lbl">نوع القنينة</span><select id="srvt-${id}" onchange="srvEdit(${id})"></select></div>
      <div><span class="srv-lbl">نوع المكوّن</span><select id="srvc-${id}" onchange="srvCompChange(${id})"></select></div>
      <div id="srvw-d-${id}" style="display:none"><span class="srv-lbl">تاريخ السحب</span><input type="date" id="srvd-${id}" onchange="srvEdit(${id})"></div>
      <div id="srvw-e-${id}" style="display:none"><span class="srv-lbl">تاريخ النفاد</span><input type="date" id="srve-${id}" onchange="srvEdit(${id})"></div>
    </div>
    <div class="srv-info" id="srvi-${id}"></div>`;
  G('srv-rows').appendChild(d);
  srvFillSelects(id, {});
}

function srvDelRow(id){
  const r=_srvRows.find(x=>x.id===id); if(!r || r.done) return;
  if(_srvRows.length<=1){ G('srvn-'+id).value=''; srvLookup(id); return; }
  const h=srvHeader(), wasOver=_srvRows.length>h.cnt;
  _srvRows=_srvRows.filter(x=>x.id!==id); G('srvr-'+id)?.remove();
  if(!wasOver) G('srv-cnt').value=String(_srvRows.length);
  srvRenumber(); srvResolveAll(); srvProgress();
}

// تعبئة القوائم المنسدلة للسطر بالقيم (v = {bt, type, comp, draw, exp}) مع الحفاظ على المختار
function srvFillSelects(id, v){
  const comp = v.comp!==undefined ? v.comp : (G('srvc-'+id)?.value||'دم كامل');
  const opt=(val,txt,sel)=>'<option value="'+srvEsc(val)+'"'+(sel?' selected':'')+'>'+srvEsc(txt)+'</option>';
  const cEl=G('srvc-'+id), tEl=G('srvt-'+id), bEl=G('srvb-'+id);
  const cur={ c:comp, t:v.type!==undefined?v.type:tEl.value, b:v.bt!==undefined?v.bt:bEl.value };
  const cc0=cur.c||'دم كامل';   // الاسترجاع للدم الكامل فقط: القائمة مقفلة على «دم كامل» (وتُظهر مكوّن القنينة المجهَّزة فقط للاطلاع)
  cEl.innerHTML=SRV_COMPS.filter(c=>c[0]==='دم كامل'||c[0]===cc0).map(c=>opt(c[0],c[1],c[0]===cc0)).join('');
  tEl.innerHTML='<option value="">— اختر —</option>'+SRV_BTYPES.concat(typeof bbCbtNames==='function'?bbCbtNames():[]).map(t=>opt(t,t,t===cur.t)).join('');
  const list=srvBtList(cur.c); let bv=cur.b; if(bv && !list.includes(bv)){ const stripped=String(bv).replace(/[+\-−]/g,''); bv = list.includes(stripped)?stripped:''; }
  bEl.innerHTML='<option value="">— اختر —</option>'+list.map(b=>opt(b,b,b===bv)).join('');
  if(v.draw!==undefined) G('srvd-'+id).value=v.draw||'';
  if(v.exp!==undefined) G('srve-'+id).value=v.exp||'';
}
function srvLock(id,lock){ ['srvb-','srvt-','srvd-','srve-'].forEach(p=>{ const e=G(p+id); if(e) e.disabled=lock; }); }

// مطابقة رقم القنينة مع الخادم: القناني المجهَّزة (dispatched) بهذا الرقم، مع الصفيحات المدموجة التي يدخل الرقم ضمن pool_numbers
async function srvLookup(id,enter){
  const r=_srvRows.find(x=>x.id===id); if(!r || r.done) return;
  const num=parseInt(G('srvn-'+id).value)||0;
  if(num && num===r.looked){ if(enter) srvNext(id); return; }
  r.looked=num; r.num=num||''; r.mode=''; r.cands=[]; r.pick=null; r.err=''; r.comp=''; r.candId=''; r.fix=false; r.btFix=''; r.fixWhy='';
  srvFillSelects(id,{bt:'',type:'',comp:'',draw:'',exp:''}); srvLock(id,false);
  G('srvi-'+id).textContent=''; G('srvm-'+id).textContent='';
  if(!num){ srvResolveAll(); return; }
  const bad=t=>{ r.mode='bad'; r.err=t; srvPaint(r); srvProgress(); };
  if(!srvOnline()) return bad('⛔ لا يوجد اتصال — لا يمكن مطابقة القنينة مع الخادم');
  G('srvm-'+id).style.color='#6B7280'; G('srvm-'+id).textContent='جاري المطابقة…';
  try{
    const FULL='id,bottle_number,bottle_type,blood_type,component_type,status,draw_date,expiry_date,unit_suffix,pool_numbers,bottle_note,dispatch_hospital,dispatch_date,dispatch_book_no,dispatch_patient';
    let res=await db.from('blood_donations').select(FULL).eq('bottle_number',num).eq('is_deleted',false);
    if(res.error && /unit_suffix|dispatch_|pool_numbers|bottle_note/.test(res.error.message||'')) res=await db.from('blood_donations').select('id,bottle_number,bottle_type,blood_type,component_type,status,draw_date,expiry_date,bottle_note').eq('bottle_number',num).eq('is_deleted',false);
    if(res.error) return bad('تعذر البحث: '+res.error.message);
    if(res._cached) return bad('⛔ لا يوجد اتصال — النتيجة ليست من الخادم');
    if(r.looked!==num) return;
    const rows=(res.data||[]).slice();
    // صفيحات مدموجة (Bolling) رقم هذه القنينة أحد أعضائها
    try{
      const pp=await db.from('blood_donations').select(FULL).eq('component_type','صفائح دموية').eq('is_deleted',false).not('pool_numbers','is',null).ilike('pool_numbers','%'+num+'%');
      if(!pp.error) (pp.data||[]).filter(x=>String(x.pool_numbers).split(/[^0-9]+/).filter(Boolean).includes(String(num))).forEach(x=>{ if(!rows.some(y=>y.id===x.id)) rows.push(x); });
    }catch(e){}
    if(r.looked!==num) return;
    if(!rows.length){ r.mode='new'; srvPaint(r); srvProgress(); return; }     // غير مسجّلة أصلاً ← إدخال يدوي
    const disp=rows.filter(x=>x.status==='dispatched');
    if(!disp.length){
      const sts=[...new Set(rows.map(x=>srvStLbl(x.status)))].join('، ');
      return bad('⛔ القنينة '+num+' موجودة بحالة «'+sts+'» وليست مجهَّزة — لا تُسترجع (إن كانت قنينة مختلفة بنفس الرقم راجع المسؤول)');
    }
    const okC=disp.filter(x=>SRV_WB.includes(x.component_type||'دم كامل'));
    if(!okC.length) return bad('⛔ القنينة '+num+' مكوّنها «'+srvCompLbl(disp[0].component_type||'دم كامل')+'» — الاسترجاع للدم الكامل فقط ولا تُسترجع المكوّنات');
    r.mode='match'; r.cands=okC;
    srvResolveAll();
    if(enter && r.pick) srvNext(id);
  }catch(e){ bad('تعذر البحث: '+(e.message||e)); }
}
function srvNext(id){ const i=_srvRows.findIndex(x=>x.id===id); const nx=_srvRows[i+1]; if(nx) G('srvn-'+nx.id)?.focus(); }

// تحديد القنينة المطابقة لكل سطر (المكوّن، ثم الوحدة A/B بنفس المكوّن) بدون أن يأخذ سطران نفس القنينة
function srvResolveAll(){
  _srvRows.forEach(r=>{ if(r.mode==='match') r.pick=null; });
  _srvRows.forEach(r=>{
    if(r.mode!=='match' || r.done) return;
    const comps=[...new Set(r.cands.map(x=>x.component_type||'دم كامل'))];
    const comp = comps.length===1 ? comps[0] : r.comp;
    r.compOpts=comps;
    if(!comp){ srvPaint(r); return; }
    const taken=new Set(_srvRows.filter(x=>x.id!==r.id && x.pick).map(x=>x.pick.id));
    const cc=r.cands.filter(x=>(x.component_type||'دم كامل')===comp).sort((a,b)=>String(a.unit_suffix||'').localeCompare(String(b.unit_suffix||'')));
    r.sameComp=cc;
    const want = r.candId ? cc.find(x=>x.id===r.candId && !taken.has(x.id)) : null;
    const hit = want || cc.find(x=>!taken.has(x.id)) || null;
    r.pick=hit; r.comp=comp;
    if(!hit) r.err='⛔ كل وحدات «'+srvCompLbl(comp)+'» لهذا الرقم مأخوذة بأسطر أخرى';
    else r.err='';
  });
  _srvRows.forEach(srvPaint); srvProgress();
}
function srvCompChange(id){
  const r=_srvRows.find(x=>x.id===id); if(!r || r.done) return;
  if(r.mode==='match'){ r.comp=G('srvc-'+id).value; r.candId=''; srvResolveAll(); return; }
  srvFillSelects(id,{comp:G('srvc-'+id).value}); srvEdit(id);   // قائمة الفصيلة تتبدّل (ABO فقط للبلازما/الصفيحات/Cryo)
}
function srvPickCand(id,v){ const r=_srvRows.find(x=>x.id===id); if(r){ r.candId=v; srvResolveAll(); } }
function srvEdit(id){ const r=_srvRows.find(x=>x.id===id); if(r && !r.done){ if(r.mode==='match' && r.fix) r.btFix=G('srvb-'+id)?.value||''; srvPaint(r); srvProgress(); } }
// تصحيح فصيلة قنينة مسجَّلة خطأً: يؤثر فقط على فصيلة إضافتها للرصيد الخارجي (سجل القنينة نفسه لا يتغيّر)، مع سبب إلزامي يُوثَّق
function srvFixBt(id,on){
  const r=_srvRows.find(x=>x.id===id); if(!r || r.done || r.mode!=='match') return;
  r.fix=!!on; r.btFix=''; r.fixWhy=on?(r.fixWhy||''):'';
  srvPaint(r); srvProgress();
  if(on){ const b=G('srvb-'+id); if(b){ b.value=''; b.focus(); } }
}
function srvFixWhy(id,v){ const r=_srvRows.find(x=>x.id===id); if(!r || r.done) return; r.fixWhy=v; srvPaintState(r); srvProgress(); }

// حالة السطر: ok / bad / '' (ناقص) + رسالة
function srvRowState(r){
  if(r.done) return {st:'done', msg:r.queued?'✓ أُضيفت (بالطابور — تُنفَّذ عند عودة الاتصال)':'✓ أُضيفت للرصيد الخارجي'};
  if(!r.num) return {st:'', msg:''};
  if(r.mode==='bad') return {st:'bad', msg:r.err};
  if(!r.mode) return {st:'', msg:''};
  const today=bbToday();
  const dupNum=_srvRows.some(x=>x!==r && x.num && String(x.num)===String(r.num) && x.mode==='new' && r.mode==='new' && (x.id<r.id));
  if(r.mode==='match'){
    if(r.err) return {st:'bad', msg:r.err};
    if(!r.pick){ return {st:'', msg:'اختر المكوّن المسترجع للقنينة '+r.num}; }
    const p=r.pick, w=[];
    if(r.fix){
      const was=bbBt(p.blood_type,p.component_type||'دم كامل')||'';
      if(!r.btFix || r.btFix===was) return {st:'', msg:'اختر الفصيلة الصحيحة (تختلف عن المسجّلة «'+was+'») أو ألغِ التصحيح'};
      if(!String(r.fixWhy||'').trim()) return {st:'', msg:'اكتب سبب تصحيح الفصيلة'};
      w.push('⚠️ تُضاف للرصيد الخارجي بفصيلة «'+r.btFix+'» بدل «'+was+'»');
    }
    if(String(p.bottle_note||'').includes(SRV_RET_MARK)) w.push('⚠️ سبق استرجاعها للرصيد الخارجي — تأكد أنها جُهِّزت منه ثم رجعت');
    const h=srvHeader();
    if(h.ok && h.hosp!==SRV_PATIENT && p.dispatch_hospital && String(p.dispatch_hospital).trim()!==h.hosp) w.push('⚠️ كانت مجهَّزة إلى «'+p.dispatch_hospital+'» وليس «'+h.hosp+'»');
    return {st:'ok', msg:w.join(' — '), warn:w.length>0};
  }
  // new
  const v=srvVals(r.id);
  if(dupNum) return {st:'bad', msg:'⛔ نفس الرقم مكرر بسطر آخر'};
  if(!v.bt) return {st:'', msg:'قنينة غير مسجّلة سابقاً — اختر الفصيلة'};
  return {st:'ok', msg:'قنينة غير مسجّلة سابقاً — ستُضاف للرصيد الخارجي (دم كامل) فقط', warn:false};
}
function srvVals(id){ return { bt:G('srvb-'+id)?.value||'', type:G('srvt-'+id)?.value||'', comp:G('srvc-'+id)?.value||'', draw:G('srvd-'+id)?.value||'', exp:G('srve-'+id)?.value||'' }; }

function srvPaint(r){
  const row=G('srvr-'+r.id); if(!row) return;
  const info=G('srvi-'+r.id), msg=G('srvm-'+r.id);
  if(r.done){ srvLock(r.id,true); G('srvn-'+r.id).disabled=true; G('srvc-'+r.id).disabled=true; G('srvx-'+r.id).style.display='none'; }
  if(r.mode==='match' && !r.done){
    const p=r.pick;
    // قائمة المكوّن: فقط المكوّنات المجهَّزة لهذا الرقم
    const cEl=G('srvc-'+r.id), comps=r.compOpts||[...new Set(r.cands.map(x=>x.component_type||'دم كامل'))];
    cEl.innerHTML='<option value="">— اختر —</option>'+comps.map(c=>'<option value="'+srvEsc(c)+'"'+(c===(r.comp||'')?' selected':'')+'>'+srvEsc(srvCompLbl(c))+'</option>').join('');
    cEl.disabled = comps.length<=1; r.comp = r.comp || (comps.length===1?comps[0]:'');
    if(p){
      srvFillSelects(r.id,{bt:r.fix?(r.btFix||''):(bbBt?bbBt(p.blood_type,p.component_type||'دم كامل'):p.blood_type),type:p.bottle_type||'',comp:p.component_type||'دم كامل',draw:p.draw_date||'',exp:p.expiry_date||''});
      cEl.disabled = comps.length<=1; srvLock(r.id,true); if(r.fix && !r.done){ const be=G('srvb-'+r.id); if(be) be.disabled=false; }
      const where = p.dispatch_hospital ? 'إلى «'+p.dispatch_hospital+'»' : (p.dispatch_patient ? 'للمريض «'+p.dispatch_patient+'»' : '');
      let t='جُهِّزت '+where+(p.dispatch_date?' بتاريخ '+bbDmy(p.dispatch_date):'')+(p.dispatch_book_no?' — كتاب '+p.dispatch_book_no:'');
      let h=srvEsc(t);
      if(p.unit_suffix) h+=' — الوحدة '+srvEsc(p.unit_suffix);
      if((r.sameComp||[]).length>1) h+=' <select onchange="srvPickCand('+r.id+',this.value)" style="font-size:15px;min-height:38px;width:auto;padding:3px 8px">'+r.sameComp.map(x=>'<option value="'+x.id+'"'+(x.id===p.id?' selected':'')+'>'+srvEsc((x.unit_suffix||'—')+(x.dispatch_date?' · '+bbDmy(x.dispatch_date):'')+(x.dispatch_hospital?' · '+x.dispatch_hospital:''))+'</option>').join('')+'</select>';
      if(!r.done){
        h+='<div style="margin-top:6px">'+(r.fix
          ? '<input type="text" id="srvfw-'+r.id+'" placeholder="سبب تصحيح الفصيلة (إلزامي)" value="'+srvEsc(r.fixWhy||'')+'" oninput="srvFixWhy('+r.id+',this.value)" style="width:100%;min-height:38px;font-size:15px;margin-bottom:6px"> <button type="button" class="btn" style="min-height:36px;font-size:13.5px" onclick="srvFixBt('+r.id+',false)">إلغاء التصحيح</button>'
          : '<button type="button" class="btn" style="min-height:36px;font-size:13.5px" onclick="srvFixBt('+r.id+',true)">✏️ تصحيح الفصيلة</button>')+'</div>';
      }
      info.innerHTML=h;
    } else { srvLock(r.id,true); info.textContent=''; }
  } else if(r.mode==='new' && !r.done){ srvLock(r.id,false); G('srvc-'+r.id).disabled=true; info.textContent=''; }
  else if(!r.mode && !r.done){ srvLock(r.id,false); G('srvc-'+r.id).disabled=true; info.textContent=''; }
  { const sh=(r.mode==='match')?'':'none'; ['t','d','e'].forEach(k=>{ const w=G('srvw-'+k+'-'+r.id); if(w) w.style.display=sh; }); }
  srvPaintState(r);
}
function srvPaintState(r){
  const row=G('srvr-'+r.id), msg=G('srvm-'+r.id); if(!row||!msg) return;
  const s=srvRowState(r);
  row.className='srv-row'+(s.st==='ok'?' ok':s.st==='bad'?' bad':s.st==='done'?' done':'');
  msg.style.color = s.st==='bad' ? '#B91C1C' : (s.warn ? '#B45309' : (s.st==='ok'||s.st==='done' ? '#166534' : '#B45309'));
  msg.textContent = s.msg||'';
}

function srvProgress(){
  const p=G('srv-prog'), go=G('srv-go'); if(!p) return;
  const h=srvHeader(), total=_srvRows.length;
  const st=_srvRows.map(srvRowState);
  const okN=st.filter(s=>s.st==='ok'||s.st==='done').length;
  const over = h.ok ? total-h.cnt : 0;
  const pct = total ? Math.round(okN*100/total) : 0;
  p.innerHTML = total ? `<span class="srv-pt">مكتمل <span style="color:#166534">${okN}</span> من ${total}</span><div class="srv-bar"><i style="width:${pct}%"></i></div>`
    + (over>0 ? `<span class="srv-pt" style="color:#B45309">العدد المطلوب ${h.cnt}: احذف ${over} سطراً بزر الحذف</span>` : '')
    + (st.some(s=>s.st==='bad')?'<span class="srv-pt" style="color:#B91C1C">فيه أسطر فيها خطأ</span>':'') : '';
  const allOk = h.ok && total && total===h.cnt && okN===total && !st.some(s=>s.st==='bad');
  const pend = _srvRows.some(r=>!r.done);
  if(go) go.disabled = !(allOk && pend) || _srvBusy;
}

function srvDmy(d){ try{ return bbDmy(d); }catch(e){ return d; } }

async function srvSubmit(){
  if(_srvBusy) return;
  if(!srvOnline()){ toast('لا يوجد اتصال — لا يمكن الحفظ الآن','error',5000); return; }
  const h=srvHeader(); if(!h.ok){ toast('اختر المستشفى واكتب العدد','error'); return; }
  srvResolveAll();
  const todo=_srvRows.filter(r=>!r.done);
  const sts=_srvRows.map(srvRowState);
  if(!todo.length || _srvRows.length!==h.cnt || sts.some(s=>s.st!=='ok' && s.st!=='done')){ toast('أكمل كل الأسطر ليتطابق العدد','error'); return; }
  // لا تكرار (نفس القنينة بسطرين)
  const keys=todo.map(r=> r.mode==='match' ? 'm:'+r.pick.id : 'n:'+r.num);
  if(new Set(keys).size!==keys.length){ toast('قنينة مكررة بأكثر من سطر','error'); return; }
  const nNew=todo.filter(r=>r.mode==='new').length, nWarn=todo.filter(r=>srvRowState(r).warn).length;
  const nums=todo.map(r=>r.num).join('، ');
  const src = h.hosp===SRV_PATIENT ? 'المريض/المتبرع مباشرة' : 'مستشفى «'+h.label+'»';
  // الفصيلة لكل سطر (القنينة المسجّلة: من سجلها، غير المسجّلة: من اختيارك)
  const btWas=r=> r.mode==='match' ? (bbBt(r.pick.blood_type, r.pick.component_type||'دم كامل')||'') : '';
  const btOf=r=> r.mode==='match' ? ((r.fix&&r.btFix)?r.btFix:btWas(r)) : srvVals(r.id).bt;
  const fixTxt=r=> (r.mode==='match'&&r.fix&&r.btFix&&r.btFix!==btWas(r)) ? 'صُحِّحت الفصيلة عند الاسترجاع من «'+btWas(r)+'» إلى «'+r.btFix+'» — '+String(r.fixWhy||'').trim() : '';
  const byBt={}; todo.forEach(r=>{ const b=btOf(r); byBt[b]=(byBt[b]||0)+1; });
  if(Object.keys(byBt).some(b=>!SRV_BT8.includes(b))){ toast('فصيلة قنينة غير صالحة — راجع الأسطر','error'); return; }
  if(!(await bbConfirm('تأكيد استرجاع '+todo.length+' قنينة ('+nums+') من '+src+' وإضافتها إلى «الرصيد الخارجي» كدم كامل؟\n'+Object.entries(byBt).map(([b,n])=>b+': '+n).join(' — ')
      +'\nسجل القناني المجهَّزة سابقاً يبقى «مجهَّزة» بأرشيف التجهيز، وتُوثَّق هذه العملية بأرشيف الاسترجاع.'
      +(nNew?'\n• '+nNew+' منها غير مسجّلة سابقاً وتُضاف للرصيد الخارجي فقط.':'')
      +(nWarn?'\n• '+nWarn+' عليها تنبيه (راجع الأسطر).':'')
      +todo.filter(r=>fixTxt(r)).map(r=>'\n• القنينة '+r.num+': الفصيلة تُصحَّح من «'+btWas(r)+'» إلى «'+r.btFix+'» ('+String(r.fixWhy).trim()+') — سجل القنينة نفسه لا يتغيّر.').join('')))) return;
  _srvBusy=true; srvProgress(); load(true);
  const _q0=(typeof bbqEnter==='function')?bbqEnter():null;
  const today=bbToday();
  const noteTxt=(extra)=>SRV_RET_MARK+' — مسترجعة من '+src+' بتاريخ '+srvDmy(today)+(h.notes?': '+h.notes:'')+(extra?' — '+extra:'');
  try{
    // 1) الرصيد الخارجي بعملية واحدة (الكل أو لا شيء): إن فشلت لا يتغيّر شيء
    const rr=await db.rpc('opening_stock_return',{p_items:Object.entries(byBt).map(([b,n])=>({b,n}))});
    if(rr.error){
      const t=String(rr.error.message||rr.error);
      toast('⛔ لم تُضف القناني: '+(/opening_stock_return|could not find|PGRST202|42883/i.test(t)?'شغّل ملف SQL «opening-return.sql» في Supabase أولاً':t),'error',9000);
      return;
    }
    const queued=!!rr._queued, done=[];
    // 2) توثيق: ملاحظة على سجل القنينة المجهَّزة (يبقى مجهَّزة) + صف الأرشيف
    for(const r of todo){
      if(r.mode==='match'){
        const p=r.pick, bt=btOf(r);
        try{
          const cur=await db.from('blood_donations').select('bottle_note').eq('id',p.id).single();
          const nt=((cur.data&&cur.data.bottle_note)?cur.data.bottle_note+' | ':'')+noteTxt(fixTxt(r));
          const un=await db.from('blood_donations').update({bottle_note:nt}).eq('id',p.id);
          if(un.error) console.log('return note:',un.error.message);
        }catch(e){ console.log('return note:',e); }
        done.push({num:r.num,id:p.id,comp:'دم كامل',bt,kind:'returned',ext:true,from:p.dispatch_hospital||p.dispatch_patient||null,...(fixTxt(r)?{bt_was:btWas(r),bt_fix_reason:String(r.fixWhy).trim()}:{})});
      } else {
        done.push({num:r.num,comp:'دم كامل',bt:btOf(r),kind:'new',ext:true});
      }
      r.queued=queued; r.done=true; srvPaint(r);
    }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'supply_return',record_id:null,
      new_values:{rid:srvRid(),hospital:h.hosp===SRV_PATIENT?null:h.label,source:h.hosp===SRV_PATIENT?'patient':'hospital',notes:h.notes||null,count:done.length,target:'external',bottles:done}}); }catch(e){ console.log('return audit:',e); }
    toast('✅ أُضيفت '+done.length+' قنينة (دم كامل) إلى الرصيد الخارجي','success',6000);
    srvClose();
    try{ if(typeof osLoadRows==='function' && G('openingStockModal')?.classList.contains('on')){ await osLoadRows(); if(typeof osRender==='function') osRender(); } }catch(e){}
    try{ if(G('supplyArchModal')?.classList.contains('on') && typeof saLoad==='function') await saLoad(); }catch(e){}
  }catch(e){
    toast('⛔ تعذر الاسترجاع: '+(e.message||e)+' — لم يتغيّر شيء','error',9000);
  }finally{ _srvBusy=false; load(false); srvProgress(); if(_q0!==null && typeof bbqLeave==='function') await bbqLeave(_q0); }
}

// سجل الاسترجاع: يفتح تبويب «أرشيف الاسترجاع» (فيه التعديل)
function srvHistory(){ srvClose(); if(typeof openSupplyArch==='function') openSupplyArch('return'); }
