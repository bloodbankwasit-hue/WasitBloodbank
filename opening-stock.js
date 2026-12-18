// ================================================================
// الرصيد الخارجي (أعداد فقط، بدون أرقام قناني وبدون صلاحية) — داخل التجهيز.
//  - الصلاحية: مدير أو صلاحية «التجهيز» (نفس من يصل لشاشة التجهيز): إضافة/تعديل الرصيد + التجهيز + الإتلاف.
//  - كل تعديل يُسجَّل بسجل التدقيق (القيمة القديمة والجديدة).
//  - ثلاثة أزرار: تجهيز مستشفى / باي هاند / إتلاف → دالة opening_dispatch_do تخصم وتسجّل بعملية واحدة (الكل أو لا شيء).
//  - الإحصائيات: المجهّز (مستشفى + باي هاند) يُحسب مع الصرف العادي بخانة «خرج»؛ الإتلاف يظهر بسطر منفصل.
// ================================================================
const OS_COMPS = ['دم كامل','دم مضغوط','دم مفلتر','بلازما','صفائح دموية','بروتين بارد'];
const OS_LBL = {'دم كامل':'دم','دم مضغوط':'دم مضغوط','دم مفلتر':'دم مفلتر','بلازما':'بلازما','صفائح دموية':'صفيحات دموية','بروتين بارد':'Cryo'};
const OS_KIND = { hospital:'تجهيز مستشفى', hand:'تجهيز باي هاند', destroy:'إتلاف' };
const OS_HAND_TYPES = ['عوض','بثمن','مجاني (الإدارة)'];
const OS_DESTROY_REASONS = ['انتهاء الصلاحية','تلف','تسرّب','أخرى'];
let _osRows = {}, _osBusy = false, _osEdit = false, _oaKind = null, _oaRows = [], _oaSeq = 0;
const osEsc = s => (typeof esc==='function' ? esc(s) : String(s==null?'':s));
const osBts = ct => (bbNoSign(ct) ? PLASMA_ABO : ['A+','A-','B+','B-','O+','O-','AB+','AB-']);
const osToday = () => { const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); };
const osAudit = (rid,vals) => db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'opening_stock',record_id:rid||null,new_values:vals}).then(()=>{},()=>{});
// الدم الكامل + المضغوط + المفلتر = نفس القنينة: رقم واحد لكل فصيلة يُحفظ بالأسطر الثلاثة (v142)
const OS_WB = ['دم كامل','دم مضغوط','دم مفلتر'];
const osIsWB = c => OS_WB.includes(c);
const osKey  = (c,b) => (osIsWB(c)?'دم كامل':c)+'|'+b;
const osLeft = (c,b) => (_osRows[osKey(c,b)]?.qty_left)||0;
// يضبط الرقم المشترك لفصيلة على الأسطر الثلاثة (ينشئ الناقص، ويعدّل المختلف) — بالتتابع للحفاظ على الترتيب بدون نت
async function osSetWB(b,v,comps){
  for(const c of (comps||OS_WB)){
    const r=_osRows[c+'|'+b];
    if(r){ if(+r.qty_left!==v){ const{error}=await db.from('opening_stock').update({qty_left:v,updated_at:new Date().toISOString()}).eq('id',r.id); if(error) throw error; } }
    else { const{error}=await db.from('opening_stock').insert({component_type:c,blood_type:b,qty_in:v,qty_left:v}); if(error) throw error; }
  }
}
const osCanUse = () => (UPROF?.role==='admin' || hasPermission('supply'));

// ───────────── الشاشة الرئيسية ─────────────
function osEnsureMain(){
  if(G('openingStockModal')) return;
  const m=document.createElement('div'); m.className='overlay'; m.id='openingStockModal';
  m.innerHTML=`<style>
    #openingStockModal .os-grid{display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:10px;direction:rtl}
    #openingStockModal .os-cell{border:1.5px solid #E5E7EB;border-radius:12px;padding:8px 10px;background:#fff;text-align:center}
    #openingStockModal .os-cell.zero{opacity:.55}
    #openingStockModal .os-cell.chg{border-color:#F59E0B;background:#FFFBEB}
    #openingStockModal .os-bt{font-weight:800;color:#BE123C;font-size:17px}
    #openingStockModal .os-n{font-weight:800;font-size:24px;color:#1E293B;margin-top:2px}
    #openingStockModal .os-cell input{width:100%;box-sizing:border-box;text-align:center;font-size:18px;font-weight:700;margin-top:4px}
    #openingStockModal .os-chip{display:inline-block;background:#F1F5F9;border-radius:20px;padding:4px 11px;margin:2px;font-size:14px;font-weight:700;cursor:pointer;border:1.5px solid transparent}
    #openingStockModal .os-chip.on{background:#FFF1F2;border-color:#BE123C;color:#BE123C}
    #openingStockModal .os-log{font-size:14px;border-bottom:1px solid #F1F5F9;padding:6px 2px}
    #openingStockModal .os-act{flex:1 1 150px;font-weight:800;font-size:16px;padding:11px 12px}
    @media(max-width:560px){#openingStockModal .os-grid{grid-template-columns:repeat(2,minmax(0,1fr))}}
  </style>
  <div class="modal" style="width:min(760px,97vw);max-height:94vh">
    <div class="modal-title"><i class="ti ti-packages"></i> الرصيد الخارجي</div>
    <div class="modal-body">
      <div id="os-total" style="font-weight:800;color:#92400E;background:#FFFBEB;border:1px solid #FCD34D;border-radius:10px;padding:9px 12px;margin-bottom:10px"></div>
      <div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">
        <button class="btn os-act" style="background:#DCFCE7;color:#166534;border:1.5px solid #86EFAC" onclick="osAct('hospital')"><i class="ti ti-building-hospital"></i> تجهيز مستشفى</button>
        <button class="btn os-act" style="background:#DCFCE7;color:#166534;border:1.5px solid #86EFAC" onclick="osAct('hand')"><i class="ti ti-hand-grab"></i> باي هاند</button>
        <button class="btn os-act" style="background:#FEE2E2;color:#991B1B;border:1.5px solid #FCA5A5" onclick="osAct('destroy')"><i class="ti ti-trash"></i> إتلاف</button>
      </div>
      <div id="os-chips" style="margin-bottom:8px"></div>
      <div id="os-grid" class="os-grid"></div>
      <div id="os-editnote" style="display:none;margin-top:8px;font-size:13.5px;color:#92400E">وضع التعديل: اكتب المتبقي الحالي لكل فصيلة. التغيير يُسجَّل بسجل التدقيق. لا تعدّل أثناء تجهيز موظف آخر.</div>
      <details style="margin-top:14px" ontoggle="if(this.open)osLoadLog()"><summary style="cursor:pointer;font-weight:700;color:#374151">سجل الصرف والإتلاف</summary><div id="os-log" style="margin-top:8px"></div></details>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="G('openingStockModal').classList.remove('on')"><i class="ti ti-x"></i> إغلاق</button>
      <button class="btn" id="os-editbtn" onclick="osToggleEdit()"><i class="ti ti-edit"></i> إضافة / تعديل الرصيد</button>
      <button class="btn btn-p" id="os-save" style="display:none" onclick="osSave()"><i class="ti ti-check"></i> حفظ</button>
    </div></div>`;
  document.body.appendChild(m);
}

