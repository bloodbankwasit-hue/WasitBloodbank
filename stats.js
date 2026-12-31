// ================================================================
// STATISTICS
// ================================================================
// ── "المتبرعون الذين مرّوا على المصرف" — computed from the data (not a stored counter, so it can
// never drift with deletions / offline entries). Unit = visit: one registered donation attempt.
//   بالمصرف  : every reception registration (donor_id set), counted once per donor+bottle+date
//              (separated components and trima's two outputs share that key). INCLUDES donors
//              rejected medically after registering (exit_reason='medical_reject'); EXCLUDES
//              donors who simply withdrew without a draw (exit_reason='withdrawn') and rows an
//              admin deleted. A bottle that was damaged and later finalized (soft-deleted) still counts.
//   بالحملات : campaign numbers that were drawn or damaged during the draw ('reserved' = nobody came,
//              not counted) + old-style registrations whose bottle type starts with "حملة".
async function _stFetchAll(build){
  // صفحات متوازية (4 بالموجة) بدل التسلسل؛ الترتيب محفوظ لأن الاستعلامات مرتّبة بـ id
  const ps=1000, W=4; let all=[], from=0;
  for(;;){
    const pages=await Promise.all(Array.from({length:W},(_,k)=>build().range(from+k*ps,from+(k+1)*ps-1)));
    let short=false;
    for(const r of pages){
      if(r.error) throw r.error;
      const d=r.data||[]; all=all.concat(d);
      if(d.length<ps){ short=true; break; }
    }
    if(short) break;
    from+=W*ps;
  }
  return all;
}
function visitorsFromRows(rows){
  const seen=new Set(), legacySeen=new Set(), persons=new Set();
  let bank=0, med=0, legacyCamp=0;
  rows.forEach(r=>{
    const withdrawn=r.exit_reason==='withdrawn';
    const counted=!withdrawn && (!r.is_deleted || r.status==='damaged' || r.exit_reason==='medical_reject');
    if(!counted) return;
    const key=r.donor_id+'|'+(r.bottle_number??r.id)+'|'+r.donation_date;
    const legacy=String(r.bottle_type||'').startsWith('حملة');
    const set=legacy?legacySeen:seen;
    if(set.has(key)) return;
    set.add(key);
    if(legacy){ legacyCamp++; return; }
    bank++; persons.add(r.donor_id);
    if(r.exit_reason==='medical_reject') med++;
  });
  return {bank, persons:persons.size, med, legacyCamp};
}
async function computeVisitors(f,t){
  let missingCol=false, rows;
  const base=(cols)=>()=>db.from('blood_donations').select(cols)
    .not('donor_id','is',null).gte('donation_date',f).lte('donation_date',t).order('id');
  try{ rows=await _stFetchAll(base('id,donor_id,bottle_number,bottle_type,donation_date,status,is_deleted,exit_reason')); }
  catch(e){   // exit_reason column not created yet — still produce the numbers (without medical rejects)
    missingCol=true;
    rows=await _stFetchAll(base('id,donor_id,bottle_number,bottle_type,donation_date,status,is_deleted'));
  }
  const v=visitorsFromRows(rows);
  const camps=await _stFetchAll(()=>db.from('campaigns').select('id').gte('campaign_date',f).lte('campaign_date',t).order('id'));
  const ids=camps.map(c=>c.id); let drawn=0, damaged=0;
  const parts=[]; for(let i=0;i<ids.length;i+=50) parts.push(ids.slice(i,i+50));
  for(let i=0;i<parts.length;i+=3){
    const res=await Promise.all(parts.slice(i,i+3).map(part=>_stFetchAll(()=>db.from('campaign_slots').select('id,status').in('campaign_id',part).in('status',['drawn','damaged']).order('id'))));
    res.forEach(sl=>sl.forEach(s=>{ if(s.status==='drawn') drawn++; else damaged++; }));
  }
  const campaigns=drawn+damaged+v.legacyCamp;
  return {bank:v.bank, persons:v.persons, med:v.med, drawn, damaged, legacyCamp:v.legacyCamp, campaigns, total:v.bank+campaigns, missingCol};
}

