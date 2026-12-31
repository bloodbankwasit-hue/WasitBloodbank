// ================================================================
// أرشيف التجهيز + إحصائيات التجهيز (باي هاند / مستشفيات) — مع تصدير PDF و Excel.
// البيانات من RPC: dispatch_archive / dispatch_stats / dispatch_update / dispatch_remove_bottle / dispatch_cancel
// ================================================================
const SA_BT = ['A+','A-','B+','B-','O+','O-','AB+','AB-'];
const SA_CT = ['دم كامل','دم مضغوط','دم مفلتر','صفائح دموية','بلازما','بروتين بارد'];
const SA_CL = {'دم كامل':'دم','دم مضغوط':'دم مضغوط','دم مفلتر':'دم مفلتر','صفائح دموية':'صفيحات دموية','بلازما':'بلازما','بروتين بارد':'Cryo'};
const SA_KIND = {hand:'باي هاند', hospital:'مستشفيات'};
let _saRet=[], _saExt=[], _saBookRecs=[], _saTab='hospital', _saData=[], _saStats=null, _saBooksRaw=[], _saOpen=new Set(), _saBusy=false, _saHosp=null;
const saEsc = s => (typeof esc==='function' ? esc(s) : String(s==null?'':s));
const saD = v => v ? fd(v) : '—';
const saLbl = c => SA_CL[c]||c;
// فصائل الدم (O+ ، A-) تُعرض اتجاهاً يسارياً حتى لا ينقلب الرمز داخل الجداول العربية
const saX = v => /^(AB|A|B|O)[+-]$/.test(String(v)) ? '<bdi dir="ltr">'+saEsc(v)+'</bdi>' : saEsc(v);

function saEnsure(){
  if(G('supplyArchModal')) return;
  const hosp = [...(G('rc-hosp')?.options||[])].filter(o=>o.value && o.value!=='أخرى').map(o=>o.value);
  const m=document.createElement('div'); m.className='overlay'; m.id='supplyArchModal';
  m.innerHTML=`<style>
    #supplyArchModal .modal{overflow-x:hidden}
    #supplyArchModal .sa-tabs{display:flex;gap:6px;flex-wrap:wrap;margin-bottom:12px}
    #supplyArchModal .sa-tab{padding:9px 16px;border:1.5px solid #E5E7EB;border-radius:10px;background:#fff;font-weight:800;cursor:pointer;font-size:15px}
    #supplyArchModal .sa-tab.on{background:#BE123C;color:#fff;border-color:#BE123C}
    #supplyArchModal .sa-bar{display:flex;gap:8px;flex-wrap:wrap;align-items:flex-end;margin-bottom:12px}
    #supplyArchModal .sa-bar .fgrp{margin:0;min-width:130px}
    #supplyArchModal .sa-item{border:1px solid #E5E7EB;border-radius:12px;margin-bottom:8px;background:#fff;overflow:hidden}
    #supplyArchModal .sa-sum{display:flex;gap:10px;align-items:center;flex-wrap:wrap;padding:10px 12px;cursor:pointer}
    #supplyArchModal .sa-sum>b{font-size:15.5px}
    #supplyArchModal .sa-pill{background:#FCE7F3;color:#9D174D;border-radius:20px;padding:2px 10px;font-weight:800;font-size:13.5px}
    #supplyArchModal .sa-det{border-top:1px dashed #E5E7EB;padding:10px 12px;background:#FAFAFA}
    #supplyArchModal table.sa-t{width:100%;border-collapse:collapse;font-size:14px;background:#fff}
    #supplyArchModal table.sa-t th,#supplyArchModal table.sa-t td{unicode-bidi:plaintext;border:1px solid #E5E7EB;padding:6px 8px;text-align:center}
    #supplyArchModal table.sa-t th{background:#F3F4F6}
    #supplyArchModal .sa-cards{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:10px;margin-bottom:14px}
    #supplyArchModal .sa-card{border:1px solid #E5E7EB;border-radius:12px;padding:12px;text-align:center;background:#fff}
    #supplyArchModal .sa-card b{display:block;font-size:26px;color:#BE123C}
    #supplyArchModal h4{margin:16px 0 6px;color:#BE123C}
    #supplyArchModal .sa-sc{overflow-x:auto}
    #supplyArchModal .sa-tabs{background:#F3F4F6;padding:4px;border-radius:14px;gap:4px;display:inline-flex;max-width:100%;overflow-x:auto}
    #supplyArchModal .sa-tab{border:none;background:transparent;border-radius:10px;padding:9px 16px;color:#4B5563}
    #supplyArchModal .sa-tab.on{background:#fff;color:#BE123C;box-shadow:0 1px 4px rgba(0,0,0,.12)}
    #supplyArchModal .sa-bar{background:#F9FAFB;border:1px solid #E5E7EB;border-radius:14px;padding:10px 12px}
    #supplyArchModal .sa2-day{display:flex;align-items:center;gap:8px;margin:20px 0 10px;padding-bottom:6px;border-bottom:2px solid #1E1B4B}
    #supplyArchModal .sa2-day b{font-size:15.5px;color:#1E1B4B} #supplyArchModal .sa2-day span{font-size:12px;color:#6B7280;background:#F3F4F6;border-radius:10px;padding:1px 8px}
    #supplyArchModal .sa2-sec{margin:24px 0 4px;font-size:17px;font-weight:800;color:#1E1B4B;display:flex;align-items:center;gap:8px}
    #supplyArchModal .sa2-sec small{font-size:12.5px;font-weight:600;color:#6B7280}
    #supplyArchModal .sa2-card{border:1px solid #E5E7EB;border-radius:14px;background:#fff;margin-bottom:10px;box-shadow:0 1px 3px rgba(0,0,0,.04);overflow:hidden}
    #supplyArchModal .sa2-card.open{border-color:#BE123C55}
    #supplyArchModal .sa2-head{display:grid;grid-template-columns:44px minmax(0,1fr) auto;gap:12px;align-items:center;padding:12px 14px;cursor:pointer}
    #supplyArchModal .sa2-ic{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:22px;background:#FFF1F2;color:#BE123C}
    #supplyArchModal .sa2-t{font-weight:800;font-size:16px;color:#111827;overflow-wrap:anywhere}
    #supplyArchModal .sa2-s{font-size:13px;color:#6B7280;margin-top:2px;display:flex;gap:8px;flex-wrap:wrap}
    #supplyArchModal .sa2-badges{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}
    #supplyArchModal .sa2-b{border-radius:20px;padding:2px 10px;font-size:12.5px;font-weight:800;background:#F3F4F6;color:#374151}
    #supplyArchModal .sa2-b.n{background:#FCE7F3;color:#9D174D} #supplyArchModal .sa2-b.g{background:#DCFCE7;color:#166534} #supplyArchModal .sa2-b.p{background:#EDE9FE;color:#5B21B6} #supplyArchModal .sa2-b.o{background:#FEF3C7;color:#92400E} #supplyArchModal .sa2-b.b{background:#DBEAFE;color:#1E40AF}
    #supplyArchModal .sa2-act{display:flex;gap:6px;align-items:center}
    #supplyArchModal .sa2-act .btn{padding:6px 10px;font-size:13px}
    body.view-only #supplyArchModal .sa2-act .btn{display:none!important}   /* حساب المعاينة: لا تعديل ولا حذف */
    #supplyArchModal .sa2-chev{color:#9CA3AF;font-size:18px;transition:transform .15s} #supplyArchModal .sa2-card.open .sa2-chev{transform:rotate(180deg)}
    #supplyArchModal .sa2-body{border-top:1px solid #F3F4F6;padding:12px 14px;background:#FAFAFB}
    #supplyArchModal .sa2-grp{margin-bottom:10px} #supplyArchModal .sa2-grp+.sa2-grp{border-top:2px solid #E5E7EB;padding-top:12px;margin-top:12px} #supplyArchModal .sa2-gh{font-size:13.5px;margin-bottom:5px;display:flex;gap:8px;align-items:center}
    #supplyArchModal .sa2-bt{background:#FEE2E2;color:#991B1B;border-radius:8px;padding:0 8px;font-weight:800} #supplyArchModal .sa2-n{color:#6B7280;font-weight:700}
    #supplyArchModal .sa2-chips{display:flex;flex-wrap:wrap;gap:6px}
    #supplyArchModal .sa2-chip{background:#fff;border:1px solid #D1D5DB;border-radius:8px;padding:3px 10px;font-weight:800;font-size:15px;color:#111827;display:inline-flex;gap:6px;align-items:center}
    #supplyArchModal .sa2-chip button{border:none;background:#FEE2E2;color:#B91C1C;border-radius:50%;width:18px;height:18px;line-height:16px;font-weight:900;cursor:pointer;padding:0}
    #supplyArchModal .sa2-op{margin-top:12px;padding-top:10px;border-top:1px dashed #E5E7EB;font-weight:800;display:flex;gap:8px;align-items:center;flex-wrap:wrap;margin-bottom:8px}
    #supplyArchModal .sa2-sumline{display:flex;gap:10px;flex-wrap:wrap;margin:0 0 12px;font-weight:700}
    @media(max-width:640px){ #supplyArchModal .sa2-head{grid-template-columns:40px minmax(0,1fr)} #supplyArchModal .sa2-act{grid-column:1/-1;justify-content:flex-end} }
  </style>
  <div class="modal" style="width:min(1100px,97vw);max-height:94vh">
    <div class="modal-title"><i class="ti ti-archive"></i> أرشيف وإحصائيات التجهيز</div>
    <div class="modal-body" style="min-width:0">
      <div class="sa-tabs">
        <div class="sa-tab" id="sat-hospital" onclick="saTab('hospital')">🏥 أرشيف المستشفيات</div>
        <div class="sa-tab" id="sat-hand" onclick="saTab('hand')">🤝 أرشيف الباي هاند</div>
        <div class="sa-tab" id="sat-return" onclick="saTab('return')">↩️ أرشيف الاسترجاع</div>
        <div class="sa-tab" id="sat-stats" onclick="saTab('stats')">📊 إحصائيات التجهيز</div>
      </div>
      <div class="sa-bar">
        <div class="fgrp"><label>من تاريخ</label><input type="date" id="sa-from" onchange="saLoad()"></div>
        <div class="fgrp"><label>إلى تاريخ</label><input type="date" id="sa-to" onchange="saLoad()"></div>
        <div class="fgrp" id="sa-qwrap" style="flex:1;min-width:180px"><label id="sa-qlbl">بحث</label><input type="text" id="sa-q" oninput="saQ()"></div>
        <button class="btn" onclick="saClear()"><i class="ti ti-eraser"></i> مسح الفلتر</button>
        <button class="btn" onclick="saExport('pdf')"><i class="ti ti-file-type-pdf"></i> PDF</button>
        <button class="btn" onclick="saExport('xls')"><i class="ti ti-file-spreadsheet"></i> Excel</button>
      </div>
      <div id="sa-body"></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="G('supplyArchModal').classList.remove('on')"><i class="ti ti-x"></i> إغلاق</button></div>
  </div>
  <datalist id="sa-hosp-dl">${hosp.map(h=>`<option value="${saEsc(h)}">`).join('')}</datalist>
  <datalist id="sa-comp-dl"><option value="عوض"><option value="بثمن"><option value="مجاني (الإدارة)"></datalist>`;
  document.body.appendChild(m);
}