async function osLoadRows(){
  const{data,error}=await db.from('opening_stock').select('id,component_type,blood_type,qty_in,qty_left');
  if(error) throw error;
  _osRows={}; (data||[]).forEach(r=>{ _osRows[r.component_type+'|'+r.blood_type]=r; });
}
const osMissing = e => /opening_stock|opening_dispatch|42P01|does not exist|schema cache|PGRST202|42883/i.test((e.code||'')+' '+(e.message||''));

async function osOpen(){
  if(!osCanUse()){ toast('هذه الشاشة لحسابات التجهيز','error'); return; }
  osEnsureMain();
  load(true);
  try{ await osLoadRows(); }
  catch(e){ load(false); toast(osMissing(e) ? 'شغّل SQL الرصيد الخارجي أولاً' : 'تعذر التحميل: '+(e.message||e),'error',6000); return; }
  load(false);
  try{ const odd=Object.values(_osRows).filter(r=>(r.component_type==='دم مضغوط'||r.component_type==='دم مفلتر')&&(+r.qty_left||0)>0&&(+r.qty_left||0)!==((_osRows['دم كامل|'+r.blood_type]||{}).qty_left||0)); if(odd.length) toast('⚠️ يوجد رصيد قديم منفصل للمضغوط/المفلتر لا يطابق الدم الكامل ('+odd.map(r=>r.component_type+' '+r.blood_type+':'+r.qty_left).join('، ')+') — الرقم المعتمد الآن هو رقم «دم كامل»؛ عدّله من التعديل إن لزم','warning',12000); }catch(e){}
  _osEdit=false; G('os-log').innerHTML=''; const dt=G('openingStockModal').querySelector('details'); if(dt) dt.open=false;
  osRender();
  G('openingStockModal').classList.add('on');
}

let _osComp = 'دم كامل';
function osCompTotals(){ const t={}; OS_COMPS.forEach(c=>t[c]=0); Object.values(_osRows).forEach(r=>{ if(osIsWB(r.component_type)) return; t[r.component_type]=(t[r.component_type]||0)+(+r.qty_left||0); }); const wb=Object.values(_osRows).filter(r=>r.component_type==='دم كامل').reduce((a,r)=>a+(+r.qty_left||0),0); OS_WB.forEach(c=>t[c]=wb); return t; }
function osRender(){
  const t=osCompTotals(), all=Object.entries(t).filter(([c])=>c!=='دم مضغوط'&&c!=='دم مفلتر').reduce((a,[c,b])=>a+b,0);
  G('os-total').textContent='إجمالي الرصيد الخارجي: '+all+' قنينة';
  G('os-chips').innerHTML=OS_COMPS.filter(c=>c!=='دم مضغوط'&&c!=='دم مفلتر').map(c=>{ const wb=(c==='دم كامل'); return `<span class="os-chip ${(wb?osIsWB(_osComp):c===_osComp)?'on':''}" onclick="osPick('${c}')">${wb?'الدم':c}: ${t[c]||0}</span>`; }).join('');
  G('os-grid').innerHTML=osBts(_osComp).map((bt,i)=>{
    const n=osLeft(_osComp,bt);
    const _row=_osRows[osKey(_osComp,bt)];
    return _osEdit
      ? `<div class="os-cell" id="os-c-${i}"><div class="os-bt">${osEsc(bt)}</div><input type="text" inputmode="numeric" id="os-i-${i}" value="${_row?n:''}" placeholder="0" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');osMark()"></div>`
      : `<div class="os-cell ${n===0?'zero':''}"><div class="os-bt">${osEsc(bt)}</div><div class="os-n">${n}</div></div>`;
  }).join('');
  G('os-editnote').style.display=_osEdit?'block':'none';
  G('os-save').style.display=_osEdit?'':'none';
  G('os-editbtn').innerHTML=_osEdit?'<i class="ti ti-x"></i> إلغاء التعديل':'<i class="ti ti-edit"></i> إضافة / تعديل الرصيد';
}
function osPick(c){ _osComp=c; osRender(); }
function osToggleEdit(){ _osEdit=!_osEdit; osRender(); }
function osMark(){
  osBts(_osComp).forEach((bt,i)=>{
    const inp=G('os-i-'+i), c=G('os-c-'+i); if(!inp||!c) return;
    const r=_osRows[osKey(_osComp,bt)], cur=r?r.qty_left:null, v=inp.value===''?null:parseInt(inp.value);
    c.classList.toggle('chg', v!==null && v!==cur);
  });
}