// ================================================================
// صفحة الإحصائيات والتقارير (موحّدة): فترة واحدة + اختيار الأقسام → تقرير واحد بنفس أرقام كل قسم.
// تستعمل نفس محرّك الأقسام (home-stats.js) فلا يختلف رقم الشاشة عن رقم التقرير. «عام» = أرقام المصرف الكلية.
// ================================================================
let _rpKind='day', _rpAnchor=null, _rpFrom='', _rpTo='', _rpSel=null, _rpMulti=false, _rpData=null, _rpRng=null, _rpTok=0;
const _RP_KINDS=[['day','يومي'],['week','أسبوعي'],['month','شهري'],['half','نصف سنوي'],['year','سنوي'],['custom','مخصص']];

// جمع أرقام «عام» لفترة (طلب واحد من الخادم إن توفرت stats_report، وإلا الطريقة المحلية الكاملة)
async function stGather(f,t){
  const byTyp={}, byBot={}, byBld={}, byGen={ذكر:0,أنثى:0}, byCompIn={}, byCompOut={};
  let vis=null, totalDonations=0, anyRows=false, R=null;
  if(!window._srMissing){
    try{
      const r=await db.rpc('stats_report',{p_from:f,p_to:t});
      if(r.error) throw r.error;
      if(r._cached) throw new Error('cached');
      R=r.data;
    }catch(e){
      if(/stats_report|PGRST202|42883|could not find/i.test((e.code||'')+' '+(e.message||''))) window._srMissing=true;
      R=null;
    }
  }
  if(R){
    const put=(o,arr)=>(arr||[]).forEach(x=>{ if(x.k!==null&&x.k!==undefined&&x.k!=='') o[x.k]=(o[x.k]||0)+(+x.n||0); });
    put(byTyp,R.byTyp); put(byBot,R.byBot); put(byBld,R.byBld); put(byGen,R.byGen); put(byCompIn,R.byCompIn); put(byCompOut,R.byCompOut);
    totalDonations=+R.total||0; anyRows=+R.rows>0;
    const v=R.vis||{}, drawn=+v.drawn||0, damaged=+v.damaged||0, legacyCamp=+v.legacyCamp||0, bank=+v.bank||0, campaigns=drawn+damaged+legacyCamp;
    vis={bank, persons:+v.persons||0, med:+v.med||0, drawn, damaged, legacyCamp, campaigns, total:bank+campaigns, missingCol:false};
  } else {
    const [v,d,o]=await Promise.all([
      computeVisitors(f,t).catch(e=>{ console.log('visitors count failed:', e); return null; }),
      _stFetchAll(()=>db.from('blood_donations').select('donation_type,bottle_type,blood_type,serology_result,component_type,status,dispatch_date,donors(gender)')
        .gte('donation_date',f).lte('donation_date',t).eq('is_deleted',false).order('id')),
      _stFetchAll(()=>db.from('blood_donations').select('component_type').eq('status','dispatched').gte('dispatch_date',f).lte('dispatch_date',t).eq('is_deleted',false).order('id'))
    ]);
    vis=v; const data=d||[]; anyRows=data.length>0;
    data.forEach(r=>{
      if((r.component_type||'دم كامل')==='دم كامل'){
        byTyp[r.donation_type]=(byTyp[r.donation_type]||0)+1;
        byBot[r.bottle_type]=(byBot[r.bottle_type]||0)+1;
        if(r.blood_type) byBld[r.blood_type]=(byBld[r.blood_type]||0)+1;
        if(r.donors?.gender) byGen[r.donors.gender]=(byGen[r.donors.gender]||0)+1;
      }
      const ct=r.component_type||'دم كامل';
      if(r.status!=='separated') byCompIn[ct]=(byCompIn[ct]||0)+1;
    });
    (o||[]).forEach(r=>{ const ct=r.component_type||'دم كامل'; byCompOut[ct]=(byCompOut[ct]||0)+1; });
    totalDonations=data.filter(r=>(r.component_type||'دم كامل')==='دم كامل').length;
  }
  let opOut=0, opDes=0;
  try{ const orows=await _stFetchAll(()=>db.from('opening_dispatch').select('kind,component_type,qty').gte('dispatch_date',f).lte('dispatch_date',t).order('id'));
    orows.forEach(x=>{ const q=+x.qty||0; if(x.kind==='destroy'){ opDes+=q; return; } const ct=x.component_type||'دم كامل'; byCompOut[ct]=(byCompOut[ct]||0)+q; opOut+=q; }); }catch(e){}
  return {byTyp,byBot,byBld,byGen,byCompIn,byCompOut,total:totalDonations,anyRows,vis,opOut,opDes};
}
const _RP_BTS=['مفلتر','رباعي','رباعي SAG','ريفيوس','ثنائي','أحادي','تريما','حملة تبرع رباعي','حملة تبرع مفلتر'];
const _RP_GENERAL={perm:'stats', icon:'🏥', title:'عام — المصرف', load: async (r)=>{
  const g=await stGather(r.from,r.to), v=g.vis, srt=o=>Object.entries(o).sort((a,b)=>b[1]-a[1]);
  const tiles=[['إجمالي التبرعات',g.total]];
  if(v) tiles.push(['المتبرعون بالمصرف',v.bank],['أشخاص مختلفون',v.persons],['رُفضوا طبياً بعد التسجيل',v.med,'warn'],['المتبرعون بالحملات',v.campaigns],['المجموع الكلي للزيارات',v.total]);
  const comps=[...new Set([...Object.keys(g.byCompIn),...Object.keys(g.byCompOut)])];
  return {tiles, groups:[
    ['نوع التبرع',['طوعي','تعويضي'].map(k=>[k,g.byTyp[k]||0]).filter(x=>x[1])],
    ['الجنس',Object.entries(g.byGen).filter(x=>x[1])],
    ['نوع القنينة',_RP_BTS.concat(bbCbtNames()).filter(b=>g.byBot[b]).map(b=>[b,g.byBot[b]])],
    ['فصيلة الدم',srt(g.byBld)],
    ['دخول حسب المكوّن',comps.map(c=>[c,g.byCompIn[c]||0]).filter(x=>x[1])],
    ['خروج حسب المكوّن'+(g.opOut?' (يشمل '+fnum(g.opOut)+' من الرصيد الخارجي)':''),comps.map(c=>[c,g.byCompOut[c]||0]).filter(x=>x[1])]
  ]};
}};

