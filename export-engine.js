// ================================================================
// محرّك التصدير المتقدم الموحّد (v292) — يستعمله كل زر «تصدير متقدم» في كل الأقسام.
// ما يضمنه:
//  • اختيار تاريخ العمل الصحيح لكل قسم (سحب / فحص / تصنيف / فصل ...) — يوم واحد أو مدى
//  • حدود اليوم بتوقيت الجهاز (نفس منهج إحصائيات الفصل): من 00:00 إلى 00:00 لليوم التالي، فلا يضيع آخر يوم ولا يتسرب يوم قبله
//  • جلب كامل على دفعات (1000) بترتيب ثابت (رقم + id) — لا سقف ولا نقص صامت — والعدد يُعرض قبل التصدير ويُطابَق بعده
//  • Excel حقيقي (.xlsx) بدون مكتبات: أرقام كأرقام، اتجاه يمين-يسار، رأس مثبّت وفلتر، وورقة ثانية بملخّص الفلاتر
//  • PDF عبر نافذة الطباعة (حفظ كـ PDF): أفقي، رأس الجدول يتكرر بكل صفحة، وملخّص الفلاتر أعلى التقرير
// الاستعمال: openAdvExport(cfg) — راجع التعريفات بالأقسام (virology.js, classification.js ...).
// cfg = {title, filename, table, select, baseFilters:[[col,op,val]], includeDeleted,
//        dates:[{key,label,col,type:'date'|'ts'}], filters:[...], nameField, orderBy, orderAsc,
//        headers:[...], rowMap(r), post(rows), notes}
// أنواع الفلاتر: {type:'multi',id,label,col,options:[v | [v,label]],apply?(q,sel)}
//                {type:'text',id,label,col}  {type:'range',id,label,col}  {type:'list',id,label,col}  {type:'select',id,label,options,apply(q,val)}
// ================================================================
(function(){
'use strict';
const PAGE = 1000;
let CFG = null, _cntT = null, _cntTok = 0;
const _G = id => document.getElementById(id);
const _esc = s => String(s==null?'':s).replace(/[&<>"]/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
const _dmy = v => (typeof bbDmy==='function' ? (bbDmy(v)||'—') : String(v||'—'));

// ---------- حدود التاريخ ----------
function ymdParts(s){ const m=/^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s||'')); return m ? [+m[1],+m[2],+m[3]] : null; }
function addDaysYmd(s,n){ const p=ymdParts(s); const d=new Date(p[0],p[1]-1,p[2]+n); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
// يطبّق فلتر التاريخ على الاستعلام q حسب نوع العمود
function applyDate(q, dateDef, from, to){
  if(!dateDef || (!from && !to)) return q;
  if(from && to && from>to){ const t=from; from=to; to=t; }
  if(dateDef.type==='ts'){
    if(from){ const p=ymdParts(from); q=q.gte(dateDef.col, new Date(p[0],p[1]-1,p[2],0,0,0,0).toISOString()); }
    if(to){ const p=ymdParts(addDaysYmd(to,1)); q=q.lt(dateDef.col, new Date(p[0],p[1]-1,p[2],0,0,0,0).toISOString()); }
  } else {
    if(from) q=q.gte(dateDef.col, from);
    if(to)   q=q.lte(dateDef.col, to);
  }
  return q;
}

// ---------- قراءة الفلاتر من الواجهة ----------
function readState(){
  const c=CFG, st={ dateKey:null, mode:'range', from:'', to:'', vals:{} };
  const dk=_G('bx-dk'); st.dateKey = dk ? dk.value : (c.dates&&c.dates[0]?c.dates[0].key:null);
  const md=document.querySelector('input[name="bx-mode"]:checked'); st.mode = md ? md.value : 'range';
  st.from = (_G('bx-from')||{}).value || '';
  st.to   = st.mode==='day' ? st.from : ((_G('bx-to')||{}).value || '');
  (c.filters||[]).forEach(f=>{
    if(f.type==='multi') st.vals[f.id]=[...document.querySelectorAll('#bx-f-'+f.id+' input:checked')].map(x=>x.value);
    else if(f.type==='range'){ st.vals[f.id]={a:((_G('bx-f-'+f.id+'-a')||{}).value||'').trim(), b:((_G('bx-f-'+f.id+'-b')||{}).value||'').trim()}; }
    else st.vals[f.id]=((_G('bx-f-'+f.id)||{}).value||'').trim();
  });
  return st;
}
function dateDefOf(st){ const c=CFG; return (c.dates||[]).find(d=>d.key===st.dateKey) || (c.dates||[])[0] || null; }

// يبني استعلاماً كاملاً (بدون ترتيب/مدى) من الحالة
function buildQuery(st, forCount){
  const c=CFG;
  const nameF=(c.filters||[]).find(f=>f.type==='text' && f.col && f.col.includes('.'));
  const nameVal = nameF ? (st.vals[nameF.id]||'') : '';
  let sel=c.select;
  if(nameVal && nameF.col.includes('.')){ const tbl=nameF.col.split('.')[0]; if(sel.includes(tbl+'(')) sel=sel.replace(tbl+'(', tbl+'!inner('); }
  let q = forCount ? db.from(c.table).select(sel,{count:'exact',head:true}) : db.from(c.table).select(sel);
  if(!c.includeDeleted) q=q.eq('is_deleted',false);
  (c.baseFilters||[]).forEach(([col,op,val])=>{ q = op==='or' ? q.or(val) : (op==='in' ? q.in(col,val) : (op==='not' ? q.not(col,val[0],val[1]) : q[op](col,val))); });
  q = applyDate(q, dateDefOf(st), st.from, st.to);
  // «أرقام قناني معينة» تتجاوز بقية الفلاتر عدا التاريخ (كما كان بالتصدير القديم)
  const listF=(c.filters||[]).find(f=>f.type==='list');
  const listNums = listF ? String(st.vals[listF.id]||'').split(/[,،\s]+/).map(s=>parseInt(s,10)).filter(n=>!isNaN(n)) : [];
  (c.filters||[]).forEach(f=>{
    const v=st.vals[f.id];
    if(f.type==='list'){ if(listNums.length) q=q.in(f.col,listNums); return; }
    if(listNums.length && !f.keepWithList) return;
    if(f.type==='multi'){ if(v&&v.length){ q = f.apply ? f.apply(q,v) : q.in(f.col,v); } }
    else if(f.type==='range'){ if(v.a!=='') q=q.gte(f.col,parseInt(v.a,10)); if(v.b!=='') q=q.lte(f.col,parseInt(v.b,10)); }
    else if(f.type==='text'){ if(v) q=q.ilike(f.col,'%'+v.replace(/[%_]/g,m=>'\\'+m)+'%'); }
    else if(f.type==='select'){ if(v) q = f.apply ? f.apply(q,v) : q.eq(f.col,v); }
  });
  return q;
}
function withOrder(q){
  const c=CFG;
  if(c.orderBy) q=q.order(c.orderBy,{ascending:c.orderAsc!==false});
  return q.order('id',{ascending:true});    // ترتيب ثابت: يمنع تكرار/ضياع سجلات بين الدفعات
}

// ---------- عدّ المطابق ----------
async function refreshCount(){
  const el=_G('bx-count'); if(!el) return;
  const tok=++_cntTok;
  el.textContent='جاري العدّ...'; el.className='bx-count';
  try{
    const st=readState();
    const {count,error}=await buildQuery(st,true);
    if(tok!==_cntTok) return;
    if(error){ el.textContent='تعذّر العدّ: '+(error.message||error); el.className='bx-count bad'; return; }
    el.textContent='السجلات المطابقة: '+(count==null?'—':count);
    el.className='bx-count '+(count?'ok':'zero');
    el.dataset.n = count==null?'':count;
  }catch(e){ if(tok===_cntTok){ el.textContent='تعذّر العدّ'; el.className='bx-count bad'; } }
}
function schedCount(){ clearTimeout(_cntT); _cntT=setTimeout(refreshCount,450); }

// ---------- الواجهة ----------
function ensureCss(){
  if(_G('bx-css')) return;
  const s=document.createElement('style'); s.id='bx-css';
  s.textContent=`
#bxModal .bx-sec{margin:0 0 12px;padding:10px 12px;border:1px solid #E5E7EB;border-radius:12px;background:#FAFAFA}
#bxModal .bx-sec>b{display:block;margin-bottom:8px;font-size:14px;color:#374151}
#bxModal .bx-row{display:flex;gap:8px;flex-wrap:wrap;align-items:center}
#bxModal .bx-row>*{flex:1;min-width:130px}
#bxModal input[type=date],#bxModal input[type=text],#bxModal select{width:100%;padding:9px 10px;border:1px solid #D1D5DB;border-radius:10px;font-size:15px;background:#fff;box-sizing:border-box}
#bxModal .bx-chips{display:flex;gap:6px;flex-wrap:wrap}
#bxModal .bx-chips label{display:inline-flex;align-items:center;gap:5px;padding:6px 10px;border:1px solid #D1D5DB;border-radius:999px;background:#fff;font-size:14px;cursor:pointer}
#bxModal .bx-chips label:has(input:checked){background:#FEE2E2;border-color:#BE123C;color:#9F1239;font-weight:700}
#bxModal .bx-mode{display:flex;gap:14px;margin-bottom:8px;font-size:14px}
.bx-count{margin:6px 0 2px;padding:9px 12px;border-radius:10px;font-weight:800;font-size:15px;text-align:center;background:#F3F4F6;color:#374151}
.bx-count.ok{background:#DCFCE7;color:#166534}.bx-count.zero{background:#FEF3C7;color:#92400E}.bx-count.bad{background:#FEE2E2;color:#991B1B}
#bxModal .bx-hint{font-size:12.5px;color:#6B7280;margin-top:4px}`;
  document.head.appendChild(s);
}
function ensureModal(){
  let m=_G('bxModal'); if(m) return m;
  m=document.createElement('div'); m.className='overlay'; m.id='bxModal';
  m.innerHTML=`<div class="modal" style="width:620px;max-height:92vh;overflow:auto">
    <div class="modal-title"><i class="ti ti-file-export"></i> <span id="bx-title">تصدير متقدم</span></div>
    <div id="bx-body"></div>
    <div id="bx-count" class="bx-count">—</div>
    <div class="modal-foot">
      <button class="btn" onclick="bxClose()"><i class="ti ti-x"></i> إلغاء</button>
      <button class="btn" style="background:#166534;color:#fff;border:none" onclick="bxRun('excel')"><i class="ti ti-table"></i> Excel</button>
      <button class="btn btn-p" onclick="bxRun('pdf')"><i class="ti ti-file-text"></i> PDF</button>
    </div></div>`;
  document.body.appendChild(m);
  m.addEventListener('input',schedCount); m.addEventListener('change',schedCount);
  return m;
}
function optVL(o){ return Array.isArray(o) ? o : [o,o]; }
function openUI(cfg){
  CFG=cfg; ensureCss(); const m=ensureModal();
  _G('bx-title').textContent=cfg.title;
  let h='';
  if(cfg.dates && cfg.dates.length){
    h+=`<div class="bx-sec"><b>📅 التاريخ</b>`;
    if(cfg.dates.length>1) h+=`<div class="bx-row" style="margin-bottom:8px"><select id="bx-dk">${cfg.dates.map(d=>`<option value="${d.key}">${_esc(d.label)}</option>`).join('')}</select></div>`;
    h+=`<div class="bx-mode"><label><input type="radio" name="bx-mode" value="range" checked onchange="bxMode()"> مدى تاريخ</label>
        <label><input type="radio" name="bx-mode" value="day" onchange="bxMode()"> يوم واحد</label></div>
        <div class="bx-row"><div><label style="font-size:13px" id="bx-from-l">من</label><input type="date" id="bx-from"></div>
        <div id="bx-to-w"><label style="font-size:13px">إلى</label><input type="date" id="bx-to"></div></div>
        <div class="bx-hint">اتركه فارغاً لكل التواريخ. تُشمل بداية ونهاية المدى كاملتين.</div></div>`;
  }
  const fl=cfg.filters||[];
  if(fl.length){
    h+=`<div class="bx-sec"><b>🎯 التخصيص</b>`;
    fl.forEach(f=>{
      h+=`<div style="margin-bottom:10px"><label style="font-size:13.5px;font-weight:700;color:#374151">${_esc(f.label)}</label>`;
      if(f.type==='multi') h+=`<div class="bx-chips" id="bx-f-${f.id}">${f.options.map(o=>{const [v,l]=optVL(o); return `<label><input type="checkbox" value="${_esc(v)}"> ${_esc(l)}</label>`;}).join('')}</div><div class="bx-hint">اختر واحداً أو أكثر — اتركه فارغاً للكل</div>`;
      else if(f.type==='range') h+=`<div class="bx-row"><input type="text" inputmode="numeric" id="bx-f-${f.id}-a" placeholder="من" oninput="this.value=this.value.replace(/[^0-9]/g,'')"><input type="text" inputmode="numeric" id="bx-f-${f.id}-b" placeholder="إلى" oninput="this.value=this.value.replace(/[^0-9]/g,'')"></div>`;
      else if(f.type==='select') h+=`<select id="bx-f-${f.id}"><option value="">الكل</option>${f.options.map(o=>{const [v,l]=optVL(o); return `<option value="${_esc(v)}">${_esc(l)}</option>`;}).join('')}</select>`;
      else h+=`<input type="text" id="bx-f-${f.id}" placeholder="${_esc(f.placeholder||'اختياري')}">`+(f.type==='list'?`<div class="bx-hint">مفصولة بفاصلة — إن عُبّئ يتجاوز بقية الفلاتر (عدا التاريخ)</div>`:'');
      h+=`</div>`;
    });
    h+=`</div>`;
  }
  _G('bx-body').innerHTML=h;
  _G('bx-count').textContent='—'; _G('bx-count').className='bx-count';
  m.classList.add('on');
  refreshCount();
}
window.bxMode=function(){
  const day=(document.querySelector('input[name="bx-mode"]:checked')||{}).value==='day';
  const w=_G('bx-to-w'); if(w) w.style.display=day?'none':'';
  const l=_G('bx-from-l'); if(l) l.textContent=day?'اليوم':'من';
  schedCount();
};
window.bxClose=function(){ const m=_G('bxModal'); if(m) m.classList.remove('on'); };

// ---------- ملخّص الفلاتر ----------
function summaryLines(st, total, src){
  const c=CFG, out=[];
  const dd=dateDefOf(st);
  if(dd && (st.from||st.to)){
    out.push([ (c.dates.length>1?dd.label:'التاريخ'), st.mode==='day' ? _dmy(st.from) : ('من '+(st.from?_dmy(st.from):'البداية')+' إلى '+(st.to?_dmy(st.to):'اليوم')) ]);
  } else if(dd) out.push([dd.label,'كل التواريخ']);
  (c.filters||[]).forEach(f=>{
    const v=st.vals[f.id];
    if(f.type==='multi'){ out.push([f.label, v&&v.length ? v.map(x=>{const o=(f.options||[]).map(optVL).find(p=>p[0]===x); return o?o[1]:x;}).join('، ') : 'الكل']); }
    else if(f.type==='range'){ out.push([f.label, (v.a||v.b) ? ('من '+(v.a||'—')+' إلى '+(v.b||'—')) : 'الكل']); }
    else if(f.type==='select'){ const o=(f.options||[]).map(optVL).find(p=>p[0]===v); out.push([f.label, v ? (o?o[1]:v) : 'الكل']); }
    else out.push([f.label, v||'الكل']);
  });
  out.push(['عدد السجلات', String(total)]);
  out.push(['تاريخ ووقت التصدير', new Date().toLocaleString('en-GB')]);
  if(src) out.push(['مصدر البيانات', src]);
  return out;
}

// ---------- الجلب الكامل ----------
async function fetchAll(st, expected){
  let all=[];
  for(let p=0;;p+=PAGE){
    const {data,error}=await withOrder(buildQuery(st,false)).range(p,p+PAGE-1);
    if(error) throw error;
    all=all.concat(data||[]);
    const ld=_G('loader'); if(ld) ld.setAttribute('data-txt','جلب '+all.length+(expected?(' / '+expected):''));
    if(!data || data.length<PAGE) break;
    if(p>2000000) throw new Error('عدد السجلات أكبر من الحد المسموح للتصدير');
  }
  return all;
}

// ---------- XLSX حقيقي (ZIP بدون ضغط) ----------
const _crcT=(function(){ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
function crc32(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=_crcT[(c^u8[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
const _enc=new TextEncoder();
function zipStore(files){   // files: [{name, data:Uint8Array}]
  const parts=[], central=[]; let off=0;
  const u16=n=>[n&255,(n>>>8)&255], u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
  files.forEach(f=>{
    const nm=_enc.encode(f.name), crc=crc32(f.data), sz=f.data.length;
    const lh=new Uint8Array([0x50,0x4B,3,4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0x6000), ...u16(0x2821), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0)]);
    parts.push(lh,nm,f.data);
    central.push(new Uint8Array([0x50,0x4B,1,2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0x6000), ...u16(0x2821), ...u32(crc), ...u32(sz), ...u32(sz), ...u16(nm.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(off)]), nm);
    off+=lh.length+nm.length+sz;
  });
  let cs=0; central.forEach(c=>cs+=c.length);
  const end=new Uint8Array([0x50,0x4B,5,6, 0,0,0,0, ...u16(files.length), ...u16(files.length), ...u32(cs), ...u32(off), 0,0]);
  return new Blob([...parts,...central,end],{type:'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'});
}
const _xe=s=>String(s).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F￾￿]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
function colName(i){ let s=''; i++; while(i>0){ const m=(i-1)%26; s=String.fromCharCode(65+m)+s; i=Math.floor((i-1)/26); } return s; }
function cellXml(ref,v,style){
  if(v==null||v==='') return `<c r="${ref}" s="${style}"/>`;
  if(typeof v==='number' && isFinite(v)) return `<c r="${ref}" s="${style}"><v>${v}</v></c>`;
  return `<c r="${ref}" s="${style}" t="inlineStr"><is><t xml:space="preserve">${_xe(v)}</t></is></c>`;
}
function sheetXml(headers, rows, opts){
  opts=opts||{};
  const ncol=headers.length, widths=headers.map(h=>Math.min(40,Math.max(String(h).length+4,8)));
  rows.forEach(r=>r.forEach((c,i)=>{ const l=c==null?0:String(c).length; if(l+2>widths[i]) widths[i]=Math.min(45,l+2); }));
  let x=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView rightToLeft="1" workbookViewId="0"${opts.first?' tabSelected="1"':''}>`;
  if(!opts.noFreeze) x+=`<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>`;
  x+=`</sheetView></sheetViews><sheetFormatPr defaultRowHeight="18"/><cols>${widths.map((w,i)=>`<col min="${i+1}" max="${i+1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>`;
  x+=`<row r="1" ht="24" customHeight="1">${headers.map((h,i)=>cellXml(colName(i)+'1',h,1)).join('')}</row>`;
  rows.forEach((r,ri)=>{ const rn=ri+2; x+=`<row r="${rn}">${r.map((c,i)=>cellXml(colName(i)+rn,c,typeof c==='number'?3:2)).join('')}</row>`; });
  x+=`</sheetData>`;
  if(!opts.noFilter && rows.length) x+=`<autoFilter ref="A1:${colName(ncol-1)}${rows.length+1}"/>`;
  x+=`<pageMargins left="0.4" right="0.4" top="0.5" bottom="0.5" header="0.3" footer="0.3"/><pageSetup orientation="landscape" paperSize="9" fitToHeight="0"/></worksheet>`;
  return x;
}
function buildXlsx(sheets){   // sheets: [{name, headers, rows, opts}]
  const U=s=>_enc.encode(s);
  const ct=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>${sheets.map((s,i)=>`<Override PartName="/xl/worksheets/sheet${i+1}.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>`).join('')}</Types>`;
  const rels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`;
  const wb=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>${sheets.map((s,i)=>`<sheet name="${_xe(s.name.replace(/[\\\/\?\*\[\]:]/g,' ').slice(0,31))}" sheetId="${i+1}" r:id="rId${i+1}"/>`).join('')}</sheets></workbook>`;
  const wbRels=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">${sheets.map((s,i)=>`<Relationship Id="rId${i+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet${i+1}.xml"/>`).join('')}<Relationship Id="rId${sheets.length+1}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`;
  const styles=`<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Arial"/></font><font><b/><sz val="11"/><color rgb="FFFFFFFF"/><name val="Arial"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFBE123C"/><bgColor indexed="64"/></patternFill></fill></fills><borders count="2"><border><left/><right/><top/><bottom/><diagonal/></border><border><left style="thin"><color rgb="FFBBBBBB"/></left><right style="thin"><color rgb="FFBBBBBB"/></right><top style="thin"><color rgb="FFBBBBBB"/></top><bottom style="thin"><color rgb="FFBBBBBB"/></bottom><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="1" xfId="0" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center" wrapText="1"/></xf><xf numFmtId="0" fontId="0" fillId="0" borderId="1" xfId="0" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf><xf numFmtId="1" fontId="0" fillId="0" borderId="1" xfId="0" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="center" vertical="center"/></xf></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`;
  const files=[{name:'[Content_Types].xml',data:U(ct)},{name:'_rels/.rels',data:U(rels)},{name:'xl/workbook.xml',data:U(wb)},{name:'xl/_rels/workbook.xml.rels',data:U(wbRels)},{name:'xl/styles.xml',data:U(styles)}];
  sheets.forEach((s,i)=>files.push({name:`xl/worksheets/sheet${i+1}.xml`,data:U(sheetXml(s.headers,s.rows,Object.assign({first:i===0},s.opts||{})))}));
  return zipStore(files);
}
function download(blob,name){
  const a=document.createElement('a'); a.href=URL.createObjectURL(blob); a.download=name; document.body.appendChild(a); a.click();
  setTimeout(()=>{ URL.revokeObjectURL(a.href); a.remove(); },4000);
}
function fileStamp(){ return new Date().toLocaleDateString('en-CA'); }

// ---------- PDF (نافذة الطباعة) ----------
function pdfHtml(title, headers, rows, sum){
  const th=headers.map(h=>`<th>${_esc(h)}</th>`).join('');
  const body=rows.map((r,i)=>'<tr>'+`<td class="n">${i+1}</td>`+r.map(c=>`<td>${c==null||c===''?'—':_esc(c)}</td>`).join('')+'</tr>').join('');
  const sm=sum.map(([k,v])=>`<span><b>${_esc(k)}:</b> ${_esc(v)}</span>`).join('');
  return `<html dir="rtl"><head><meta charset="UTF-8"><title>${_esc(title)}</title><style>
@page{size:A4 landscape;margin:10mm 8mm}
body{font-family:Arial,Tahoma,sans-serif;margin:0;color:#111}
h2{color:#BE123C;text-align:center;margin:0 0 6px;font-size:20px}
.sum{display:flex;flex-wrap:wrap;gap:4px 18px;justify-content:center;font-size:12px;color:#374151;margin-bottom:8px;padding:6px;border:1px solid #E5E7EB;border-radius:6px}
table{width:100%;border-collapse:collapse;font-size:11.5px}
thead{display:table-header-group}
tr{page-break-inside:avoid}
th,td{border:1px solid #bbb;padding:4px 6px;text-align:center;unicode-bidi:plaintext;overflow-wrap:anywhere}
th{background:#BE123C;color:#fff;-webkit-print-color-adjust:exact;print-color-adjust:exact}
tbody tr:nth-child(even) td{background:#F5F5F5;-webkit-print-color-adjust:exact;print-color-adjust:exact}
td.n{color:#6B7280;width:34px}
</style></head><body><h2>${_esc(title)}</h2><div class="sum">${sm}</div>
<table><thead><tr><th>#</th>${th}</tr></thead><tbody>${body}</tbody></table>
<script>setTimeout(function(){window.print()},500)<\/script></body></html>`;
}

// ---------- التنفيذ ----------
async function run(format){
  const c=CFG; if(!c) return;
  const st=readState();
  const exp=parseInt((_G('bx-count')||{}).dataset?.n||'',10);
  if(!isNaN(exp) && exp===0){ toast('لا توجد سجلات مطابقة لهذه الفلاتر','warning'); return; }
  if(!isNaN(exp) && exp>20000 && !(await bbConfirm('عدد السجلات '+exp+' كبير وقد يستغرق التصدير وقتاً. متابعة؟'))) return;
  load(true);
  try{
    let data=await fetchAll(st, isNaN(exp)?null:exp);
    const rawN=data.length;
    if(c.post) data=c.post(data)||[];
    load(false);
    if(!data.length){ toast('لا توجد سجلات مطابقة لهذه الفلاتر','warning'); return; }
    const rows=data.map(r=>c.rowMap(r));
    const online=(typeof IS_ONLINE==='undefined')?true:IS_ONLINE;
    const sum=summaryLines(st, rows.length, online?null:'النسخة المحلية (بدون إنترنت)');
    const mismatch=(!isNaN(exp) && rawN!==exp);
    if(c.post && rawN!==rows.length) sum.push(['مستبعد (تكرار/تفرّع نفس القنينة)', String(rawN-rows.length)]);
    if(mismatch) sum.push(['تنبيه','العدد المجلوب ('+rawN+') يختلف عن العدد المعروض ('+exp+') — تغيّرت البيانات أثناء التصدير، أعد التصدير']);
    if(c.notes) c.notes.forEach(n=>sum.push(['ملاحظة',n]));
    if(format==='excel'){
      const blob=buildXlsx([{name:'السجلات',headers:c.headers,rows},{name:'الفلاتر',headers:['البند','القيمة'],rows:sum.map(a=>[a[0],a[1]]),opts:{noFilter:true,noFreeze:true}}]);
      download(blob,(c.filename||'تصدير')+'_'+fileStamp()+'.xlsx');
      toast('✅ تم تصدير '+rows.length+' سجل (Excel)'+(mismatch?' — تنبيه: راجع ورقة الفلاتر':''),mismatch?'warning':'success',4500);
    } else {
      printHtmlDocument(pdfHtml(c.title,c.headers,rows,sum));
      toast('✅ جاهز '+rows.length+' سجل — اختر «حفظ كـ PDF» من نافذة الطباعة','success',5000);
    }
    bxClose();
  }catch(e){ load(false); toast('خطأ بالتصدير: '+(e.message||e),'error',6000); }
}
window.bxRun=run;
window.bxOpen=openUI;
// واجهة للاختبار فقط (لا تُستعمل بالتطبيق)
window._bx={applyDate,buildXlsx,pdfHtml,zipStore,crc32,summaryLines,readState,buildQuery,fetchAll,_set:c=>{CFG=c;}};
})();