function saOpen(tab){ saEnsure(); G('supplyArchModal').classList.add('on'); saTab(tab||'hospital'); }
function saClear(){ ['sa-from','sa-to','sa-q'].forEach(i=>G(i).value=''); saLoad(); }
let _saQt=null; function saQ(){ clearTimeout(_saQt); _saQt=setTimeout(()=>{ if(_saTab==='stats') saRenderStats(); else saLoad(); },350); }
function saTab(t){
  _saTab=t; _saOpen.clear(); _saHosp=null;
  ['hospital','hand','return','stats'].forEach(k=>G('sat-'+k).classList.toggle('on',k===t));
  G('sa-qwrap').style.display = '';
  G('sa-q').value='';
  document.querySelectorAll('#supplyArchModal .sa-bar button[onclick^="saExport"]').forEach(b=>b.style.display=t==='return'?'none':'');
  G('sa-qlbl').textContent = t==='return' ? 'بحث: مستشفى / رقم قنينة / ملاحظة' : t==='hospital' ? 'بحث: مستشفى / رقم كتاب / رقم قنينة' : t==='stats' ? 'بحث برقم الكتاب أو المستشفى (يظهر بجدول الكتب)' : 'بحث: مريض / مستشفى / رقم قنينة';
  saLoad();
}
async function saLoad(){
  const body=G('sa-body'); body.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  const from=G('sa-from').value||null, to=G('sa-to').value||null;
  if(from && to && from>to){ body.innerHTML='<div class="empty"><p>تاريخ «من» أكبر من «إلى»</p></div>'; return; }
  try{
    if(_saTab==='stats'){
      const{data,error}=await db.rpc('dispatch_stats',{p_from:from,p_to:to}); if(error) throw error;
      _saStats=data;
      _saBookRecs=await saLoadBookRecs(from,to);
      _saExt=await saLoadExt(from,to);
      const ar=await db.rpc('dispatch_archive',{p_kind:'hospital',p_from:from,p_to:to,p_q:null}); _saBooksRaw=ar.error?[]:(ar.data||[]);
      saRenderStats();
    } else if(_saTab==='return'){
      _saRet=await saLoadReturns(from,to,G('sa-q').value.trim());
      saRenderReturns();
    } else {
      const{data,error}=await db.rpc('dispatch_archive',{p_kind:_saTab,p_from:from,p_to:to,p_q:G('sa-q').value.trim()||null}); if(error) throw error;
      _saData=data||[];
      _saBookRecs = _saTab==='hand' ? await saLoadBookRecs(from,to,G('sa-q').value.trim()) : [];
      _saExt=await saLoadExt(from,to,G('sa-q').value.trim());
      saRenderList();
    }
  }catch(e){ body.innerHTML='<div class="empty"><p style="color:#B91C1C">⛔ '+saEsc(e.message||e)+'</p><p style="font-size:13px">إذا كانت هذه أول مرة: يجب تشغيل SQL التجهيز في Supabase.</p></div>'; }
}