function _rpBlocks(){
  const bl=hsVisibleBlocks().slice();
  if(UPROF?.role==='admin' || hasPermission('stats')) bl.unshift(_RP_GENERAL);
  return bl;
}
function _rpRange(){
  if(_rpKind==='custom') return {from:_rpFrom,to:_rpTo,open:!(_rpFrom&&_rpTo)};
  return hsRange(_rpKind,_rpAnchor);
}
async function stInit(){
  try{ await loadOneScript('home-stats.js'); }catch(e){ toast('تعذر تحميل محرّك الإحصائيات','error'); return; }
  if(!_rpAnchor) _rpAnchor=_hsYmd(new Date());
  const bl=_rpBlocks();
  if(!_rpSel) _rpSel=new Set(bl.length?[bl[0].perm]:[]);   // افتراضياً قسم واحد فقط
  stPageRender();
}
function stPageRender(){
  const box=G('stPage'); if(!box) return;
  const bl=_rpBlocks(), r=_rpRange();
  box.innerHTML=`<style>
    #stPage .rp-chip{padding:8px 14px;border:1.5px solid #E5E7EB;border-radius:10px;background:#fff;font-weight:800;cursor:pointer;font-size:15px;user-select:none}
    #stPage .rp-chip.on{background:#BE123C;color:#fff;border-color:#BE123C}
    #stPage .rp-k{padding:6px 12px;border-radius:20px;background:#F3F4F6;cursor:pointer;font-weight:700;font-size:14px}
    #stPage .rp-k.on{background:#FCE7F3;color:#9D174D}
    #stPage .rp-card{background:#fff;border:1px solid #EEF2F6;border-radius:14px;padding:14px;margin-bottom:14px}
    #stPage .rp-h{font-size:18px;font-weight:800;color:#BE123C;margin-bottom:8px}
    #stPage .rp-t{font-size:14px;font-weight:800;color:#475569;margin:10px 0 4px}
    .rp-w{overflow-x:auto;margin-bottom:6px}
    #stPage table{width:100%;border-collapse:collapse;font-size:15px;table-layout:auto}
    #stPage th{background:#BE123C;color:#fff;padding:8px 4px;text-align:center;vertical-align:middle;white-space:normal;line-height:1.35;font-size:14px}
    #stPage td{border:1px solid #E5E7EB;padding:8px 4px;text-align:center;vertical-align:middle;word-break:break-word}
    #stPage td.rp-lk{color:#BE123C;font-weight:800;cursor:pointer;text-decoration:underline}
    #stPage tbody tr:nth-child(even){background:#FAFAFA}
  </style>
  <div class="rp-card">
    <div style="font-weight:800;margin-bottom:6px">① الفترة <span style="font-weight:500;font-size:11px;color:#9CA3AF">(إصدار الإحصائيات 296 · المحرّك ${window.HS_VER||'قديم'})</span></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">${_RP_KINDS.map(([k,l])=>`<div class="rp-k ${k===_rpKind?'on':''}" onclick="stKind('${k}')">${l}</div>`).join('')}</div>
    <div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap">${_rpKind==='custom'
      ?`<div class="fgrp" style="margin:0"><label>من</label><input type="date" id="rp-from" value="${_rpFrom}" onchange="stCustom()"></div><div class="fgrp" style="margin:0"><label>إلى</label><input type="date" id="rp-to" value="${_rpTo}" onchange="stCustom()"></div>`
      :`<button class="btn" onclick="stMove(-1)">›</button><b style="min-width:180px;text-align:center">${r.from===r.to?fd(r.from):fd(r.from)+' ← '+fd(r.to)}</b><button class="btn" onclick="stMove(1)">‹</button>`}</div>
    <div style="font-weight:800;margin:14px 0 6px">② الأقسام في التقرير <span style="font-weight:600;font-size:13px;color:#757575">(اضغط على القسم لعرضه وحده)</span>
      <span style="margin-right:10px"><a href="javascript:stAll(true)" style="font-size:13px">الكل</a> · <a href="javascript:stMulti()" style="font-size:13px">${_rpMulti?'✓ ':''}تحديد عدة أقسام</a></span></div>
    <div style="display:flex;gap:6px;flex-wrap:wrap">${bl.map(b=>`<div class="rp-chip ${_rpSel.has(b.perm)?'on':''}" onclick="stToggle('${b.perm}')">${b.icon} ${b.title}</div>`).join('')}</div>
    <div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:14px">
      <button class="btn btn-p" onclick="stGenerate()"><i class="ti ti-chart-bar"></i> توليد التقرير</button>
      <button class="btn" onclick="stPrint()"><i class="ti ti-printer"></i> طباعة / PDF</button>
      <button class="btn" style="background:#166534;color:#fff;border:none" onclick="stExcel()"><i class="ti ti-table"></i> Excel</button>
    </div>
  </div>
  <div id="stRpt">${_rpData?'':'<div class="empty"><i class="ti ti-report"></i><p>اختر الفترة والأقسام ثم اضغط «توليد التقرير»</p></div>'}</div>`;
  if(_rpData) stShow();
}
function stKind(k){ _rpKind=k; _rpData=null; _rpAnchor=_hsYmd(new Date()); stPageRender(); }
function stMove(d){ _rpAnchor=hsShift(_rpKind,_rpAnchor,d); _rpData=null; stPageRender(); }
function stCustom(){ _rpFrom=G('rp-from').value; _rpTo=G('rp-to').value; if(_rpFrom&&_rpTo&&_rpFrom>_rpTo){ toast('تاريخ «من» أكبر من «إلى»','error'); return; } _rpData=null; }
// الضغط على قسم يختاره وحده (بقية الأقسام تُلغى). لتحديد عدة أقسام: «تحديد عدة أقسام» أو «الكل».
function stToggle(k){
  if(_rpMulti){ if(_rpSel.has(k)) _rpSel.delete(k); else _rpSel.add(k); }
  else _rpSel=new Set([k]);
  _rpData=null; stPageRender();
}
function stAll(on){ _rpMulti=on?true:_rpMulti; _rpSel=new Set(on?_rpBlocks().map(b=>b.perm):[]); _rpData=null; stPageRender(); }
function stMulti(){ _rpMulti=!_rpMulti; if(!_rpMulti && _rpSel.size>1){ _rpSel=new Set([[..._rpSel][0]]); } _rpData=null; stPageRender(); }