async function osSave(){
  if(_osBusy) return;
  const ct=_osComp, changes=[];
  osBts(ct).forEach((bt,i)=>{
    const raw=G('os-i-'+i)?.value; if(raw==null||raw==='') return;
    const v=parseInt(raw); if(isNaN(v)||v<0||v>100000) return;
    const r=_osRows[osKey(ct,bt)], cur=r?r.qty_left:null;
    if(v!==cur && !(r==null && v===0)) changes.push({bt,v,r,cur});
  });
  if(!changes.length){ toast('لا يوجد تغيير للحفظ','info'); return; }
  const txt=changes.map(c=>c.bt+': '+(c.cur==null?'—':c.cur)+' ← '+c.v).join('\n');
  if(!(await bbConfirm('تأكيد حفظ الرصيد الخارجي ('+ct+'):\n'+txt+'\nسيُسجَّل التعديل بسجل التدقيق.'))) return;
  _osBusy=true; load(true);
  try{
    for(const c of changes){
      if(osIsWB(ct)){
        await osSetWB(c.bt,c.v);
        await osAudit(c.r?c.r.id:null,{action:c.r?'تعديل رصيد خارجي':'إدخال رصيد خارجي',component:'دم كامل/مضغوط/مفلتر',blood_type:c.bt,old:c.cur,new:c.v});
        await osLoadRows();
      } else if(c.r){
        const{error}=await db.from('opening_stock').update({qty_left:c.v,updated_at:new Date().toISOString()}).eq('id',c.r.id);
        if(error) throw error;
        await osAudit(c.r.id,{action:'تعديل رصيد خارجي',component:ct,blood_type:c.bt,old:c.cur,new:c.v});
      } else {
        const{data,error}=await db.from('opening_stock').insert({component_type:ct,blood_type:c.bt,qty_in:c.v,qty_left:c.v}).select('id').single();
        if(error) throw error;
        await osAudit(data?.id,{action:'إدخال رصيد خارجي',component:ct,blood_type:c.bt,old:null,new:c.v});
      }
    }
    await osLoadRows(); _osEdit=false; osRender();
    toast('✅ تم حفظ الرصيد الخارجي ('+changes.length+' فصيلة)','success',4000);
  }catch(e){ toast('⛔ تعذر الحفظ: '+(e.message||e),'error',8000); }
  finally{ _osBusy=false; load(false); }
}