// سجلات «تجهيز بكتاب» (قيد فقط بدون قناني) — جدول dispatch_book_records. إذا لم يُنشأ بعد يُتجاهل بصمت.
async function saLoadBookRecs(from,to,q){
  try{
    // v363: من النسخة المحلية المحدَّثة بالفهرس؛ null = الاستعلام المباشر كما كان
    const _loc=(window.bbm&&bbm.incRows)?await bbm.incRows('dispatch_book_records'):null;
    if(_loc){
      const f=from?String(from).slice(0,10):null, t2=to?String(to).slice(0,10):null;
      let list=_loc.filter(x=>x&&x.is_deleted===false&&(!f||String(x.record_date||'').slice(0,10)>=f)&&(!t2||String(x.record_date||'').slice(0,10)<=t2));
      list.sort((a,b)=>String(b.record_date||'').localeCompare(String(a.record_date||'')));
      list=list.slice(0,1000); const t=(q||'').toLowerCase();
      if(t) list=list.filter(x=>String(x.patient).toLowerCase().includes(t)||String(x.hospital).toLowerCase().includes(t));
      return list;
    }
    const _q=cols=>{ let r=db.from('dispatch_book_records').select(cols).eq('is_deleted',false).order('record_date',{ascending:false}).limit(1000);
      if(from) r=r.gte('record_date',from); if(to) r=r.lte('record_date',to); return r; };
    let{data,error}=await _q('id,record_date,patient,hospital,comp,blood_group');
    if(error) ({data,error}=await _q('id,record_date,patient,hospital,comp'));   // عمود الفصيلة غير موجود بعد
    if(error) return [];
    let list=data||[]; const t=(q||'').toLowerCase();
    if(t) list=list.filter(x=>String(x.patient).toLowerCase().includes(t)||String(x.hospital).toLowerCase().includes(t));
    return list;
  }catch(e){ return []; }
}
// الرصيد الخارجي (قبل النظام): جدول opening_dispatch — تجهيز مستشفى / باي هاند / إتلاف
const SA_EXT_KIND={hospital:'تجهيز مستشفى',hand:'تجهيز باي هاند',destroy:'إتلاف'};
async function saLoadExt(from,to,q){
  try{
    // v363: من النسخة المحلية المحدَّثة بالفهرس (أقل تحميلاً)؛ null = الاستعلام المباشر كما كان
    const _loc=(window.bbm&&bbm.incRows)?await bbm.incRows('opening_dispatch'):null;
    if(_loc){
      const f=from?String(from).slice(0,10):null, t2=to?String(to).slice(0,10):null;
      let list=_loc.filter(x=>x&&(!f||String(x.dispatch_date||'').slice(0,10)>=f)&&(!t2||String(x.dispatch_date||'').slice(0,10)<=t2));
      list.sort((a,b)=>String(b.dispatch_date||'').localeCompare(String(a.dispatch_date||'')));
      list=list.slice(0,2000); const t=(q||'').toLowerCase();
      if(t) list=list.filter(x=>[x.hospital_name,x.patient,x.book_no,x.note].some(v=>String(v||'').toLowerCase().includes(t)));
      return list;
    }
    let r=db.from('opening_dispatch').select('id,kind,component_type,blood_type,qty,hospital_name,patient,book_no,book_date,note,dispatch_date').order('dispatch_date',{ascending:false}).limit(2000);
    if(from) r=r.gte('dispatch_date',from); if(to) r=r.lte('dispatch_date',to);
    const{data,error}=await r; if(error) return [];
    let list=data||[]; const t=(q||'').toLowerCase();
    if(t) list=list.filter(x=>[x.hospital_name,x.patient,x.book_no,x.note].some(v=>String(v||'').toLowerCase().includes(t)));
    return list;
  }catch(e){ return []; }
}
function saExtKinds(){ return _saTab==='hospital'?['hospital']:_saTab==='hand'?['hand']:['hospital','hand','destroy']; }
const SA_EXT_HEADS=['#','التاريخ','النوع','المكوّن','الفصيلة','العدد','المستشفى','المريض','رقم الكتاب','ملاحظة'];
function saExtRows(list){ return list.map((r,i)=>[i+1,saD(r.dispatch_date),SA_EXT_KIND[r.kind]||r.kind,r.component_type||'—',r.blood_type||'—',r.qty,r.hospital_name||'—',r.patient||'—',r.book_no||'—',r.note||'']); }
function saExtList(){ const k=saExtKinds(); return _saExt.filter(r=>k.includes(r.kind)); }
function saExtParse(note){
  // الملاحظة: «[نوع/سبب | ] أرقام القناني: دم مفلتر A+: 35567؛ دم مفلتر A+: 7898؛ ...» — قد تبدأ بالأرقام مباشرة بلا نوع
  const out={label:'',bottles:[]}; const t=String(note||'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
  const m=/أرقام\s*القناني\s*[:：]/.exec(t);
  if(!m){ out.label=t.trim(); return out; }
  out.label=t.slice(0,m.index).replace(/[\s|—\-]+$/,'').trim();
  t.slice(m.index+m[0].length).split(/[؛;،]/).forEach(seg=>{ const k=/^\s*(.*?)\s+((?:AB|A|B|O)[+-]?)\s*[:：]\s*(\d+)\s*$/.exec(seg); if(k) out.bottles.push({ct:k[1].trim(),bt:k[2],num:k[3]}); });
  return out;
}
function saExtOps(l){
  const m=new Map();
  l.forEach(r=>{ const k=[r.dispatch_date,r.kind,r.hospital_name||'',r.patient||'',r.book_no||'',r.book_date||'',r.note||''].join('\u0001'); if(!m.has(k)) m.set(k,{date:r.dispatch_date,kind:r.kind,hosp:r.hospital_name||'',patient:r.patient||'',book:r.book_no||'',bdate:r.book_date||'',note:r.note||'',items:[],qty:0}); const g=m.get(k); g.items.push(r); g.qty+=(+r.qty||0); });
  return [...m.values()];
}
function saExtToggle(k){ const id='ext:'+k; _saOpen.has(id)?_saOpen.delete(id):_saOpen.add(id); saRenderList(); }
function saExtHtml(){
  const l=saExtList(); if(!l.length) return '';
  const ops=saExtOps(l), tot=ops.reduce((s,o)=>s+o.qty,0);
  const ICON={hospital:'🏥',hand:'🤝',destroy:'🗑️'}, CLS={hospital:'g',hand:'b',destroy:'o'};
  window._saExtOps=ops;
  return '<div class="sa2-sec">📦 من الرصيد الخارجي <small>'+ops.length+' عملية — '+tot+' وحدة</small></div>'
    +saDays(ops,o=>o.date,(o,i)=>{
      const open=_saOpen.has('ext:'+i), p=saExtParse(o.note);
      const comps={}; o.items.forEach(r=>{ const k=saLbl(r.component_type||'—'); comps[k]=(comps[k]||0)+(+r.qty||0); });
      const who=o.kind==='hospital'?o.hosp:o.kind==='hand'?(o.patient||'—'):(p.label||'إتلاف');
      return '<div class="sa2-card'+(open?' open':'')+'"><div class="sa2-head" onclick="saExtToggle('+i+')"><div class="sa2-ic">'+(ICON[o.kind]||'📦')+'</div>'
        +'<div><div class="sa2-t">'+saEsc(who)+'</div><div class="sa2-s"><span>'+saEsc(SA_EXT_KIND[o.kind]||o.kind)+'</span>'+(o.book?'<span>كتاب رقم <b>'+saEsc(o.book)+'</b></span>':'')+(o.kind==='hand'&&o.hosp?'<span>'+saEsc(o.hosp)+'</span>':'')+(p.label&&o.kind!=='destroy'?'<span>'+saEsc(p.label)+'</span>':'')+'</div>'
        +'<div class="sa2-badges"><span class="sa2-b '+(CLS[o.kind]||'')+'">'+o.qty+' وحدة</span>'+Object.entries(comps).map(([k,v])=>'<span class="sa2-b">'+saEsc(k)+' '+v+'</span>').join('')+'</div></div>'
        +'<div class="sa2-act" onclick="event.stopPropagation()"><button class="btn" onclick="saExtEdit('+i+')"><i class="ti ti-edit"></i> تعديل</button><i class="ti ti-chevron-down sa2-chev" onclick="saExtToggle('+i+')"></i></div></div>'
        +(open?'<div class="sa2-body">'+(p.bottles.length?saChips(p.bottles,false):'<div style="color:#6B7280">'+(o.items.map(r=>saEsc(saLbl(r.component_type||'—'))+' '+saX(r.blood_type||'—')+' × '+r.qty).join(' · ')||'لا تفاصيل')+'</div>')+(!p.bottles.length&&p.label?'':'')+'</div>':'')
        +'</div>'; });
}
function saBookRecsRows(list){ return list.map((r,i)=>[i+1,saD(r.record_date),r.patient||'—',r.blood_group||'—',r.hospital||'—','تجهيز بكتاب',(r.comp&&r.comp!=='تجهيز بكتاب')?r.comp:'—']); }
const SA_BOOKREC_HEADS=['#','التاريخ','اسم المريض','الفصيلة','المستشفى','النوع','نوع التعويض'];
function saBookRecsHtml(list){
  if(!list.length) return '';
  return '<div class="sa2-sec">🧾 تجهيز بكتاب — قيد فقط <small>'+list.length+' قيد — لا تُسحب قناني من الرصيد</small></div>'
    +saDays(list,r=>r.record_date,r=>'<div class="sa2-card"><div class="sa2-head" style="cursor:default"><div class="sa2-ic" style="background:#EDE9FE;color:#5B21B6">🧾</div><div><div class="sa2-t">'+saEsc(r.patient||'—')+'</div><div class="sa2-s"><span>'+saEsc(r.hospital||'—')+'</span>'+(r.blood_group?'<span>🩸 '+saEsc(r.blood_group)+'</span>':'')+'</div></div><div class="sa2-act"><span class="sa2-b p">'+((r.comp&&r.comp!=='تجهيز بكتاب')?saEsc(r.comp):'تجهيز بكتاب')+'</span><button class="btn" onclick="saBookRecEdit(\''+r.id+'\')"><i class="ti ti-edit"></i> تعديل</button><button class="btn" style="color:#B91C1C" onclick="saBookRecDel(\''+r.id+'\')"><i class="ti ti-trash"></i> حذف</button></div></div></div>');
}

// ---------- الأرشيف ----------
function saBottlesTxt(b){ return (b.bottles||[]).map(x=>x.num+' ('+(bbBt(x.bt,x.ct)||'—')+' · '+saLbl(x.ct)+')').join('، '); }
// كتاب واحد = (المستشفى + رقم الكتاب + تاريخه) وقد يضم عدة عمليات تجهيز (مكوّنات مختلفة جُهّزت كل واحدة على حدة)
function saBooks(batches){
  const m=new Map();
  batches.filter(b=>b.kind==='hospital').forEach(b=>{
    const k=[(b.hospital||'').trim(),(b.book_no||'').trim(),b.book_date||''].join('\u0001');
    if(!m.has(k)) m.set(k,{key:k,hospital:b.hospital||'—',book_no:b.book_no||'—',book_date:b.book_date||'',batches:[],bottles:[],count:0});
    const g=m.get(k); g.batches.push(b); g.count+=b.count; (b.bottles||[]).forEach(x=>g.bottles.push({...x,batch:b.batch,date:b.date}));
  });
  return [...m.values()].sort((a,b)=>(b.book_date||'').localeCompare(a.book_date||'')||String(b.book_no).localeCompare(String(a.book_no),'en',{numeric:true}));
}
function saCompCount(bottles){ const c={}; bottles.forEach(x=>{ c[x.ct]=(c[x.ct]||0)+1; }); return SA_CT.filter(k=>c[k]).map(k=>({ct:k,n:c[k]})); }
function saBookDetailsTxt(g){
  return SA_CT.map(ct=>{ const bs=g.bottles.filter(x=>x.ct===ct); if(!bs.length) return null;
    const bt={}; bs.forEach(x=>{ const k=bbBt(x.bt,x.ct)||'—'; bt[k]=(bt[k]||0)+1; });
    return saLbl(ct)+': '+bs.length+' ('+Object.entries(bt).map(([k,n])=>k+' '+n).join('، ')+') — '+bs.map(x=>x.num).join('، '); }).filter(Boolean).join(' | ');
}

// ================== عرض حديث للأرشيف (بطاقات + تجميع يومي + أرقام القناني كأقراص مجمّعة) ==================
function saDays(list,dateOf,card){
  const m=new Map(); list.forEach(x=>{ const d=String(dateOf(x)||'').slice(0,10); (m.get(d)||m.set(d,[]).get(d)).push(x); });
  return [...m.keys()].sort().reverse().map(d=>'<div class="sa2-day"><b>📅 '+(d?saD(d):'بدون تاريخ')+'</b><span>'+m.get(d).length+'</span></div>'+m.get(d).map(x=>card(x,list.indexOf(x))).join('')).join('');
}
function saChips(bottles,removable,batch){
  const g=new Map(); (bottles||[]).forEach(x=>{ const k=x.ct+'\u0001'+(bbBt(x.bt,x.ct)||'—'); (g.get(k)||g.set(k,[]).get(k)).push(x); });
  const keys=[...g.keys()].sort((a,b)=>{ const [ca,ba]=a.split('\u0001'),[cb,bb]=b.split('\u0001'); return (SA_CT.indexOf(ca)-SA_CT.indexOf(cb))||SA_BT.indexOf(ba)-SA_BT.indexOf(bb); });
  return keys.map(k=>{ const [ct,bt]=k.split('\u0001'), arr=g.get(k).slice().sort((a,b)=>(+a.num)-(+b.num));
    return '<div class="sa2-grp"><div class="sa2-gh"><b>'+saEsc(saLbl(ct))+'</b><span class="sa2-bt">'+saX(bt)+'</span><span class="sa2-n">'+arr.length+' قنينة</span></div><div class="sa2-chips">'
      +arr.map(x=>'<span class="sa2-chip">'+saEsc(x.num)+(removable&&x.id?'<button title="إرجاع القنينة للرصيد" onclick="event.stopPropagation();saRemove(\''+x.id+'\',\''+batch+'\','+x.num+')">×</button>':'')+'</span>').join('')+'</div></div>'; }).join('');
}
const saCompBadges=(bottles)=>saCompCount(bottles).map(c=>'<span class="sa2-b">'+saEsc(saLbl(c.ct))+' '+c.n+'</span>').join('');

// ===== أدوات تعديل مشتركة =====
const SA_COMPS=['عوض','بثمن','مجاني (الإدارة)'];
function saCompSelect(id,cur){
  const isOther=cur && !SA_COMPS.includes(cur), oth=isOther?String(cur).replace(/^أخرى\s*—\s*/,''):'';
  return `<select id="${id}" onchange="G('${id}-o').style.display=this.value==='أخرى'?'block':'none'"><option value="">— اختر —</option>${SA_COMPS.map(x=>`<option value="${x}" ${x===cur?'selected':''}>${x}</option>`).join('')}<option value="أخرى" ${isOther?'selected':''}>أخرى</option></select><input type="text" id="${id}-o" placeholder="اكتب النوع" value="${saEsc(oth)}" style="display:${isOther?'block':'none'};margin-top:5px">`;
}
function saCompVal(id){ const v=G(id)?.value||''; if(v==='أخرى'){ const o=(G(id+'-o')?.value||'').trim(); return o?('أخرى — '+o):''; } return v; }
function saModal(title,bodyHtml,saveFn,w){
  let m=G('supplyArchEdit'); if(m) m.remove();
  m=document.createElement('div'); m.className='overlay'; m.id='supplyArchEdit'; m.style.zIndex=9100;
  window._saFormSave=saveFn;
  m.innerHTML=`<div class="modal" style="width:min(${w||520}px,96vw)"><div class="modal-title"><i class="ti ti-edit"></i> ${title}</div><div class="modal-body">${bodyHtml}</div><div class="modal-foot"><button class="btn" onclick="G('supplyArchEdit').remove()">إلغاء</button><button class="btn btn-p" onclick="window._saFormSave()"><i class="ti ti-check"></i> حفظ التعديل</button></div></div>`;
  document.body.appendChild(m); m.classList.add('on');
}
const saHospIn=(id,val)=>`<div class="fgrp"><label>اسم المستشفى *</label><input type="text" id="${id}" list="sa-hosp-dl" value="${saEsc(val||'')}"></div>`;
// تعديل قيد «تجهيز بكتاب»
function saBookRecEdit(id){
  const r=_saBookRecs.find(x=>x.id===id); if(!r) return;
  const cur=(r.comp&&r.comp!=='تجهيز بكتاب')?r.comp:'';
  saModal('تعديل قيد «تجهيز بكتاب»',`<div class="fgrp"><label>اسم المريض *</label><input type="text" id="sbe-pat" value="${saEsc(r.patient||'')}"></div>${saHospIn('sbe-hosp',r.hospital)}
    <div class="fgrp"><label>الفصيلة</label><select id="sbe-grp"><option value="">—</option>${['A+','A-','B+','B-','AB+','AB-','O+','O-'].map(g=>`<option value="${g}" ${r.blood_group===g?'selected':''}>${g}</option>`).join('')}</select></div>
    <div class="fgrp"><label>نوع التعويض *</label>${saCompSelect('sbe-comp',cur)}</div><div class="fgrp"><label>التاريخ *</label><input type="date" id="sbe-date" value="${String(r.record_date||'').slice(0,10)}"></div>`,
  async()=>{
    if(_saBusy) return; const v=i=>(G(i)?.value||'').trim(), comp=saCompVal('sbe-comp');
    if(!v('sbe-pat')||!v('sbe-hosp')||!comp||!v('sbe-date')){ toast('أكمل المريض والمستشفى ونوع التعويض والتاريخ','error'); return; }
    _saBusy=true; load(true);
    try{ const upd={patient:v('sbe-pat'),hospital:v('sbe-hosp'),comp,record_date:v('sbe-date')}, g=v('sbe-grp');
      let{error}=await db.from('dispatch_book_records').update(g||r.blood_group?{...upd,blood_group:g||null}:upd).eq('id',id);
      if(error && /blood_group/i.test(error.message||'')) ({error}=await db.from('dispatch_book_records').update(upd).eq('id',id));
      if(error) throw error;
      await saAudit('edit_book_record',{before:{patient:r.patient,hospital:r.hospital,comp:r.comp,date:r.record_date},after:upd},null);
      G('supplyArchEdit').remove(); toast('✅ تم حفظ التعديل','success'); await saLoad();
    }catch(e){ toast('⛔ '+(e.message||e),'error',7000); } finally{ _saBusy=false; load(false); }
  });
}
async function saBookRecDel(id){
  if(_saBusy) return; const r=_saBookRecs.find(x=>x.id===id); if(!r) return;
  if(!(await bbConfirm('حذف قيد «تجهيز بكتاب» للمريض «'+(r.patient||'')+'» — '+(r.hospital||'')+'؟\n(قيد فقط، لا يؤثر على أي رصيد)'))) return;
  _saBusy=true; load(true);
  try{ const{error}=await db.from('dispatch_book_records').update({is_deleted:true}).eq('id',id); if(error) throw error;
    await saAudit('delete_book_record',{patient:r.patient,hospital:r.hospital,comp:r.comp,date:r.record_date},null);
    toast('✅ تم حذف القيد','success'); await saLoad();
  }catch(e){ toast('⛔ '+(e.message||e),'error',7000); } finally{ _saBusy=false; load(false); }
}
// تعديل عملية من الرصيد الخارجي: كل شيء (المستشفى/المريض/الكتاب/الوصف/التاريخ + الكميات + أرقام القناني) بعملية واحدة على السيرفر
// (دالة opening_dispatch_edit): الكل أو لا شيء، وتصحّح الرصيد الخارجي تلقائياً (نقص الكمية يرجع للرصيد، زيادتها تُخصم منه وتُرفض إن لم يكف).
const SA_ALLC=['دم كامل','دم مضغوط','دم مفلتر','بلازما','صفائح دموية','بروتين بارد'];
const saBtsFor=c=>(typeof bbNoSign==='function'&&bbNoSign(c))?PLASMA_ABO:SA_BT;
function saExEnsureBt(r){ const l=saBtsFor(r.c); if(!l.includes(r.b)) r.b=l[0]; }
function saExItem(c,b){ let it=_saEx.items.find(x=>x.c===c&&x.b===b); if(!it){ it={c,b,n:0}; _saEx.items.push(it); } return it; }
let _saEx=null;
function saExtEdit(i){
  const o=(window._saExtOps||[])[i]; if(!o) return; const p=saExtParse(o.note), h=o.kind==='hospital', hand=o.kind==='hand';
  _saEx={o,items:o.items.map(r=>({c:r.component_type,b:r.blood_type,n:+r.qty||0})),nums:p.bottles.map(x=>({...x}))};
  saModal('تعديل عملية من الرصيد الخارجي',`${(h||hand)?saHospIn('sxe-hosp',o.hosp):''}
    ${hand?`<div class="fgrp"><label>اسم المريض *</label><input type="text" id="sxe-pat" value="${saEsc(o.patient||'')}"></div>`:''}
    ${h?`<div class="fgrp"><label>رقم الكتاب *</label><input type="text" id="sxe-book" value="${saEsc(o.book||'')}"></div><div class="fgrp"><label>تاريخ الكتاب</label><input type="date" id="sxe-bdate" value="${String(o.bdate||'').slice(0,10)}"></div>`:''}
    <div class="fgrp"><label>${o.kind==='destroy'?'سبب الإتلاف':'الوصف / نوع التجهيز'}</label><input type="text" id="sxe-label" value="${saEsc(p.label||'')}"></div>
    <div class="fgrp"><label>تاريخ التجهيز *</label><input type="date" id="sxe-date" value="${String(o.date||'').slice(0,10)}"></div>
    <div style="margin:14px 0 6px;font-weight:800">الكميات (تُصحَّح من الرصيد الخارجي تلقائياً)</div><div id="sxe-items"></div>
    <button class="btn" onclick="saExAddItem()" style="margin-top:4px"><i class="ti ti-plus"></i> إضافة سطر</button>
    <div style="margin:16px 0 6px;font-weight:800">أرقام القناني</div><div id="sxe-nums"></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-top:6px;align-items:center"><select id="sxe-nc" style="flex:1;min-width:110px" onchange="saExNcChg()">${SA_ALLC.map(c=>`<option>${c}</option>`).join('')}</select><select id="sxe-nb" style="width:90px"></select><input type="text" inputmode="numeric" id="sxe-nn" placeholder="رقم القنينة" style="flex:1;min-width:110px"><button class="btn" onclick="saExAddNum()"><i class="ti ti-plus"></i> إضافة</button></div>
    <div id="sxe-sum" style="margin-top:12px;font-weight:700;color:#374151"></div>
    <div style="font-size:12.5px;color:#6B7280;margin-top:6px">حذف رقم يُنقص الكمية بواحد ويرجعها للرصيد، وإضافة رقم تزيدها وتُخصم من الرصيد. إن صارت كل الكميات صفراً تُلغى العملية بالكامل وتُرجع للرصيد.</div>`,
  saExSave,640);
  saExNcChg(); saExRender();
}
function saExNcChg(){ const c=G('sxe-nc').value; G('sxe-nb').innerHTML=saBtsFor(c).map(b=>`<option>${b}</option>`).join(''); }
function saExRender(){
  const E=_saEx; if(!E) return;
  G('sxe-items').innerHTML=E.items.map((r,k)=>`<div style="display:flex;gap:6px;margin-bottom:6px;align-items:center"><select style="flex:1;min-width:110px" onchange="saExSet(${k},'c',this.value)">${SA_ALLC.map(c=>`<option ${c===r.c?'selected':''}>${c}</option>`).join('')}</select>
    <select style="width:90px" onchange="saExSet(${k},'b',this.value)">${saBtsFor(r.c).map(b=>`<option ${b===r.b?'selected':''}>${b}</option>`).join('')}</select>
    <input type="text" inputmode="numeric" value="${r.n}" style="width:80px;text-align:center" onchange="saExSet(${k},'n',this.value)"><button class="btn" style="color:#B91C1C" onclick="saExDelItem(${k})"><i class="ti ti-trash"></i></button></div>`).join('')||'<div style="color:#6B7280">لا توجد أسطر</div>';
  saeStyle();
  G('sxe-nums').innerHTML=E.nums.length?'<div id="sae-chips">'+E.nums.map((x,k)=>({x,k})).sort((a,b)=>(+a.x.num)-(+b.x.num)).map(({x,k})=>'<div class="sae-c"><span class="sae-n">'+saEsc(x.num)+'</span><span class="sae-t">'+saEsc(saLbl(x.ct))+' / <bdi dir="ltr">'+saX(x.bt||'—')+'</bdi></span><button type="button" class="sae-x" title="حذف" onclick="saExDelNum('+k+')">×</button></div>').join('')+'</div>':'<div style="color:#6B7280">لا توجد أرقام مسجّلة لهذه العملية</div>';
  const tot=E.items.reduce((s,r)=>s+(+r.n||0),0); G('sxe-sum').textContent='المجموع: '+tot+' وحدة'+(tot===0?' — سيتم إلغاء العملية':'');
}
function saExSet(k,f,v){ const r=_saEx.items[k]; if(f==='n'){ r.n=Math.max(0,parseInt(normDigits(String(v)))||0); } else { r[f]=v; if(f==='c') saExEnsureBt(r); } saExRender(); }
function saExAddItem(){ _saEx.items.push({c:'دم مفلتر',b:'A+',n:1}); saExRender(); }
function saExDelItem(k){ _saEx.items.splice(k,1); saExRender(); }
function saExDelNum(k){ const x=_saEx.nums[k]; _saEx.nums.splice(k,1); const it=_saEx.items.find(r=>r.c===x.ct&&r.b===x.bt); if(it&&it.n>0) it.n--; saExRender(); }
function saExAddNum(){
  const ct=G('sxe-nc').value, bt=G('sxe-nb').value, num=normDigits(G('sxe-nn').value||'').replace(/\D/g,'');
  if(!num){ toast('اكتب رقم القنينة','error'); return; }
  if(_saEx.nums.some(x=>String(x.num)===num&&x.ct===ct)){ toast('الرقم '+num+' مسجّل مسبقاً','error'); return; }
  _saEx.nums.push({ct,bt,num}); saExItem(ct,bt).n++; G('sxe-nn').value=''; saExRender();
}
async function saExSave(){
  if(_saBusy) return; const E=_saEx, o=E.o, h=o.kind==='hospital', hand=o.kind==='hand', v=x=>(G(x)?.value||'').trim();
  if((h||hand)&&!v('sxe-hosp')){ toast('اسم المستشفى مطلوب','error'); return; }
  if(hand&&!v('sxe-pat')){ toast('اسم المريض مطلوب','error'); return; }
  if(h&&!v('sxe-book')){ toast('رقم الكتاب مطلوب','error'); return; }
  if(!v('sxe-date')){ toast('التاريخ مطلوب','error'); return; }
  const m=new Map(); E.items.forEach(r=>{ if(r.n>0){ const k=r.c+'|'+r.b; m.set(k,(m.get(k)||0)+r.n); } });
  const items=[...m.entries()].map(([k,n])=>{ const [c,b]=k.split('|'); return {c,b,n}; });
  const bad=E.items.find(r=>r.n>0&&!saBtsFor(r.c).includes(r.b)); if(bad){ toast('فصيلة غير صالحة للمكوّن '+saLbl(bad.c),'error'); return; }
  const tot=items.reduce((s,r)=>s+r.n,0);
  if(tot===0 && !(await bbConfirm('كل الكميات صفر: ستُلغى العملية بالكامل وتُرجع كمياتها (${old}) للرصيد الخارجي. متابعة؟'.replace('${old}',o.qty)))) return;
  const numTxt=E.nums.length?('أرقام القناني: '+E.nums.map(x=>x.ct+' '+x.bt+': '+x.num).join('؛ ')):'';
  const note=[v('sxe-label'),numTxt].filter(Boolean).join(' | ');
  const ids=o.items.map(r=>String(r.id)).filter(x=>x&&x!=='undefined'); if(ids.length!==o.items.length){ toast('لا يمكن التعديل: بعض السجلات بدون معرّف — حدّث الصفحة','error'); return; }
  _saBusy=true; load(true);
  try{
    const{error}=await db.rpc('opening_dispatch_edit',{p_ids:ids,p_items:items,p_hosp:(h||hand)?v('sxe-hosp'):'',p_book:h?v('sxe-book'):'',p_bdate:h?v('sxe-bdate'):'',p_patient:hand?v('sxe-pat'):'',p_note:note,p_date:v('sxe-date')});
    if(error) throw error;
    await saAudit(tot===0?'cancel_external':'edit_external',{kind:o.kind,before:{hospital:o.hosp,patient:o.patient,book:o.book,date:o.date,qty:o.qty,items:o.items.map(r=>r.component_type+' '+r.blood_type+'×'+r.qty)},after:{items:items.map(r=>r.c+' '+r.b+'×'+r.n),qty:tot,date:v('sxe-date')}},null);
    G('supplyArchEdit').remove(); toast(tot===0?'✅ أُلغيت العملية وأُرجعت للرصيد الخارجي':'✅ تم حفظ التعديل وصُحّح الرصيد الخارجي','success',5000);
    await saLoad(); try{ if(typeof osLoadRows==='function'){ await osLoadRows(); if(typeof osRender==='function') osRender(); } }catch(e){}
  }catch(e){ const t=String(e.message||e); toast('⛔ '+(/opening_dispatch_edit|could not find|PGRST202|42883/i.test(t)?'شغّل ملف SQL «external-edit.sql» في Supabase أولاً':t),'error',9000); }
  finally{ _saBusy=false; load(false); }
}
function saRenderList(){ saRenderListMain(); if(_saTab==='hospital') G('sa-body').insertAdjacentHTML('beforeend',saExtHtml()); }
function saRenderListMain(){
  const body=G('sa-body');
  if(_saTab==='hand') return saRenderHandMain();
  const books=saBooks(_saData);
  if(!books.length){ body.innerHTML='<div class="empty"><i class="ti ti-archive"></i><p>لا توجد كتب تجهيز'+(G('sa-q').value||G('sa-from').value||G('sa-to').value?' مطابقة للفلتر':' محفوظة')+'</p></div>'; return; }
  if(!_saHosp || !books.some(b=>b.hospital===_saHosp)){
    _saHosp=null;
    const hs=new Map(); books.forEach(b=>{ if(!hs.has(b.hospital)) hs.set(b.hospital,[]); hs.get(b.hospital).push(b); });
    const arr=[...hs.entries()].sort((a,b)=>a[0].localeCompare(b[0],'ar'));
    body.innerHTML=`<div style="font-weight:700;margin-bottom:8px">${arr.length} مستشفى — ${books.length} كتاب — ${books.reduce((s,b)=>s+b.count,0)} قنينة</div>
      <div style="display:grid;grid-template-columns:repeat(auto-fill,minmax(250px,1fr));gap:10px">`+arr.map(([h,bs],i)=>{
      const all=bs.flatMap(b=>b.bottles);
      return `<div class="sa-card" style="cursor:pointer;text-align:right" onclick="saPickHosp(${i})"><div style="font-weight:800;font-size:16px;margin-bottom:4px">🏥 ${saEsc(h)}</div>
        <div style="color:#6B7280;font-size:13.5px">${bs.length} كتاب · <b style="display:inline;font-size:inherit;color:#BE123C">${all.length}</b> قنينة</div>
        <div style="font-size:13px;margin-top:4px">${saCompCount(all).map(c=>saEsc(saLbl(c.ct))+' '+c.n).join(' · ')}</div></div>`; }).join('')+'</div>';
    window._saHospList=arr.map(a=>a[0]); return;
  }
  const mine=books.filter(b=>b.hospital===_saHosp), tot=mine.reduce((s,b)=>s+b.count,0);
  window._saBookList=mine;
  body.innerHTML=`<div style="display:flex;align-items:center;gap:10px;margin-bottom:6px;flex-wrap:wrap"><button class="btn" onclick="saPickHosp(-1)"><i class="ti ti-arrow-right"></i> كل المستشفيات</button>
      <b style="font-size:18px;color:#BE123C">🏥 ${saEsc(_saHosp)}</b><span class="sa2-b n">${mine.length} كتاب</span><span class="sa2-b g">${tot} قنينة</span></div>`
    +saDays(mine,g=>g.book_date,(g,i)=>{
      const open=_saOpen.has(g.key);
      return `<div class="sa2-card${open?' open':''}"><div class="sa2-head" onclick="saToggleBook(${i})"><div class="sa2-ic">📘</div>
        <div><div class="sa2-t">كتاب رقم ${saEsc(g.book_no)}</div><div class="sa2-s"><span>${g.batches.length} ${g.batches.length>1?'عمليات تجهيز':'عملية تجهيز'}</span></div>
          <div class="sa2-badges"><span class="sa2-b n">${g.count} قنينة</span>${saCompBadges(g.bottles)}</div></div>
        <div class="sa2-act" onclick="event.stopPropagation()"><button class="btn" onclick="saEditBook(${i})"><i class="ti ti-edit"></i> تعديل</button><button class="btn" style="color:#B91C1C" onclick="saCancelBook(${i})"><i class="ti ti-arrow-back-up"></i> إلغاء الكتاب</button><i class="ti ti-chevron-down sa2-chev" onclick="saToggleBook(${i})"></i></div></div>
        ${open?saBookDetail(g):''}</div>`; });
}
function saBookDetail(g){
  const bl=g.bottles.map(x=>({ct:x.ct,bt:x.bt||'—',n:1}));
  const tabs=SA_MODES.map(([md,ml])=>{ const m=saMatrix(bl,()=>true,md); return m.rows.length?`<div style="font-weight:800;margin:6px 0 4px">${saEsc(ml)}</div>`+saTable({headers:m.heads,rows:m.rows}):''; }).join('');
  return `<div class="sa2-body"><details style="margin-bottom:12px"><summary style="cursor:pointer;font-weight:800;color:#374151">📊 ملخص الكتاب حسب الفصيلة</summary><div class="sa-sc" style="margin-top:6px">${tabs}</div></details>
    ${g.batches.map(b=>`<div class="sa2-op"><span>عملية تجهيز بتاريخ ${saD(b.date)}</span><span class="sa2-b n">${b.count} قنينة</span>
      <button class="btn" style="color:#B91C1C;padding:3px 10px;margin-right:auto" onclick="saCancel('${b.batch}')"><i class="ti ti-arrow-back-up"></i> إلغاء هذه العملية</button></div>
      ${saChips((b.bottles||[]).map(x=>({...x,num:x.num})),true,b.batch)}`).join('')}</div>`;
}
function saPickHosp(i){ _saHosp = i<0 ? null : (window._saHospList||[])[i]; _saOpen.clear(); saRenderList(); }
function saToggleBook(i){ const g=(window._saBookList||[])[i]; if(!g) return; _saOpen.has(g.key)?_saOpen.delete(g.key):_saOpen.add(g.key); saRenderList(); }

async function saCancelBook(i){
  if(_saBusy) return; const g=(window._saBookList||[])[i]; if(!g) return;
  if(!(await bbConfirm('إلغاء الكتاب رقم '+g.book_no+' ('+g.hospital+') بكل عملياته؟\nترجع '+g.count+' قنينة إلى الرصيد.'))) return;
  _saBusy=true; load(true);
  try{ const{error}=await db.rpc('dispatch_cancel_book',{p_oh:g.hospital,p_ob:g.book_no,p_od:g.book_date||null}); if(error) throw error;
    await saAudit('cancel_book',{count:g.count,hospital:g.hospital,book_no:g.book_no,book_date:g.book_date,bottles:g.bottles.map(x=>x.num)},g.bottles[0]?.id);
    toast('✅ أُلغي الكتاب ورجعت '+g.count+' قنينة للرصيد','success'); await saRefreshAll();
  }catch(e){ toast('⛔ '+(e.message||e),'error',7000); } finally{ _saBusy=false; load(false); }
}
// ===== قناني التجهيز داخل نافذة التعديل: حذف مؤجَّل (يُطبَّق عند «حفظ») وإضافة عبر نافذة التجهيز نفسها =====
window._saRm=new Set();
function saeStyle(){
  if(!G('sae-style')){ const st=document.createElement('style'); st.id='sae-style'; st.textContent=
    '#sae-chips{display:grid;grid-template-columns:repeat(auto-fill,minmax(128px,1fr));gap:8px;margin-top:6px}'
    +'#sae-chips .sae-c{position:relative;background:#fff;border:1px solid #D1D5DB;border-radius:10px;padding:8px 10px 8px 30px;display:flex;flex-direction:column;gap:2px;min-width:0;transition:background .15s,opacity .15s}'
    +'#sae-chips .sae-n{font-weight:900;font-size:17px;color:#111827;direction:ltr;text-align:right;line-height:1.2}'
    +'#sae-chips .sae-t{font-size:12px;color:#4B5563;line-height:1.3;overflow-wrap:anywhere}'
    +'#sae-chips .sae-x{position:absolute;top:6px;left:6px;border:none;background:#FEE2E2;color:#B91C1C;border-radius:50%;width:20px;height:20px;line-height:20px;font-weight:900;font-size:14px;cursor:pointer;padding:0;text-align:center}';
    document.head.appendChild(st); }
}
function saeChipsHtml(bottles){
  const arr=(bottles||[]).slice().sort((a,b)=>(+a.num)-(+b.num));
  saeStyle();
  if(!arr.length) return '<div style="color:#6B7280;font-size:14px">لا توجد قناني</div>';

  return '<div id="sae-chips">'+arr.map(x=>{
    const lbl=saEsc(saLbl(x.ct))+' / <bdi dir="ltr">'+saX(bbBt(x.bt,x.ct)||'—')+'</bdi>';
    return '<div class="sae-c" data-id="'+(x.id||'')+'"><span class="sae-n">'+saEsc(x.num)+'</span><span class="sae-t">'+lbl+'</span>'+(x.id?'<button type="button" class="sae-x" title="إخراج القنينة من التجهيز (تُرجَع للرصيد عند الحفظ)" onclick="saeToggleRm(\''+x.id+'\')">×</button>':'')+'</div>';
  }).join('')+'</div>';
}
function saeToggleRm(id){
  const S=window._saRm; S.has(id)?S.delete(id):S.add(id);
  document.querySelectorAll('#sae-chips .sae-c').forEach(c=>{ const on=S.has(c.dataset.id); c.style.opacity=on?'.5':''; c.style.textDecoration=on?'line-through':''; c.style.background=on?'#FEE2E2':''; });
  const tot=Number(G('sae-total')?.dataset.n||0), el=G('sae-total');
  if(el) el.innerHTML='القناني: <b>'+tot+'</b>'+(S.size?' — بعد الحفظ: <b>'+(tot-S.size)+'</b> (سترجع '+S.size+' للرصيد)':'');
}
// يُرجع القناني المؤشَّرة للرصيد واحدة واحدة؛ يتوقف عند أول خطأ ويُبلغ بما تم
async function saeApplyRemovals(bottles,ctx){
  const ids=[...window._saRm]; let done=0, err=null;
  for(const id of ids){
    const b=(bottles||[]).find(x=>x.id===id);
    try{ const{error}=await db.rpc('dispatch_remove_bottle',{p_id:id}); if(error) throw error; done++;
      await saAudit('remove_bottle',Object.assign({bottle:b?.num},ctx||{}),id);
    }catch(e){ err=e; break; }
  }
  return {done,total:ids.length,err};
}
function saeBottlesBlock(bottles,addBtn){
  return `<div class="fgrp"><label id="sae-total" data-n="${(bottles||[]).length}">القناني: <b>${(bottles||[]).length}</b></label>${saeChipsHtml(bottles)}
    <div style="font-size:12px;color:#6B7280;margin-top:4px">اضغط × لإخراج قنينة من التجهيز (تعود للرصيد عند «حفظ»).</div>${addBtn||''}</div>`;
}
function saEditBook(i){
  const g=(window._saBookList||[])[i]; if(!g) return;
  let m=G('supplyArchEdit'); if(m) m.remove();
  m=document.createElement('div'); m.className='overlay'; m.id='supplyArchEdit'; m.style.zIndex=9100;
  window._saEditBook=g; window._saRm=new Set();
  m.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh"><div class="modal-title"><i class="ti ti-edit"></i> تعديل الكتاب (${g.count} قنينة)</div><div class="modal-body">
    <div class="fgrp"><label>اسم المستشفى *</label><input type="text" id="sae-hosp" list="sa-hosp-dl" value="${saEsc(g.hospital)}"></div>
    <div class="fgrp"><label>رقم الكتاب *</label><input type="text" id="sae-book" value="${saEsc(g.book_no)}"></div>
    <div class="fgrp"><label>تاريخ الكتاب *</label><input type="date" id="sae-bdate" value="${g.book_date||''}"></div>
    ${saeBottlesBlock(g.bottles,'<button type="button" class="btn" style="margin-top:8px;width:100%;justify-content:center" onclick="saeAddBottles()"><i class="ti ti-plus"></i> إضافة قناني لهذا الكتاب</button>')}
    <div style="font-size:13px;color:#6B7280">اسم المستشفى ورقم الكتاب وتاريخه يتغيّر على كل عمليات هذا الكتاب.</div>
  </div><div class="modal-foot"><button class="btn" onclick="G('supplyArchEdit').remove()">إلغاء</button><button class="btn btn-p" onclick="saEditBookSave()"><i class="ti ti-check"></i> حفظ</button></div></div>`;
  document.body.appendChild(m); m.classList.add('on');
}
function saeBookDirty(){
  const g=window._saEditBook; if(!g) return false;
  return window._saRm.size>0 || G('sae-hosp').value.trim()!==g.hospital || G('sae-book').value.trim()!==g.book_no || (G('sae-bdate').value||'')!==(g.book_date||'');
}
// الإضافة بنافذة «تجهيز مستشفيات» نفسها (نفس الفحوص والمكوّنات) مع تثبيت مستشفى/رقم/تاريخ هذا الكتاب فتنضم القناني إليه
async function saeAddBottles(){
  const g=window._saEditBook; if(!g) return;
  if(saeBookDirty() && !(await bbConfirm('توجد تعديلات غير محفوظة في هذه النافذة وستضيع. احفظها أولاً، أو تابع للإضافة بدونها؟'))) return;
  G('supplyArchEdit').remove();
  if(typeof openSupplyHosp==='function') openSupplyHosp(null,{hosp:g.hospital,book:g.book_no,bdate:g.book_date||''});
}
async function saEditBookSave(){
  if(_saBusy) return; const g=window._saEditBook; if(!g) return;
  const h=G('sae-hosp').value.trim(), b=G('sae-book').value.trim(), d=G('sae-bdate').value;
  if(!h||!b||!d){ toast('المستشفى ورقم الكتاب وتاريخه مطلوبة','error'); return; }
  const rmIds=[...window._saRm], hdr=(h!==g.hospital||b!==g.book_no||d!==(g.book_date||''));
  if(!hdr && !rmIds.length){ G('supplyArchEdit').remove(); toast('لا يوجد تغيير','info'); return; }
  if(rmIds.length && rmIds.length>=(g.bottles||[]).length){ toast('لا يمكن إخراج كل القناني من الكتاب — استعمل «إلغاء الكتاب» بدلاً من ذلك','error',7000); return; }
  if(rmIds.length){
    const nums=rmIds.map(id=>(g.bottles.find(x=>x.id===id)||{}).num).filter(x=>x!=null);
    if(!(await bbConfirm('إخراج '+rmIds.length+' قنينة ('+nums.join('، ')+') من هذا الكتاب وإرجاعها إلى الرصيد؟'))) return;
  }
  _saBusy=true; load(true);
  try{
    if(rmIds.length){
      const r=await saeApplyRemovals(g.bottles,{hospital:g.hospital,book_no:g.book_no});
      if(r.err){ toast('⛔ أُرجعت '+r.done+' من '+r.total+' قنينة ثم توقف: '+(r.err.message||r.err)+' — لم يُحفظ تغيير الكتاب','error',9000); await saRefreshAll(); return; }
    }
    if(hdr){
      const{error}=await db.rpc('dispatch_update_book',{p_oh:g.hospital,p_ob:g.book_no,p_od:g.book_date||null,p_h:h,p_b:b,p_d:d}); if(error) throw error;
      await saAudit('edit_book',{before:{hospital:g.hospital,book_no:g.book_no,book_date:g.book_date},after:{hospital:h,book_no:b,book_date:d}},g.bottles[0]?.id);
      _saHosp=h;
    }
    G('supplyArchEdit').remove(); toast('✅ تم حفظ التعديل'+(rmIds.length?' — رجعت '+rmIds.length+' قنينة للرصيد':''),'success'); await saRefreshAll();
  }catch(e){ toast('⛔ '+(e.message||e),'error',7000); await saRefreshAll(); } finally{ _saBusy=false; load(false); }
}

// أرشيف الباي هاند: سطر لكل عملية (مريض + تاريخ تجهيز)
function saRenderHand(){ saRenderHandMain(); G('sa-body').insertAdjacentHTML('beforeend',saExtHtml()); }
function saRenderHandMain(){
  const body=G('sa-body'), list=_saData;
  if(!list.length && _saBookRecs.length){ body.innerHTML=saBookRecsHtml(_saBookRecs); return; }
  if(!list.length){ body.innerHTML='<div class="empty"><i class="ti ti-archive"></i><p>لا توجد عمليات تجهيز'+(G('sa-q').value||G('sa-from').value||G('sa-to').value?' مطابقة للفلتر':' محفوظة')+'</p></div>'; return; }
  const tot=list.reduce((s,b)=>s+b.count,0);
  body.innerHTML=`<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:4px"><span class="sa2-b n">${list.length} عملية</span><span class="sa2-b g">${tot} قنينة</span>${list.length>=500?'<span class="sa2-b o">معروض أحدث 500</span>':''}</div>`
    +saDays(list,b=>b.date,b=>{
      const open=_saOpen.has(b.batch);
      return `<div class="sa2-card${open?' open':''}"><div class="sa2-head" onclick="saToggle('${b.batch}')"><div class="sa2-ic">🤝</div>
        <div><div class="sa2-t">${saEsc(b.patient||'—')}</div><div class="sa2-s"><span>🏥 ${saEsc(b.hospital||'—')}</span>${b.comp?'<span class="sa2-b p">'+saEsc(b.comp)+(b.note?': '+saEsc(b.note):'')+'</span>':''}</div>
          <div class="sa2-badges"><span class="sa2-b n">${b.count} قنينة</span>${saCompBadges(b.bottles||[])}</div></div>
        <div class="sa2-act" onclick="event.stopPropagation()"><button class="btn" onclick="saEdit('${b.batch}')"><i class="ti ti-edit"></i> تعديل</button><button class="btn" style="color:#B91C1C" onclick="saCancel('${b.batch}')"><i class="ti ti-arrow-back-up"></i> إلغاء</button><i class="ti ti-chevron-down sa2-chev" onclick="saToggle('${b.batch}')"></i></div></div>
        ${open?'<div class="sa2-body">'+saChips(b.bottles||[],true,b.batch)+'</div>':''}</div>`; })
    +saBookRecsHtml(_saBookRecs);
}
function saToggle(id){ _saOpen.has(id)?_saOpen.delete(id):_saOpen.add(id); saRenderHand(); }

async function saAudit(act,vals,id){ try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'blood_donations',record_id:id||null,new_values:{dispatch_action:act,...vals}}); }catch(e){} }
async function saRefreshAll(){ await saLoad(); if(typeof _supplyRefreshCurrentLevel==='function'){ try{ await _supplyRefreshCurrentLevel(); }catch(e){} } }