async function stGenerate(){
  const r=_rpRange(); if(r.open||!r.from||!r.to){ toast('حدد تاريخ البداية والنهاية','warning'); return; }
  const bl=_rpBlocks().filter(b=>_rpSel.has(b.perm));
  if(!bl.length){ toast('اختر قسماً واحداً على الأقل','warning'); return; }
  const tok=++_rpTok; const box=G('stRpt');
  box.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري توليد التقرير...</p></div>';
  window._hsSrc=window._hsSrc||[]; window._hsLists=[];
  const out=await Promise.all(bl.map(async b=>{ try{ return {b,res:await b.load(r)}; }catch(e){ return {b,err:e.message||String(e)}; } }));
  if(tok!==_rpTok) return;
  _rpData=out; _rpRng=r; stShow();
}
function _rpTbl(s,bt){ return `<div class="rp-t">${esc(s.title)}</div><div class="rp-w"><table><thead><tr>${s.headers.map(h=>`<th>${esc(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map((rw,ri)=>'<tr>'+rw.map((c,ci)=>{ const l=s.lists&&s.lists[ri]&&s.lists[ri][ci], has=typeof l==='function'||(Array.isArray(l)&&l.length), txt=esc(c==null?'':String(typeof c==='number'?fnum(c):c));
  if(has){ (window._hsLists=window._hsLists||[]).push({list:l,title:(bt||'')+' — '+s.title+': '+(rw[0]!==c?rw[0]+' / ':'')+s.headers[ci]}); return `<td class="rp-lk" onclick="hsOpenList(${window._hsLists.length-1})">${txt} ›</td>`; }
  return `<td>${txt}</td>`; }).join('')+'</tr>').join('')}</tbody></table></div>`; }
function stShow(){
  const r=_rpRng; const box=G('stRpt'); if(!box||!_rpData) return;
  window._hsLists=[];
  box.innerHTML=`<div style="color:#475569;margin-bottom:8px;font-weight:700">تقرير الفترة: ${fd(r.from)}${r.from===r.to?'':' ← '+fd(r.to)}</div>`
   +_rpData.map(({b,res,err})=>`<div class="rp-card"><div class="rp-h">${b.icon} ${esc(b.title)}</div>${err?`<div style="color:#B91C1C">تعذّر التحميل: ${esc(err)}</div>`:hsSections(res).map(x=>_rpTbl(x,b.title)).join('')}</div>`).join('');
}
function _rpNeed(){ if(!_rpData||!_rpData.length){ toast('ولّد التقرير أولاً','warning'); return false; } return true; }
function stPrint(){
  if(!_rpNeed()) return;
  const r=_rpRng, period=fd(r.from)+(r.from===r.to?'':' ← '+fd(r.to)), now=bbDmyTime(new Date()), E=x=>esc(x==null?'':String(x));
  const tbl=s=>`<h3>${E(s.title)}</h3><table><thead><tr>${s.headers.map(h=>`<th>${E(h)}</th>`).join('')}</tr></thead><tbody>${s.rows.map(rw=>'<tr>'+rw.map(c=>`<td>${E(typeof c==='number'?fnum(c):c)}</td>`).join('')+'</tr>').join('')}</tbody></table>`;
  const body=_rpData.map(({b,res,err})=>`<section><h2>${b.icon} ${E(b.title)}</h2>${err?'<p>تعذّر التحميل</p>':hsSections(res).flatMap(x=>bbPrintSplit(x)).map(tbl).join('')}</section>`).join('');
  printHtmlDocument(`<!doctype html><html dir="rtl" lang="ar"><head><meta charset="UTF-8"><title>تقرير إحصائي</title><style>
    @page{size:A4 portrait;margin:12mm} *{box-sizing:border-box} body{font-family:Arial,Tahoma,sans-serif;color:#111;margin:0;font-size:12px}
    .hd{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:3px solid #BE123C;padding-bottom:8px;margin-bottom:12px}
    .hd .o{font-size:13px;color:#555}.hd h1{margin:0;color:#BE123C;font-size:22px}.hd .m{font-size:12px;color:#555;text-align:left}
    section{page-break-inside:auto;margin-bottom:16px} h2{margin:12px 0 6px;font-size:17px;background:#BE123C;color:#fff;padding:5px 10px;border-radius:6px;page-break-after:avoid}
    h3{margin:10px 0 4px;font-size:13px;color:#BE123C;border-right:4px solid #BE123C;padding-right:8px;page-break-after:avoid}
    table{width:100%;border-collapse:collapse;margin-bottom:6px} tr{page-break-inside:avoid}
    th,td{unicode-bidi:plaintext;overflow-wrap:anywhere;border:1px solid #cfcfcf;padding:5px 6px;text-align:center} th{background:#F3F4F6;color:#111} tbody tr:nth-child(even){background:#f8f8f8}
    .ft{margin-top:14px;border-top:1px solid #ccc;padding-top:6px;color:#777;font-size:11px;display:flex;justify-content:space-between}
  </style></head><body>
    <div class="hd"><div><div class="o">شعبة مصرف الدم الرئيسي — واسط / دائرة صحة واسط / وزارة الصحة</div><h1>التقرير الإحصائي</h1></div><div class="m">الفترة: ${E(period)}<br>تاريخ الطباعة: ${now}</div></div>
    ${body}<div class="ft"><span>تطبيق كرار</span><span>${E(UPROF?.full_name||'')}</span></div>
    <script>setTimeout(function(){window.print()},500)<\/script></body></html>`);
}
function stExcel(){
  if(!_rpNeed()) return;
  const r=_rpRng, E=x=>esc(x==null?'':String(x));
  let rows='';
  _rpData.forEach(({b,res,err})=>{
    rows+=`<tr><td colspan="6" style="background:#BE123C;color:#fff;font-weight:bold;font-size:14px;padding:6px">${E(b.title)}</td></tr>`;
    if(err){ rows+=`<tr><td colspan="6">تعذّر التحميل</td></tr>`; return; }
    hsSections(res).forEach(s=>{
      rows+=`<tr><td colspan="6" style="background:#F3F4F6;font-weight:bold">${E(s.title)}</td></tr><tr>${s.headers.map(h=>`<td style="background:#FECDD3;font-weight:bold">${E(h)}</td>`).join('')}</tr>`
        +s.rows.map(rw=>'<tr>'+rw.map(c=>`<td>${E(c)}</td>`).join('')+'</tr>').join('');
    });
    rows+='<tr><td>&nbsp;</td></tr>';
  });
  const html=`<html dir="rtl"><head><meta charset="UTF-8"></head><body><table border="1"><tr><td colspan="6" style="font-weight:bold;font-size:15px">تقرير إحصائي — مصرف الدم الرئيسي واسط (${E(r.from)} إلى ${E(r.to)})</td></tr>${rows}</table></body></html>`;
  const a=document.createElement('a'); a.href=URL.createObjectURL(new Blob(['﻿'+html],{type:'application/vnd.ms-excel;charset=utf-8'}));
  a.download='تقرير_احصائي_'+r.from+'_'+r.to+'.xls'; a.click(); toast('✅ تم تصدير التقرير لإكسل','success',3500);
}
