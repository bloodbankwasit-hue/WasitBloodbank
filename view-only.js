// ================================================================
// حساب «معاينة فقط»: كل قسم يظهر له كإحصائيات + أرشيف فقط (بدون شاشة العمل).
// الإحصائيات = نفس أرقام القسم (كم سُحب، كم بالانتظار...) والأرشيف = سجلات الفترة مع بحث. لا إضافة ولا تعديل.
// ================================================================
let _voKey=null, _voKind='day', _voAnchor=null, _voTab='stats', _voRes=null, _voTok=0;
const _VO_KINDS=[['day','يومي'],['week','أسبوعي'],['month','شهري'],['half','نصف سنوي'],['year','سنوي']];
function voEnsure(){
  if(G('voModal')) return;
  const m=document.createElement('div'); m.className='overlay'; m.id='voModal'; m.style.zIndex=7400;
  m.innerHTML=`<style>
    #voModal .vo-k{padding:6px 12px;border-radius:20px;background:#F3F4F6;cursor:pointer;font-weight:700;font-size:14px}
    #voModal .vo-k.on{background:#FCE7F3;color:#9D174D}
    #voModal .vo-t{padding:9px 18px;border-radius:10px;border:1.5px solid #E5E7EB;background:#fff;font-weight:800;cursor:pointer}
    #voModal .vo-t.on{background:#BE123C;color:#fff;border-color:#BE123C}
  </style>
  <div class="modal" style="width:min(940px,98vw);max-height:95vh;display:flex;flex-direction:column">
    <div class="modal-title" id="vo-title"></div>
    <div class="modal-body" style="overflow:auto;flex:1;min-width:0">
      <div style="background:#FEF3C7;border:1px solid #FCD34D;border-radius:10px;padding:6px 10px;font-size:13.5px;margin-bottom:10px">👁️ معاينة فقط — إحصائيات وأرشيف بدون أي إضافة أو تعديل</div>
      <div style="display:flex;gap:6px;margin-bottom:10px"><div class="vo-t" id="vo-tab-stats" onclick="voTab('stats')">📊 الإحصائيات</div><div class="vo-t" id="vo-tab-arch" onclick="voTab('arch')">🗂️ الأرشيف</div></div>
      <div id="vo-kinds" style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px"></div>
      <div id="vo-nav" style="display:flex;align-items:center;gap:10px;margin-bottom:10px"></div>
      <div id="vo-body"></div>
    </div>
    <div class="modal-foot"><button class="btn" onclick="G('voModal').classList.remove('on')"><i class="ti ti-x"></i> إغلاق</button></div>
  </div>`;
  document.body.appendChild(m);
}
async function voOpen(permKey){
  try{ await loadOneScript('home-stats.js'); }catch(e){ toast('تعذر تحميل الإحصائيات','error'); return; }
  voEnsure();
  const b=hsVisibleBlocks().find(x=>x.perm===permKey); if(!b){ toast('لا توجد معاينة لهذا القسم','warning'); return; }
  _voKey=permKey; _voTab='stats'; if(!_voAnchor) _voAnchor=_hsYmd(new Date());
  G('vo-title').innerHTML=b.icon+' '+esc(b.title)+' — معاينة';
  G('voModal').classList.add('on'); voRender();
}
function voTab(t){ _voTab=t; voRender(); }
function voKind(k){ _voKind=k; _voAnchor=_hsYmd(new Date()); voRender(); }
function voMove(d){ _voAnchor=hsShift(_voKind,_voAnchor,d); voRender(); }
async function voRender(){
  const b=hsVisibleBlocks().find(x=>x.perm===_voKey); if(!b) return;
  G('vo-tab-stats').classList.toggle('on',_voTab==='stats'); G('vo-tab-arch').classList.toggle('on',_voTab==='arch');
  G('vo-kinds').innerHTML=_VO_KINDS.map(([k,l])=>`<div class="vo-k ${k===_voKind?'on':''}" onclick="voKind('${k}')">${l}</div>`).join('');
  const r=hsRange(_voKind,_voAnchor);
  G('vo-nav').innerHTML=`<button class="btn" onclick="voMove(-1)">›</button><b style="min-width:180px;text-align:center">${r.from===r.to?fd(r.from):fd(r.from)+' ← '+fd(r.to)}</b><button class="btn" onclick="voMove(1)">‹</button>`;
  const body=G('vo-body'), tok=++_voTok;
  body.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  window._hsLists=[]; window._hsSrc=[];
  try{
    const res=await b.load(r); if(tok!==_voTok) return; _voRes=res;
    if(_voTab==='stats'){ body.innerHTML=_hsBlockHtml(b,res,null,false); body.querySelectorAll('.hs-namesbtn').forEach(x=>x.remove()); return; }
    const src=res.src||[];
    body.innerHTML=`<input id="vo-q" class="sinp" placeholder="🔎 بحث بالاسم أو رقم القنينة..." oninput="voFilter()" style="width:100%;margin-bottom:8px"><div id="vo-list"></div>`;
    if(!src.length){ G('vo-list').innerHTML='<div class="empty"><p>لا توجد سجلات بهذه الفترة</p></div>'; return; }
    await hsListFill(src.slice(0,1500),G('vo-list'));
    if(src.length>1500) G('vo-list').insertAdjacentHTML('afterbegin','<div style="color:#B45309;margin-bottom:6px">يُعرض أول 1500 سجل — ضيّق الفترة لرؤية الباقي</div>');
  }catch(e){ if(tok===_voTok) body.innerHTML='<div style="color:#B91C1C">تعذّر التحميل: '+esc(e.message||String(e))+'</div>'; }
}
function voFilter(){
  const q=(G('vo-q').value||'').trim().toLowerCase();
  document.querySelectorAll('#vo-list tbody tr').forEach(tr=>{ tr.style.display=(!q||tr.textContent.toLowerCase().includes(q))?'':'none'; });
}