async function saRemove(id,batch,num){
  if(_saBusy) return;
  const b=_saData.find(x=>x.batch===batch);
  if(!(await bbConfirm('إرجاع القنينة '+num+' إلى الرصيد وإخراجها من هذا التجهيز؟'))) { return; }
  _saBusy=true; load(true);
  try{ const{error}=await db.rpc('dispatch_remove_bottle',{p_id:id}); if(error) throw error;
    await saAudit('remove_bottle',{bottle:num,hospital:b?.hospital,patient:b?.patient,book_no:b?.book_no},id);
    toast('✅ رجعت القنينة '+num+' للرصيد','success'); await saRefreshAll();
  }catch(e){ toast('⛔ '+(e.message||e),'error',7000); } finally{ _saBusy=false; load(false); }
}
function saLocalGuard(batch){ if(String(batch).startsWith('local-')){ toast('⏳ هذا التجهيز لم يُرسل للسيرفر بعد — يمكن تعديله أو إلغاؤه بعد المزامنة','warning',6000); return true; } return false; }
async function saCancel(batch){
  if(saLocalGuard(batch)) return;
  if(_saBusy) return;
  const b=_saData.find(x=>x.batch===batch); if(!b) return;
  if(!(await bbConfirm('إلغاء عملية التجهيز كاملة؟\n'+(_saTab==='hospital'?b.hospital+' — كتاب '+b.book_no:b.patient)+'\nترجع '+b.count+' قنينة إلى الرصيد.'))) return;
  _saBusy=true; load(true);
  try{ const{error}=await db.rpc('dispatch_cancel',{p_batch:batch}); if(error) throw error;
    await saAudit('cancel_batch',{count:b.count,hospital:b.hospital,patient:b.patient,book_no:b.book_no,bottles:(b.bottles||[]).map(x=>x.num)},b.bottles?.[0]?.id);
    toast('✅ أُلغي التجهيز ورجعت '+b.count+' قنينة للرصيد','success'); await saRefreshAll();
  }catch(e){ toast('⛔ '+(e.message||e),'error',7000); } finally{ _saBusy=false; load(false); }
}