let _osLogData=[], _osLogF='all';
async function osLoadLog(){
  const box=G('os-log'); box.innerHTML='<div style="color:#6B7280">جاري التحميل...</div>';
  const{data,error}=await db.from('opening_dispatch').select('kind,component_type,blood_type,qty,hospital_name,patient,book_no,note,dispatch_date,created_at').order('created_at',{ascending:false}).limit(300);
  if(error){ box.innerHTML='<div style="color:#B91C1C">تعذر تحميل السجل</div>'; return; }
  _osLogData=data||[]; _osLogF='all'; osLogRender();
}
function osLogSetF(f){ _osLogF=f; osLogRender(); }
function osLogStyle(){
  if(G('osl-style')) return; const st=document.createElement('style'); st.id='osl-style'; st.textContent=
   '#os-log .osl-day{display:flex;align-items:center;gap:8px;margin:18px 0 10px;padding-bottom:6px;border-bottom:2px solid #1E1B4B}#os-log .osl-day b{font-size:15px;color:#1E1B4B}#os-log .osl-day span{font-size:12px;color:#6B7280;background:#F3F4F6;border-radius:10px;padding:1px 8px}'
  +'#os-log .osl-card{border:1px solid #E5E7EB;border-radius:14px;background:#fff;margin-bottom:10px;box-shadow:0 1px 3px rgba(0,0,0,.04);overflow:hidden}#os-log .osl-card[open]{border-color:#BE123C55}'
  +'#os-log .osl-head{display:grid;grid-template-columns:44px minmax(0,1fr) 24px;gap:12px;align-items:center;padding:12px 14px;cursor:pointer;list-style:none}#os-log .osl-head::-webkit-details-marker{display:none}'
  +'#os-log .osl-ic{width:44px;height:44px;border-radius:12px;display:flex;align-items:center;justify-content:center;font-size:22px}'
  +'#os-log .osl-t{font-weight:800;font-size:16px;color:#111827;overflow-wrap:anywhere}#os-log .osl-s{font-size:13px;color:#6B7280;margin-top:2px;display:flex;gap:8px;flex-wrap:wrap}'
  +'#os-log .osl-badges{display:flex;gap:6px;flex-wrap:wrap;margin-top:6px}#os-log .osl-b{border-radius:20px;padding:2px 10px;font-size:12.5px;font-weight:800;background:#F3F4F6;color:#374151}'
  +'#os-log .osl-chev{color:#9CA3AF;font-size:18px;transition:transform .15s}#os-log .osl-card[open] .osl-chev{transform:rotate(180deg)}'
  +'#os-log .osl-body{border-top:1px solid #F3F4F6;padding:12px 14px;background:#FAFAFB}'
  +'#os-log .osl-grp{margin-bottom:10px}#os-log .osl-grp+.osl-grp{border-top:2px solid #E5E7EB;padding-top:12px;margin-top:12px}#os-log .osl-gh{font-size:13.5px;margin-bottom:5px;display:flex;gap:8px;align-items:center}'
  +'#os-log .osl-bt{background:#FEE2E2;color:#991B1B;border-radius:8px;padding:0 8px;font-weight:800;direction:ltr}#os-log .osl-n{color:#6B7280;font-weight:700}'
  +'#os-log .osl-chips{display:flex;flex-wrap:wrap;gap:6px}#os-log .osl-chip{background:#fff;border:1px solid #D1D5DB;border-radius:8px;padding:3px 10px;font-weight:800;font-size:15px;color:#111827}';
  document.head.appendChild(st);
}
// الملاحظة: «[نوع/سبب | ] أرقام القناني: دم كامل B+: 8434؛ ...» — قد تبدأ بالأرقام مباشرة بلا نوع (تجهيز مستشفى)
function osParseNote(note){
  const t=String(note||'').replace(/[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g,'');
  const m=/أرقام\s*القناني\s*[:：]/.exec(t);
  if(!m) return {label:t.trim(), nums:''};
  return {label:t.slice(0,m.index).replace(/[\s|—\-]+$/,'').trim(), nums:t.slice(m.index+m[0].length)};
}
function osLogRender(){
  const box=G('os-log'); if(!box) return;
  const col={hospital:['#0369A1','#E0F2FE','🏥'],hand:['#166534','#DCFCE7','✋'],destroy:['#B91C1C','#FEE2E2','🗑️']};
  // دمج أسطر العملية الواحدة (نفس اليوم/النوع/المستشفى/المريض/الكتاب/الملاحظة) في بطاقة واحدة
  const ops=[], idx={};
  _osLogData.forEach(r=>{
    const _pn=osParseNote(r.note), kindNote=_pn.label, nums=_pn.nums;
    const key=[r.dispatch_date,r.kind,r.hospital_name,r.patient,r.book_no,kindNote].join('§');
    let o=idx[key]; if(!o){ o=idx[key]={kind:r.kind,date:r.dispatch_date,hosp:r.hospital_name,pat:r.patient,book:r.book_no,type:kindNote||'',items:[],nums:[],tot:0}; ops.push(o); }
    o.items.push({c:r.component_type,b:r.blood_type,q:r.qty||0}); o.tot+=(r.qty||0); if(nums) o.nums.push(nums);
  });
  const sum={all:0,hospital:0,hand:0,destroy:0}; ops.forEach(o=>{ sum.all+=o.tot; if(sum[o.kind]!=null) sum[o.kind]+=o.tot; });
  const cnt={all:ops.length,hospital:0,hand:0,destroy:0}; ops.forEach(o=>{ if(cnt[o.kind]!=null) cnt[o.kind]++; });
  const tile=(k,lbl,clr,bg)=>`<button type="button" onclick="osLogSetF('${k}')" style="flex:1;min-width:110px;text-align:center;border:2px solid ${_osLogF===k?clr:'transparent'};background:${bg};border-radius:12px;padding:9px 6px;cursor:pointer;font-family:inherit"><div style="font-size:26px;font-weight:800;color:${clr};line-height:1.1">${sum[k]}</div><div style="font-size:13.5px;font-weight:700;color:${clr}">${lbl}</div><div style="font-size:12px;color:#6B7280">${cnt[k]} عملية</div></button>`;
  const list=ops.filter(o=>_osLogF==='all'||o.kind===_osLogF);
  let html=`<div style="display:flex;gap:8px;flex-wrap:wrap;margin-bottom:12px">${tile('all','الكل (قنينة)','#374151','#F3F4F6')}${tile('hospital','تجهيز مستشفى','#0369A1','#E0F2FE')}${tile('hand','باي هاند','#166534','#DCFCE7')}${tile('destroy','إتلاف','#B91C1C','#FEE2E2')}</div>`;
  if(!list.length){ box.innerHTML=html+'<div style="color:#6B7280;padding:10px;text-align:center">لا توجد عمليات</div>'; return; }
  osLogStyle();
  let lastD=null, dayN={}; list.forEach(o=>{ dayN[o.date]=(dayN[o.date]||0)+1; });
  const BT=['A+','A-','B+','B-','O+','O-','AB+','AB-','A','B','O','AB'];
  list.forEach(o=>{
    if(o.date!==lastD){ lastD=o.date; html+=`<div class="osl-day"><b>📅 ${bbDmy(o.date)}</b><span>${dayN[o.date]}</span></div>`; }
    const [clr,bg,ic]=col[o.kind]||['#374151','#F3F4F6','•'];
    // أرقام القناني: تُجمَّع حسب المكوّن ثم الفصيلة، وتُرتَّب بالرقم (مثل أرشيف التجهيز)
    const seen=new Set(), bots=[];
    o.nums.forEach(t=>String(t).split(/[؛;،]/).forEach(seg=>{ const m=/^\s*(.*?)\s+((?:AB|A|B|O)[+-]?)\s*[:：]\s*(\d+)\s*$/.exec(seg); if(!m) return; const k=m[1].trim()+'|'+m[2]+'|'+m[3]; if(seen.has(k)) return; seen.add(k); bots.push({c:m[1].trim(),b:m[2],n:m[3]}); }));
    const grp={}; bots.forEach(x=>{ const k=x.c+'|'+x.b; (grp[k]=grp[k]||[]).push(x.n); });
    const gk=Object.keys(grp).sort((a,b)=>{ const [ca,ba]=a.split('|'),[cb,bb]=b.split('|'); const ia=OS_COMPS.indexOf(ca), ib=OS_COMPS.indexOf(cb); return ((ia<0?99:ia)-(ib<0?99:ib))||(BT.indexOf(ba)-BT.indexOf(bb)); });
    const body=gk.length?gk.map(k=>{ const [c,b]=k.split('|'), arr=grp[k].slice().sort((x,y)=>(+x)-(+y)); return `<div class="osl-grp"><div class="osl-gh"><b>${osEsc(OS_LBL[c]||c)}</b><span class="osl-bt">${osEsc(b)}</span><span class="osl-n">${arr.length} قنينة</span></div><div class="osl-chips">${arr.map(n=>`<span class="osl-chip">${osEsc(n)}</span>`).join('')}</div></div>`; }).join(''):`<div style="color:#6B7280">${o.items.map(i=>osEsc(OS_LBL[i.c]||i.c)+' '+osEsc(i.b)+' × '+i.q).join(' · ')||'لا تفاصيل'}</div>`;
    const comps={}; o.items.forEach(i=>{ const k=OS_LBL[i.c]||i.c; comps[k]=(comps[k]||0)+(+i.q||0); });
    const who=o.kind==='hospital'?(o.hosp||'—'):o.kind==='hand'?(o.pat||'—'):(o.type||'إتلاف');
    const sub=[`<span>${osEsc(OS_KIND[o.kind]||'تجهيز')}</span>`,(o.book?`<span>كتاب رقم <b>${osEsc(o.book)}</b></span>`:''),(o.kind==='hand'&&o.hosp?`<span>${osEsc(o.hosp)}</span>`:''),(o.type&&o.kind!=='destroy'?`<span>${osEsc(o.type)}</span>`:'')].join('');
    html+=`<details class="osl-card"><summary class="osl-head"><div class="osl-ic" style="background:${bg};color:${clr}">${ic}</div><div style="min-width:0"><div class="osl-t">${osEsc(who)}</div><div class="osl-s">${sub}</div><div class="osl-badges"><span class="osl-b" style="background:${bg};color:${clr}">${o.tot} وحدة</span>${Object.entries(comps).map(([k,v])=>`<span class="osl-b">${osEsc(k)} ${v}</span>`).join('')}</div></div><i class="ti ti-chevron-down osl-chev"></i></summary><div class="osl-body">${body}</div></details>`;
  });
  box.innerHTML=html+(_osLogData.length>=300?'<div style="font-size:12px;color:#9CA3AF;text-align:center">يُعرض آخر 300 سجل</div>':'');
}

// ───────────── نافذة العملية (تجهيز مستشفى / باي هاند / إتلاف) ─────────────
function osEnsureAct(){
  if(G('openingActModal')) return;
  const hospNow=()=>[...(G('rc-hosp')?.options||[])].filter(o=>o.value && o.value!=='أخرى').map(o=>o.value);   // لحظة الفتح (تتبع تعديل المستشفيات)
  const hospSel=(id)=>`<select id="${id}" onchange="G('${id}-o').style.display=this.value==='أخرى'?'block':'none'"><option value="">— اختر —</option>${hospNow().map(h=>`<option value="${osEsc(h)}">${osEsc(h)}</option>`).join('')}<option value="أخرى">أخرى</option></select><input type="text" id="${id}-o" placeholder="اكتب اسم المستشفى" style="display:none;margin-top:5px">`;
  const m=document.createElement('div'); m.className='overlay'; m.id='openingActModal';
  m.innerHTML=`<style>
    #openingActModal input,#openingActModal select{font-size:22px;min-height:56px;padding:10px 14px;box-sizing:border-box}
    #openingActModal .oa-row.hand{grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) minmax(0,1.4fr) 60px}
    #openingActModal .modal{overflow-x:hidden}
    #openingActModal .modal-body{overflow-x:hidden;min-width:0}
    #openingActModal .oa-row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr) minmax(0,1fr) 34px;gap:10px;align-items:end;padding:8px;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:8px;background:#fff;direction:rtl;box-sizing:border-box;width:100%}
    #openingActModal .oa-row>*{min-width:0;width:100%;box-sizing:border-box}
    #openingActModal .oa-row label{display:block;font-size:16px;color:#6B7280;margin-bottom:3px}
    #openingActModal .oa-row button{margin-bottom:2px;width:56px;min-width:56px;padding:0;justify-content:center}
    #openingActModal .oa-row input,#openingActModal .oa-row select{width:100%;max-width:100%;min-width:0;box-sizing:border-box;text-overflow:ellipsis}
    @media(max-width:900px){#openingActModal .oa-row,#openingActModal .oa-row.hand{grid-template-columns:1fr 1fr}}
  </style>
  <div class="modal" style="width:min(1400px,98vw);max-height:94vh">
    <div class="modal-title" id="oa-title"></div>
    <div class="modal-body">
      <div id="oa-head"></div>
      <div id="oa-rows" style="margin-top:12px"></div>
      <button class="btn" id="oa-add" onclick="osAddRow()" style="margin-top:6px"><i class="ti ti-plus"></i> إضافة تجهيز</button>
      <div id="oa-sum" style="margin-top:12px;padding:10px 12px;border:1px solid #BBF7D0;background:#F0FDF4;border-radius:10px;font-size:15px;line-height:1.9"></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="G('openingActModal').classList.remove('on')"><i class="ti ti-x"></i> إلغاء</button>
      <button class="btn btn-p" id="oa-go" onclick="osSubmit()"><i class="ti ti-check"></i> تجهيز</button>
    </div></div>`;
  document.body.appendChild(m);
  window._osHospSel=hospSel;
}

const OS_BOOK='تجهيز بكتاب';
// الصفيحات / البلازما / Cryo: لا يُسأل عن نوع التجهيز (نفس الرصيد الطبيعي) — يختفي الحقل بمجرد اختيار المكوّن
const OS_NOCOMP=['صفائح دموية','بلازما','بروتين بارد'];
function osHandVis(id){
  const sel=G('oah-'+id); if(!sel) return;
  const grp=sel.parentNode, no=OS_NOCOMP.includes(G('oac-'+id)?.value);
  grp.style.display=no?'none':'';
  if(no){ sel.value=''; const o=G('oaho-'+id); if(o){ o.value=''; o.style.display='none'; } }
}
const osCompSel=(book)=>`<select id="oa-hcomp" onchange="osCompChg()"><option value="">— اختر —</option>${OS_HAND_TYPES.map(x=>`<option value="${x}">${x}</option>`).join('')}${book?``:''}<option value="أخرى">أخرى</option></select><input type="text" id="oa-hcomp-o" placeholder="اكتب نوع التجهيز" style="display:none;margin-top:5px">`;
// «تجهيز بكتاب» (by hand): قيد فقط — يُسجَّل بالإحصائيات بدون قناني وبدون سحب من الرصيد الخارجي
function osCompChg(){
  const v=G('oa-hcomp').value, book=v===OS_BOOK;
  G('oa-hcomp-o').style.display = 'none';
  if(_oaKind==='hand' && v && !book) _oaRows.forEach(r=>{ const e=G('oah-'+r.id); if(e && !OS_NOCOMP.includes(r.c)){ e.value=v; osHandChg(r.id); } });
  if(_oaKind==='hand'){
    G('oa-rows').style.display = book ? 'none' : '';
    G('oa-add').style.display = book ? 'none' : '';
    if(book) G('oa-sum').style.display='none'; else osSum();
    G('oa-go').innerHTML = book ? '<i class="ti ti-device-floppy"></i> حفظ' : '<i class="ti ti-check"></i> تجهيز';
  }
}
function osAct(kind){
  osEnsureAct(); _oaKind=kind; _oaRows=[];
  const hs=window._osHospSel;
  G('oa-title').innerHTML={hospital:'<i class="ti ti-building-hospital"></i> تجهيز مستشفيات — الرصيد الخارجي',hand:'<i class="ti ti-hand-grab"></i> تجهيز by hand — الرصيد الخارجي',destroy:'<i class="ti ti-trash"></i> إتلاف — من الرصيد الخارجي'}[kind];
  let head='';
  if(kind==='hospital') head=`<div class="fgrid" style="grid-template-columns:minmax(0,2fr) minmax(0,.8fr) minmax(0,1fr) minmax(0,1.1fr) minmax(0,1fr)"><div class="fgrp"><label>اسم المستشفى *</label>${hs('oa-hosp')}</div><div class="fgrp"><label>عدد القناني *</label><input type="text" inputmode="numeric" id="oa-cnt" placeholder="مثال: 10" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');osHospBuild()"></div><div class="fgrp"><label>رقم الكتاب *</label><input type="text" id="oa-book" placeholder="رقم الكتاب"></div><div class="fgrp"><label>تاريخ الكتاب *</label><input type="date" id="oa-bdate"></div><div class="fgrp"><label>نوع المكوّن * <small style="color:#6B7280;font-weight:600">(لكل القناني)</small></label><select id="oa-hc" onchange="osHospComp()"><option value="دم كامل">دم</option><option value="بلازما">بلازما</option><option value="بروتين بارد">Cryo</option><option value="صفائح دموية">صفيحات دموية</option></select></div></div>`;
  else if(kind==='hand') head=`<div class="fgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))"><div class="fgrp"><label>اسم المريض *</label><input type="text" id="oa-pat" placeholder="اسم المريض"></div><div class="fgrp"><label>المستشفى *</label>${hs('oa-hosp')}</div></div>`;
  else head=`<div class="fgrid" style="grid-template-columns:minmax(0,1fr) minmax(0,1fr)"><div class="fgrp"><label>سبب الإتلاف *</label><select id="oa-reason" onchange="G('oa-reason-o').style.display=this.value==='أخرى'?'block':'none'"><option value="">— اختر —</option>${OS_DESTROY_REASONS.map(x=>`<option value="${x}">${x}</option>`).join('')}</select><input type="text" id="oa-reason-o" placeholder="اكتب السبب" style="display:none;margin-top:5px"></div></div>`;
  G('oa-head').innerHTML=head; G('oa-rows').innerHTML=''; G('oa-rows').style.display=''; G('oa-go').innerHTML='<i class="ti ti-check"></i> تجهيز';
  G('oa-add').style.display=(kind==='hospital')?'none':'';
  if(kind==='hospital') osHospBuild(); else osAddRow();
  osSum();
  G('openingActModal').classList.add('on');
}

function osAddRow(noFocus){
  const id=++_oaSeq, c0=(_oaKind==='hospital'?(G('oa-hc')?.value||'دم كامل'):_osComp); _oaRows.push({id,c:c0,b:'',n:0,q:''});
  const d=document.createElement('div'); d.className='oa-row'; d.id='oar-'+id;
  d.innerHTML=`<div><label>رقم القنينة</label><input type="text" inputmode="numeric" id="oaq-${id}" class="oa-no" placeholder="رقم القنينة" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');osRowChg(${id})" onkeydown="if(event.key==='Enter'){event.preventDefault();osNextRow(${id})}"></div>
    <div><label>الفصيلة</label><select id="oab-${id}" onchange="osRowChg(${id})"></select></div>
    <div${_oaKind==='hospital'?' style="display:none"':''}><label>النوع</label><select id="oac-${id}" onchange="osRowComp(${id})">${OS_COMPS.map(c=>`<option value="${c}" ${c===c0?'selected':''}>${OS_LBL[c]||c}</option>`).join('')}</select></div>
    ${_oaKind==='hand'?`<div><label>نوع التجهيز</label><select id="oah-${id}" onchange="osHandChg(${id})"><option value="">— اختر —</option>${OS_HAND_TYPES.map(x=>`<option value="${x}">${x}</option>`).join('')}<option value="أخرى">أخرى</option></select><input type="text" id="oaho-${id}" placeholder="اكتب النوع" style="display:none;margin-top:4px" oninput="osRowChg(${id})"></div>`:''}
    <button class="btn" title="حذف" onclick="osDelRow(${id})" style="color:#B91C1C;min-height:56px"><i class="ti ti-x"></i></button>`;
  if(_oaKind==='hand') d.classList.add('hand');
  G('oa-rows').appendChild(d); osRowComp(id);
  if(!noFocus && _oaRows.length>1) G('oaq-'+id)?.focus();
}
const OS_SANE=3000;
// تجهيز مستشفى: عدد القناني يولّد أسطراً بنفس العدد (لا تُحذف الأسطر المملوءة تلقائياً)
function osHospBuild(){
  if(_oaKind!=='hospital') return;
  const cnt=Math.min(parseInt(G('oa-cnt')?.value)||0,OS_SANE), box=G('oa-rows');
  if(parseInt(G('oa-cnt')?.value)>OS_SANE) toast('العدد كبير جداً — تأكد من الرقم','error');
  while(_oaRows.length<cnt) osAddRow(true);
  while(_oaRows.length>cnt){ const l=_oaRows[_oaRows.length-1]; if(l.q||l.b) break; _oaRows.pop(); G('oar-'+l.id)?.remove(); }
  if(!cnt && !_oaRows.length) box.innerHTML='<div style="border:1.5px dashed #D1D5DB;border-radius:12px;padding:22px 12px;text-align:center;color:#6B7280">اكتب عدد القناني لتظهر الأسطر</div>';
  else if(cnt && box.firstElementChild && !box.firstElementChild.id) box.firstElementChild.remove();
  osSum();
}
// تجهيز مستشفى: نوع المكوّن يُختار مرة واحدة ويسري على كل الأسطر (الفصيلة تبقى لكل قنينة لأن الرصيد الخارجي أعداد فقط)
function osHospComp(){
  const c=G('oa-hc')?.value||'دم كامل';
  _oaRows.forEach(r=>{ const e=G('oac-'+r.id); if(e){ e.value=c; osRowComp(r.id); } });
  osSum();
}
function osNextRow(id){ const last=_oaRows[_oaRows.length-1]; if(last&&last.id===id) osAddRow(); else { const i=_oaRows.findIndex(x=>x.id===id); G('oaq-'+_oaRows[i+1].id)?.focus(); } }
function osDelRow(id){ if(_oaRows.length<=1) return; _oaRows=_oaRows.filter(r=>r.id!==id); G('oar-'+id)?.remove(); osSum(); }
function osRowComp(id){
  const c=G('oac-'+id).value, sel=G('oab-'+id), keep=sel.value;
  sel.innerHTML='<option value="">— اختر —</option>'+osBts(c).map(b=>`<option value="${b}">${b} (${osLeft(c,b)})</option>`).join('');
  if(keep && osBts(c).includes(keep)) sel.value=keep;
  osHandVis(id);
  osRowChg(id);
}
function osHandChg(id){
  const v=G('oah-'+id)?.value, o=G('oaho-'+id), book=v===OS_BOOK;
  if(o) o.style.display = v==='أخرى' ? 'block' : 'none';
  // «تجهيز بكتاب»: قيد فقط — لا قنينة ولا سحب من الرصيد الخارجي
  ['oaq-','oab-','oac-'].forEach(pf=>{ const e=G(pf+id); if(e){ if(book && pf==='oaq-') e.value=''; if(book && pf==='oab-') e.value=''; e.disabled=book; } });
  osRowChg(id);
  const btn=G('oa-go'); if(btn && _oaKind==='hand'){ const only=_oaRows.length>0 && _oaRows.every(r=>r.h===OS_BOOK); btn.innerHTML = only ? '<i class="ti ti-device-floppy"></i> حفظ' : '<i class="ti ti-check"></i> تجهيز'; }
}
function osRowChg(id){
  const r=_oaRows.find(x=>x.id===id); if(!r) return;
  r.h=G('oah-'+id)?.value||''; r.ho=(G('oaho-'+id)?.value||'').trim(); r.c=G('oac-'+id).value; r.b=G('oab-'+id).value; r.q=(G('oaq-'+id)?.value||'').trim(); r.n=r.q?1:0; osSum();
}
function osSum(){
  const need={}; _oaRows.forEach(r=>{ if(r.b&&r.n>0){ const k=osKey(r.c,r.b); need[k]=(need[k]||0)+r.n; } });
  const bad=Object.entries(need).filter(([k,n])=>n>(_osRows[k]?.qty_left||0));
  const tot=Object.values(need).reduce((a,b)=>a+b,0);
  const box=G('oa-sum'); if(!box) return;
  if(!tot){ box.style.display='none'; return; }
  const by={}; _oaRows.forEach(r=>{ if(r.b&&r.n>0){ (by[r.c]=by[r.c]||{}); by[r.c][r.b]=(by[r.c][r.b]||0)+r.n; } });
  box.style.display='block';
  box.innerHTML='<b>الملخص ('+tot+' قنينة):</b><br>'+OS_COMPS.filter(c=>by[c]).map(c=>'• '+osEsc(OS_LBL[c]||c)+': '+Object.entries(by[c]).map(([b,n])=>osEsc(b)+' ← '+n).join('، ')).join('<br>')
    +(bad.length?'<div style="color:#B91C1C;margin-top:4px">⛔ العدد أكبر من المتبقي في: '+bad.map(([k])=>(k.startsWith('دم كامل')?'الدم '+k.split('|')[1]:k.replace('|',' '))).join('، ')+'</div>':'');
}

async function osSubmit(){
  if(_osBusy) return;
  const kind=_oaKind; let hosp=null, book=null, bdate=null, patient=null, note=null;
  const hv=()=>{ let h=G('oa-hosp').value; if(h==='أخرى') h=G('oa-hosp-o').value.trim(); return h; };
  if(kind==='hospital'){ hosp=hv(); book=G('oa-book').value.trim(); bdate=G('oa-bdate').value; note=''; if(!hosp||!book||!bdate){ toast('أكمل المستشفى ورقم الكتاب وتاريخه','error'); return; } }
  else if(kind==='hand'){ patient=G('oa-pat').value.trim(); hosp=hv(); if(!patient||!hosp){ toast('أكمل اسم المريض والمستشفى','error'); return; } }
  else { note=G('oa-reason').value; if(note==='أخرى') note=G('oa-reason-o').value.trim(); if(!note){ toast('اختر سبب الإتلاف','error'); return; } }
  _oaRows.forEach(r=>osRowChg(r.id));
  const bookN = kind==='hand' ? _oaRows.filter(r=>r.h===OS_BOOK).length : 0;
  if(kind==='hospital'){ const cn=parseInt(G('oa-cnt').value)||0; if(!(cn>0)){ toast('اكتب عدد القناني','error'); return; } const done=_oaRows.filter(r=>r.b&&r.n>0).length; if(done!==cn||_oaRows.length!==cn){ toast('عدد القناني '+cn+' لكن المكتمل '+done+' سطر — أكمل كل الأسطر','error'); return; } }
  { const dup=_oaRows.map(r=>r.q).filter(Boolean).find((q,i,a)=>a.indexOf(q)!==i); if(dup){ toast('رقم القنينة '+dup+' مكرر','error'); return; } }
  const _agg={}; _oaRows.filter(r=>r.b&&r.n>0).forEach(r=>{ const k=r.c+'|'+r.b; (_agg[k]=_agg[k]||{c:r.c,b:r.b,n:0}).n+=1; });
  const items=Object.values(_agg);
  const nums=_oaRows.filter(r=>r.b&&r.n>0).map(r=>{ const q=(G('oaq-'+r.id)?.value||'').trim(); return q?(r.c+' '+r.b+': '+q):''; }).filter(Boolean);
  if(nums.length){ note=(note?note+' | ':'')+'أرقام القناني: '+nums.join('؛ '); }
  if((!items.length && !bookN) || _oaRows.some(r=>(r.b&&!(r.n>0))||(!r.b&&r.n>0))){ toast('أكمل كل الأسطر (رقم القنينة، الفصيلة'+(kind==='hand'?'، ونوع التجهيز للدم':'')+')','error'); return; }
  if(kind==='hand'){
    const bad=_oaRows.find(r=>r.b&&r.n>0&&!OS_NOCOMP.includes(r.c)&&(!r.h||(r.h==='أخرى'&&!r.ho)));
    if(bad){ toast('اختر نوع التجهيز'+(bad.h==='أخرى'?' (واكتبه)':'')+' للقنينة '+(bad.q||''),'error'); return; }
  }
  const need={}; items.forEach(x=>{ const k=osKey(x.c,x.b); need[k]=(need[k]||0)+x.n; });
  const over=Object.entries(need).find(([k,n])=>n>((_osRows[k]?.qty_left)||0));
  if(over){ toast('العدد أكبر من المتبقي: '+over[0].replace('|',' '),'error'); return; }
  const tot=items.reduce((a,x)=>a+x.n,0);
  if(!(await bbConfirm('تأكيد '+OS_KIND[kind]+(tot?' ('+tot+' قنينة) من الرصيد الخارجي':'')+(bookN?((tot?' + ':' ')+bookN+' «تجهيز بكتاب» (قيد فقط)'):'')+(patient?' للمريض «'+patient+'»':'')+(hosp?' إلى «'+hosp+'»':'')+(book?'\nكتاب رقم '+book:'')+(kind==='destroy'?'\nالسبب: '+note:'')+'؟'))) return;
  _osBusy=true; load(true);
  try{
    // قيود «تجهيز بكتاب» أولاً (لا تمس الرصيد): فشلها لا يترك سحباً ناقصاً
    for(let i=0;i<bookN;i++){
      const{data:bd,error:be}=await db.from('dispatch_book_records').insert({record_date:osToday(),patient:patient,hospital:hosp,comp:OS_BOOK}).select().single();
      if(be) throw new Error(be.message+(/dispatch_book_records|relation|does not exist/i.test(be.message||'')?' — شغّل SQL جدول «التجهيز بكتاب» في Supabase':''));
      try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'dispatch_book_records',record_id:bd?.id||null,new_values:{patient:patient,hospital:hosp,type:OS_BOOK,source:'الرصيد الخارجي'}}); }catch(e){}
    }
    // الدم الكامل/المضغوط/المفلتر رقم واحد: نوحّد الأسطر الثلاثة قبل الخصم ثم نعيد مساواتها بعده
    const _wbB=[...new Set(items.filter(x=>osIsWB(x.c)).map(x=>x.b))], _wbOld={}; _wbB.forEach(b=>_wbOld[b]=osLeft('دم كامل',b));
    for(const x of items.filter(x=>osIsWB(x.c))){ await osSetWB(x.b,_wbOld[x.b],[x.c]); }
    if(_wbB.length) await osLoadRows();
    let calls=[{items,note}];
    if(kind==='hand'){
      const gm={};
      _oaRows.filter(r=>r.b&&r.n>0).forEach(r=>{ const key=r.h==='أخرى'?r.ho:r.h; const g=(gm[key]=gm[key]||{key,agg:{},nums:[]}); const kk=r.c+'|'+r.b; (g.agg[kk]=g.agg[kk]||{c:r.c,b:r.b,n:0}).n+=1; if(r.q) g.nums.push(r.c+' '+r.b+': '+r.q); });
      calls=Object.values(gm).map(g=>({items:Object.values(g.agg), note:(g.key||'')+(g.nums.length?((g.key?' | ':'')+'أرقام القناني: '+g.nums.join('؛ ')):'')}));
    }
    let _cd=0;
    for(const cl of calls){
      const{error}=await db.rpc('opening_dispatch_do',{p_kind:kind,p_items:cl.items,p_hosp:hosp,p_book:book,p_bdate:bdate||null,p_patient:patient,p_note:cl.note,p_date:osToday()});
      if(error) throw new Error((_cd?('جُهّز '+_cd+' قنينة قبل الخطأ (راجع الرصيد قبل إعادة المحاولة). '):'')+error.message);
      _cd+=cl.items.reduce((a,x)=>a+x.n,0);
    }
    for(const b of _wbB){ const used=items.filter(x=>osIsWB(x.c)&&x.b===b).reduce((a,x)=>a+x.n,0); await osLoadRows(); await osSetWB(b,Math.max(0,_wbOld[b]-used)); }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'opening_stock',record_id:null,new_values:{action:OS_KIND[kind]+' من رصيد خارجي',items:items.map(x=>x.c+' '+x.b+'×'+x.n).join('، '),hospital:hosp,patient,book_no:book,note}}); }catch(e){}
    toast('✅ تم ('+OS_KIND[kind]+') '+(tot?tot+' قنينة من الرصيد الخارجي':'')+(bookN?((tot?' + ':'')+bookN+' تجهيز بكتاب (قيد فقط)'):''),'success',5000);
    G('openingActModal').classList.remove('on');
    await osLoadRows(); osRender();
  }catch(e){ toast('⛔ '+(/غير كاف/.test(e.message||'')?'الرصيد الخارجي غير كاف (ربما تغيّر قبل قليل)':(osMissing(e)?'شغّل SQL الرصيد الخارجي المحدَّث أولاً':(e.message||e))),'error',8000); }
  finally{ _osBusy=false; load(false); }
}