function saEdit(batch){
  if(saLocalGuard(batch)) return;
  const b=_saData.find(x=>x.batch===batch); if(!b) return; const h=b.kind==='hospital';
  window._saRm=new Set(); let m=G('supplyArchEdit'); if(m) m.remove();
  m=document.createElement('div'); m.className='overlay'; m.id='supplyArchEdit'; m.style.zIndex=9100;
  m.innerHTML=`<div class="modal" style="width:min(560px,96vw)"><div class="modal-title"><i class="ti ti-edit"></i> تعديل التجهيز (${b.count} قنينة)</div><div class="modal-body">
    <input type="hidden" id="sae-batch" value="${b.batch}">
    <div class="fgrp"><label>اسم المستشفى *</label><input type="text" id="sae-hosp" list="sa-hosp-dl" value="${saEsc(b.hospital||'')}"></div>
    ${h?`<div class="fgrp"><label>رقم الكتاب *</label><input type="text" id="sae-book" value="${saEsc(b.book_no||'')}"></div>
         <div class="fgrp"><label>تاريخ الكتاب *</label><input type="date" id="sae-bdate" value="${b.book_date||''}"></div>`
       :`<div class="fgrp"><label>اسم المريض *</label><input type="text" id="sae-pat" value="${saEsc(b.patient||'')}"></div>
         <div class="fgrp"><label>نوع التعويض *</label>${saCompSelect('sae-comp',b.comp||'')}</div>
         <div class="fgrp"><label>ملاحظة</label><input type="text" id="sae-note" value="${saEsc(b.note||'')}"></div>`}
    <div class="fgrp"><label>تاريخ التجهيز</label><input type="date" id="sae-date" value="${b.date||''}"></div>
    ${saeBottlesBlock(b.bottles,'')}
    <div style="font-size:13px;color:#6B7280">لإضافة قناني لعملية باي هاند: جهّز القناني الجديدة من شاشة «تجهيز by hand» بنفس المريض.</div>
  </div><div class="modal-foot"><button class="btn" onclick="G('supplyArchEdit').remove()">إلغاء</button><button class="btn btn-p" onclick="saEditSave()"><i class="ti ti-check"></i> حفظ</button></div></div>`;
  document.body.appendChild(m); m.classList.add('on');
}
async function saEditSave(){
  if(_saBusy) return;
  const batch=G('sae-batch').value, b=_saData.find(x=>x.batch===batch), h=b.kind==='hospital';
  const v=id=>G(id)?G(id).value.trim():'';
  if(!v('sae-hosp')){ toast('اسم المستشفى مطلوب','error'); return; }
  if(h && (!v('sae-book')||!v('sae-bdate'))){ toast('رقم الكتاب وتاريخه مطلوبان','error'); return; }
  if(!h && (!v('sae-pat')||!saCompVal('sae-comp'))){ toast('اسم المريض ونوع التعويض مطلوبان','error'); return; }
  const args={p_batch:batch,p_hospital:v('sae-hosp'),p_patient:h?null:v('sae-pat'),p_comp:h?null:saCompVal('sae-comp'),p_note:h?null:v('sae-note'),p_book:h?v('sae-book'):null,p_bdate:h?v('sae-bdate'):null,p_date:v('sae-date')||null};
  const rmIds=[...(window._saRm||[])];
  if(rmIds.length && rmIds.length>=(b.bottles||[]).length){ toast('لا يمكن إخراج كل القناني — استعمل «إلغاء» التجهيز بدلاً من ذلك','error',7000); return; }
  if(rmIds.length){
    const nums=rmIds.map(id=>((b.bottles||[]).find(x=>x.id===id)||{}).num).filter(x=>x!=null);
    if(!(await bbConfirm('إخراج '+rmIds.length+' قنينة ('+nums.join('، ')+') من هذا التجهيز وإرجاعها إلى الرصيد؟'))) return;
  }
  _saBusy=true; load(true);
  try{
    if(rmIds.length){
      const r=await saeApplyRemovals(b.bottles,{hospital:b.hospital,patient:b.patient});
      if(r.err){ toast('⛔ أُرجعت '+r.done+' من '+r.total+' قنينة ثم توقف: '+(r.err.message||r.err)+' — لم تُحفظ بقية التعديلات','error',9000); await saRefreshAll(); return; }
    }
    const{error}=await db.rpc('dispatch_update',args); if(error) throw error;
    await saAudit('edit_batch',{before:{hospital:b.hospital,patient:b.patient,book_no:b.book_no,book_date:b.book_date,comp:b.comp,date:b.date},after:args},b.bottles?.[0]?.id);
    G('supplyArchEdit').remove(); toast('✅ تم حفظ التعديل'+(rmIds.length?' — رجعت '+rmIds.length+' قنينة للرصيد':''),'success'); await saRefreshAll();
  }catch(e){ toast('⛔ '+(e.message||e),'error',7000); await saRefreshAll(); } finally{ _saBusy=false; load(false); }
}

// ---------- الإحصائيات ----------
function saAgg(rows,filter){
  const f=rows.filter(filter), bt={}, tot={n:0};
  f.forEach(r=>{ const k=bbBt(r.bt,r.ct); (bt[r.ct]=bt[r.ct]||{}); bt[r.ct][k]=(bt[r.ct][k]||0)+r.n; tot.n+=r.n; });
  return {map:bt,total:tot.n};
}
// جدولان منفصلان: «الدم» (كامل/مفلتر/مضغوط بالفصيلة مع الإشارة) و«مكونات الدم» (بلازما/كرايو/صفيحات بالفصيلة بدون إشارة)
const SA_BLOOD_CT=['دم كامل','دم مفلتر','دم مضغوط'], SA_COMP_CT=['بلازما','بروتين بارد','صفائح دموية'];
function saMatrix(rows,filter,mode){
  const a=saAgg(rows,filter), blood=mode!=='comp';
  const cts=(blood?SA_BLOOD_CT:SA_COMP_CT).filter(c=>a.map[c]);
  const cols=blood?SA_BT:PLASMA_ABO;
  const heads=['المكوّن',...cols,'المجموع'];
  const trs=cts.map(c=>{ const m=a.map[c]; return [saLbl(c),...cols.map(b=>m[b]||0),Object.values(m).reduce((s,x)=>s+x,0)]; });
  if(trs.length){ const w=heads.length-2; trs.push(['المجموع',...Array.from({length:w},(_,i)=>trs.reduce((s,r)=>s+r[i+1],0)),trs.reduce((s,r)=>s+r[heads.length-1],0)]); }
  return {heads,rows:trs};
}
const SA_MODES=[['blood','الدم (حسب الفصيلة)'],['comp','مكونات الدم (حسب الفصيلة)']];
function saBuildStats(){
  const S=_saStats||{rows:[],batches:[]}, R=S.rows, B=S.batches;
  const sum=(arr,f)=>arr.filter(f).reduce((s,x)=>s+x.n,0);
  const hosps=[...new Set(R.map(r=>r.hospital))].sort((a,b)=>a.localeCompare(b,'ar'));
  const out={cards:[],sections:[]};
  const tH=sum(R,r=>r.kind==='hospital'), tD=sum(R,r=>r.kind==='hand');
  out.cards=[['إجمالي القناني المجهّزة',tH+tD],['تجهيز مستشفيات (قنينة)',tH],['تجهيز باي هاند (قنينة)',tD]];
  if(_saBookRecs.length){ out.cards.push(['تجهيز بكتاب (قيد فقط)',_saBookRecs.length]);
    const bk={}; _saBookRecs.forEach(r=>{ const k=(r.comp&&r.comp!=='تجهيز بكتاب')?r.comp.replace(/^أخرى — .*/,'أخرى'):'بدون تحديد'; bk[k]=(bk[k]||0)+1; });
    Object.entries(bk).forEach(([k,v])=>out.cards.push(['بكتاب — '+k,v])); }
  const eq=k=>_saExt.filter(r=>r.kind===k).reduce((s,r)=>s+(+r.qty||0),0);
  if(_saExt.length) out.cards.push(['رصيد خارجي: مستشفيات',eq('hospital')],['رصيد خارجي: باي هاند',eq('hand')],['رصيد خارجي: إتلاف',eq('destroy')]);
  // 1) جدول المستشفيات
  out.sections.push({title:'المجهَّز لكل مستشفى',headers:['المستشفى','مستشفيات (قنينة)','باي هاند (قنينة)','المجموع'],
    rows:hosps.map(h=>{ const a=sum(R,r=>r.hospital===h&&r.kind==='hospital'), d=sum(R,r=>r.hospital===h&&r.kind==='hand'); return [h,a,d,a+d]; })
      .concat(hosps.length?[['المجموع',tH,tD,tH+tD]]:[])});
  // 2) مصفوفات الإجمالي
  [['كل التجهيز',()=>true],['تجهيز المستشفيات',r=>r.kind==='hospital'],['تجهيز الباي هاند',r=>r.kind==='hand']].forEach(([t,f])=>{
    SA_MODES.forEach(([md,ml])=>{ const m=saMatrix(R,f,md); if(m.rows.length) out.sections.push({title:t+' — '+ml,headers:m.heads,rows:m.rows}); });
  });
  // 3) تفصيل كل مستشفى
  hosps.forEach(h=>{
    [['hospital','عن طريق كتاب'],['hand','عن طريق باي هاند']].forEach(([k,l])=>{
      SA_MODES.forEach(([md,ml])=>{ const m=saMatrix(R,r=>r.hospital===h&&r.kind===k,md); if(m.rows.length) out.sections.push({title:h+' — '+l+' — '+ml,headers:m.heads,rows:m.rows,detail:true}); });
    });
  });
  // 3.5) كتب المستشفيات (تظهر كلها، وعند البحث برقم الكتاب أو المستشفى تُفلتر)
  const q=(G('sa-q')?.value||'').trim().toLowerCase();
  let books=saBooks(_saBooksRaw); if(q) books=books.filter(g=>String(g.book_no).toLowerCase().includes(q)||String(g.hospital).toLowerCase().includes(q));
  const bs={title:q?'نتيجة البحث: '+q+' ('+books.length+' كتاب)':'كتب المستشفيات (حسب تاريخ الكتاب)',headers:['المستشفى','رقم الكتاب','تاريخ الكتاب','عدد القناني','تفاصيل التجهيز (المكوّن: العدد (الفصائل) — الأرقام)'],
    rows:books.map(g=>[g.hospital,g.book_no,saD(g.book_date),g.count,saBookDetailsTxt(g)]),books:true};
  if(q) out.sections.unshift(bs); else out.sections.push(bs);
  if(_saBookRecs.length) out.sections.push({title:'تجهيز بكتاب — قيد فقط ('+_saBookRecs.length+')',headers:SA_BOOKREC_HEADS,rows:saBookRecsRows(_saBookRecs)});
  if(_saExt.length){
    const g={}; _saExt.forEach(r=>{ const k=(SA_EXT_KIND[r.kind]||r.kind)+'|'+(r.component_type||'—')+'|'+(r.blood_type||'—'); g[k]=(g[k]||0)+(+r.qty||0); });
    const rows=Object.entries(g).sort().map(([k,n])=>[...k.split('|'),n]); rows.push(['المجموع','','',rows.reduce((s,r)=>s+r[3],0)]);
    out.sections.push({title:'من الرصيد الخارجي — ملخص',headers:['النوع','المكوّن','الفصيلة','العدد'],rows});
    out.sections.push({title:'من الرصيد الخارجي — التفاصيل ('+_saExt.length+')',headers:SA_EXT_HEADS,rows:saExtRows(_saExt)});
  }
  // 4) شهري
  const months=[...new Set(R.map(r=>r.month))].sort().reverse();
  out.sections.push({title:'التجهيز حسب الشهر',headers:['الشهر','مستشفيات (قنينة)','باي هاند (قنينة)','المجموع'],
    rows:months.map(mo=>{ const a=sum(R,r=>r.month===mo&&r.kind==='hospital'), d=sum(R,r=>r.month===mo&&r.kind==='hand'); const [y,m]=mo.split('-'); return [m+'/'+y,a,d,a+d]; })});
  return out;
}
function saTable(s){ if(s.books&&!s.rows.length) return '<div class="empty"><p>لا توجد كتب مطابقة</p></div>'; return `<div class="sa-sc"><table class="sa-t"><thead><tr>${s.headers.map(h=>`<th>${saX(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((r,i)=>`<tr${i===s.rows.length-1&&/^المجموع/.test(r[0])?' style="font-weight:800;background:#FFF1F2"':''}>${r.map((c,j)=>`<td${j===0?' style="font-weight:700"':''}>${saX(c)}</td>`).join('')}</tr>`).join('')}</tbody></table></div>`; }
function saRenderStats(){
  const st=saBuildStats();
  if(!_saStats || (!_saStats.rows.length && !_saBookRecs.length && !_saExt.length)){ G('sa-body').innerHTML='<div class="empty"><i class="ti ti-chart-bar"></i><p>لا توجد عمليات تجهيز ضمن هذه الفترة</p></div>'; return; }
  const main=st.sections.filter(s=>!s.detail), det=st.sections.filter(s=>s.detail);
  G('sa-body').innerHTML=`<div class="sa-cards">${st.cards.map(c=>`<div class="sa-card"><b>${c[1]}</b>${saEsc(c[0])}</div>`).join('')}</div>`
    + main.map(s=>`<h4>${saEsc(s.title)}</h4>${saTable(s)}`).join('')
    + (det.length?`<h4>تفصيل كل مستشفى (الفصيلة × المكوّن)</h4>`+det.map(s=>`<details style="margin-bottom:6px"><summary style="cursor:pointer;font-weight:800;padding:6px 0">${saEsc(s.title)} — ${s.rows[s.rows.length-1].slice(-1)[0]} قنينة</summary>${saTable(s)}</details>`).join(''):'');
}

// ---------- التصدير ----------
function saPeriod(){ const f=G('sa-from').value,t=G('sa-to').value; return f||t ? 'الفترة: '+(f?bbDmy(f):'البداية')+' ← '+(t?bbDmy(t):'اليوم') : 'كل الفترات'; }
function saSections(){
  if(_saTab==='stats'){ const st=saBuildStats(); return {title:'إحصائيات التجهيز', cards:st.cards, sections:st.sections}; }
  if(_saTab==='hospital'){
    let books=saBooks(_saData); if(_saHosp) books=books.filter(g=>g.hospital===_saHosp);
    return {title:'أرشيف تجهيز المستشفيات'+(_saHosp?' — '+_saHosp:''), cards:[['عدد الكتب',books.length],['عدد القناني',books.reduce((s,g)=>s+g.count,0)]],
      sections:[{title:'',headers:['#','المستشفى','تاريخ الكتاب','رقم الكتاب','عدد القناني','التفاصيل (المكوّن: العدد (الفصائل) — الأرقام)'],rows:books.map((g,i)=>[i+1,g.hospital,saD(g.book_date),g.book_no,g.count,saBookDetailsTxt(g)])}].concat(saExtList().length?[{title:'من الرصيد الخارجي',headers:SA_EXT_HEADS,rows:saExtRows(saExtList())}]:[])};
  }
  return {title:'أرشيف التجهيز (باي هاند)', cards:[['عدد العمليات',_saData.length],['عدد القناني',_saData.reduce((s,b)=>s+b.count,0)]],
    sections:[{title:'',headers:['#','تاريخ التجهيز','اسم المريض','المستشفى','نوع التعويض','عدد القناني','أرقام القناني (الفصيلة · المكوّن)'],
      rows:_saData.map((b,i)=>[i+1,saD(b.date),b.patient||'—',b.hospital||'—',(b.comp||'')+(b.note?': '+b.note:''),b.count,saBottlesTxt(b)])}]
      .concat(_saBookRecs.length?[{title:'تجهيز بكتاب — قيد فقط',headers:SA_BOOKREC_HEADS,rows:saBookRecsRows(_saBookRecs)}]:[]).concat(saExtList().length?[{title:'من الرصيد الخارجي',headers:SA_EXT_HEADS,rows:saExtRows(saExtList())}]:[])};
}
function saExport(fmt){
  if(_saTab==='stats' ? !(_saStats&&(_saStats.rows.length||_saBookRecs.length||_saExt.length)) : !(_saData.length || saExtList().length || (_saTab==='hand'&&_saBookRecs.length))){ toast('لا توجد بيانات للتصدير','error'); return; }
  const d=saSections(), now=bbDmyTime(new Date()), period=saPeriod();
  if(fmt==='xls'){
    const tbl=s=>`<table border="1" style="border-collapse:collapse;margin-bottom:14px"><tr><th colspan="${s.headers.length}" style="background:#F3F4F6">${saEsc(s.title)}</th></tr><tr style="background:#BE123C;color:#fff;font-weight:bold">${s.headers.map(h=>`<th>${saEsc(h)}</th>`).join('')}</tr>${s.rows.map(r=>'<tr>'+r.map(c=>`<td>${saEsc(c)}</td>`).join('')+'</tr>').join('')}</table>`;
    const html=`<html dir="rtl"><head><meta charset="UTF-8"></head><body><h2>مصرف الدم — واسط</h2><h3>${saEsc(d.title)}</h3><p>${saEsc(period)} | ${now}</p>
      <table border="1"><tr>${d.cards.map(c=>`<th>${saEsc(c[0])}</th>`).join('')}</tr><tr>${d.cards.map(c=>`<td>${c[1]}</td>`).join('')}</tr></table><br>${d.sections.map(tbl).join('')}</body></html>`;
    const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+html],{type:'application/vnd.ms-excel;charset=utf-8'}));
    a.download=d.title.replace(/[\\/:*?"<>|]/g,'')+'_'+bbToday()+'.xls'; a.click(); toast('✅ تم تصدير Excel','success',3000); return;
  }
  const tbl=s=>`${s.title?`<h3>${saEsc(s.title)}</h3>`:''}<table><thead><tr>${s.headers.map(h=>`<th>${saX(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((r,i)=>`<tr${/^المجموع/.test(r[0]||'')?' class="tot"':''}>${r.map((c,j)=>`<td${j===r.length-1&&_saTab!=='stats'?' class="bl"':''}>${saX(c)}</td>`).join('')}</tr>`).join('')}</tbody></table>`;
  printHtmlDocument(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>${saEsc(d.title)}</title><style>
    @page{size:A4 ${_saTab==='stats'?'portrait':'landscape'};margin:12mm}
    *{box-sizing:border-box} body{font-family:Arial,Tahoma,sans-serif;color:#111;margin:0;font-size:12px}
    .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #BE123C;padding-bottom:8px;margin-bottom:12px}
    .hd .o{font-size:13px;color:#555} .hd h1{margin:0;color:#BE123C;font-size:22px} .hd .m{font-size:12px;color:#555;text-align:left}
    .cards{display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px}.c{flex:1;min-width:110px;border:1px solid #ddd;border-radius:8px;padding:8px;text-align:center}.c b{display:block;font-size:20px;color:#BE123C}
    h3{margin:14px 0 6px;font-size:14px;color:#BE123C;border-right:4px solid #BE123C;padding-right:8px;page-break-after:avoid}
    table{width:100%;border-collapse:collapse;margin-bottom:6px;page-break-inside:auto} tr{page-break-inside:avoid}
    th,td{unicode-bidi:plaintext;overflow-wrap:anywhere;border:1px solid #cfcfcf;padding:5px 6px;text-align:center} th{background:#BE123C;color:#fff} tbody tr:nth-child(even){background:#f8f8f8}
    tr.tot td{font-weight:bold;background:#FFE4E6} td.bl{text-align:right;font-size:11px;line-height:1.5}
    .ft{margin-top:14px;border-top:1px solid #ccc;padding-top:6px;color:#777;font-size:11px;display:flex;justify-content:space-between}
  </style></head><body>
    <div class="hd"><div><div class="o">مصرف الدم الرئيسي — واسط</div><h1>${saEsc(d.title)}</h1></div><div class="m">${saEsc(period)}<br>تاريخ الطباعة: ${now}</div></div>
    <div class="cards">${d.cards.map(c=>`<div class="c"><b>${c[1]}</b>${saEsc(c[0])}</div>`).join('')}</div>
    ${d.sections.flatMap(x=>bbPrintSplit(x)).map(tbl).join('')}
    <div class="ft"><span>تطبيق كرار</span><span>${saEsc(UPROF?.full_name||'')}</span></div>
    <script>setTimeout(function(){window.print()},500)<\/script></body></html>`);
}


// ================================================================
// أرشيف الاسترجاع: يُقرأ من سجل التدقيق (supply_return = العملية، supply_return_edit = تعديل عليها؛ آخر تعديل يغلب).
// التعديل (المستشفى/المصدر/الملاحظات) يُحفظ كسجل جديد بدون المساس بسجل العملية الأصلي ولا بأرصدة القناني.
// ================================================================
const saRetLocalDay = iso => { try{ return _bbYmd(new Date(iso)); }catch(e){ return String(iso||'').slice(0,10); } };
async function saLoadReturns(from,to,q){
  const{data,error}=await db.from('audit_log').select('id,created_at,user_name,table_name,new_values').in('table_name',['supply_return','supply_return_edit']).order('created_at',{ascending:false}).limit(2000);
  if(error) throw error;
  if(data && data._cached) throw new Error('لا يوجد اتصال — الأرشيف يُقرأ من الخادم');
  const rows=(data||[]).slice().reverse();                 // من الأقدم للأحدث ليُطبَّق التعديل بترتيبه
  const ops=new Map();
  rows.forEach(r=>{ const v=r.new_values||{};
    if(r.table_name==='supply_return'){ const rid=v.rid||('a'+r.id); ops.set(rid,{rid,auditId:r.id,created:r.created_at,date:saRetLocalDay(r.created_at),by:r.user_name,hospital:v.hospital||null,source:v.source||'hospital',notes:v.notes||'',bottles:v.bottles||[],edits:0,orig:{hospital:v.hospital||null,source:v.source||'hospital',notes:v.notes||''}}); }
    else { const o=ops.get(v.rid); if(o){ if('hospital' in v) o.hospital=v.hospital||null; if(v.source) o.source=v.source; if('notes' in v) o.notes=v.notes||''; o.edits++; o.lastEditBy=r.user_name; o.lastEditAt=r.created_at; } } });
  let list=[...ops.values()].sort((a,b)=>String(b.created).localeCompare(String(a.created)));
  if(from) list=list.filter(o=>o.date>=from); if(to) list=list.filter(o=>o.date<=to);
  if(q){ const t=q.toLowerCase(); list=list.filter(o=>(o.hospital||'').toLowerCase().includes(t)||(o.notes||'').toLowerCase().includes(t)||(o.source==='patient'&&'مريض مباشر'.includes(t))||o.bottles.some(b=>String(b.num).includes(t))); }
  return list;
}
const saRetSrc = o => o.source==='patient' ? 'المريض / المتبرع (استرجاع مباشر)' : (o.hospital||'—');
function saRenderReturns(){
  const body=G('sa-body'), list=_saRet;
  if(!list.length){ body.innerHTML='<div class="empty"><i class="ti ti-arrow-back-up"></i><p>لا توجد عمليات استرجاع'+(G('sa-q').value||G('sa-from').value||G('sa-to').value?' مطابقة للفلتر':' محفوظة')+'</p></div>'; return; }
  const tot=list.reduce((n,o)=>n+(o.bottles||[]).length,0);
  const can=UPROF?.role==='admin'||hasPermission('supply'), vo=typeof bbViewOnly==='function'&&bbViewOnly();
  body.innerHTML=`<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:4px"><span class="sa2-b n">${list.length} عملية</span><span class="sa2-b g">${tot} قنينة</span></div>`
    +saDays(list,o=>o.date,o=>{
      const i=list.indexOf(o), open=_saOpen.has('ret:'+o.rid);
      return `<div class="sa2-card${open?' open':''}"><div class="sa2-head" onclick="saRetToggle('${o.rid}')"><div class="sa2-ic">↩️</div>
        <div><div class="sa2-t">${saEsc(saRetSrc(o))}</div><div class="sa2-s"><span>👤 ${saEsc(o.by||'—')}</span>${o.edits?'<span class="sa2-b o">عُدِّلت '+o.edits+' مرة</span>':''}</div>
          <div class="sa2-badges"><span class="sa2-b n">${o.bottles.length} قنينة</span>${o.bottles.some(b=>b.kind==='new')?'<span class="sa2-b o">فيها قناني جديدة</span>':''}</div>
          ${o.notes?'<div style="margin-top:6px;color:#92400E;font-size:13.5px;overflow-wrap:anywhere">📝 '+saEsc(o.notes)+'</div>':''}</div>
        <div class="sa2-act" onclick="event.stopPropagation()">${can&&!vo?'<button class="btn" onclick="saRetEdit(\''+o.rid+'\')"><i class="ti ti-edit"></i> تعديل</button>':''}<i class="ti ti-chevron-down sa2-chev"></i></div></div>
        ${open?'<div class="sa2-body"><div class="sa2-chips">'+o.bottles.map(b=>'<span class="sa2-chip">'+saEsc(b.num)+(b.comp?' <small style="color:#6B7280;font-weight:700">'+saEsc(saLbl(b.comp))+'</small>':'')+(b.kind==='new'?' <small style="color:#B45309">جديدة</small>':(b.from?' <small style="color:#6B7280">من '+saEsc(b.from)+'</small>':''))+'</span>').join('')+'</div>'
          +(o.edits?'<div style="margin-top:8px;font-size:13px;color:#6B7280">آخر تعديل: '+saEsc(o.lastEditBy||'')+' — '+saEsc(bbDmyTime(o.lastEditAt))+'</div>':'')+'</div>':''}</div>`; });
}
function saRetToggle(rid){ const k='ret:'+rid; _saOpen.has(k)?_saOpen.delete(k):_saOpen.add(k); saRenderReturns(); }
function saRetEdit(rid){
  const o=_saRet.find(x=>x.rid===rid); if(!o) return;
  saModal('تعديل عملية استرجاع ('+o.bottles.length+' قنينة)',
    `<div class="fgrp"><label>المصدر</label><select id="sre-src" onchange="G('sre-hosp').disabled=this.value==='patient'"><option value="hospital"${o.source!=='patient'?' selected':''}>مستشفى</option><option value="patient"${o.source==='patient'?' selected':''}>المريض / المتبرع (استرجاع مباشر)</option></select></div>
     ${saHospIn('sre-hosp',o.source==='patient'?'':o.hospital)}
     <div class="fgrp"><label>ملاحظات</label><textarea id="sre-notes" rows="3" style="width:100%;font-family:inherit;font-size:16px">${saEsc(o.notes||'')}</textarea></div>
     <div style="font-size:12.5px;color:#6B7280">التعديل يخص سجل الاسترجاع فقط. أرقام القناني ورصيدها لا تتغير؛ لتصحيح قنينة استخدم الأرشيف أو أدوات المخزون.</div>`,
  async()=>{
    if(_saBusy) return; const src=G('sre-src').value, h=(G('sre-hosp').value||'').trim(), notes=(G('sre-notes').value||'').trim();
    if(src!=='patient' && !h){ toast('اكتب اسم المستشفى','error'); return; }
    const hosp=src==='patient'?null:h;
    if(hosp===(o.source==='patient'?null:o.hospital) && src===o.source && notes===(o.notes||'')){ G('supplyArchEdit').remove(); return; }
    _saBusy=true; load(true);
    try{ const{error}=await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'supply_return_edit',record_id:null,
          new_values:{rid:o.rid,hospital:hosp,source:src,notes:notes||null,before:{hospital:o.hospital,source:o.source,notes:o.notes||null}}});
      if(error) throw error;
      G('supplyArchEdit').remove(); toast('✅ تم حفظ التعديل','success'); await saLoad();
    }catch(e){ toast('⛔ '+(e.message||e),'error',7000); } finally{ _saBusy=false; load(false); }
  });
}
