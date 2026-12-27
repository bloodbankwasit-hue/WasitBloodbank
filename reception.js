// ================================================================
// ID TYPE (نوع الهوية): national card (12 digits) or another document
// donors.id_type = null/'' → national card; otherwise the document name
// (for «أخرى» the name the user typed). The number stays in donors.national_id.
// ================================================================
// RC_ID_TYPES (type → label wording) is defined in index.html
function rcFitText(el){
  if(!el) return;
  const base = el.id==='rc-idother' ? 16 : 16.5;
  el.style.fontSize = base+'px';
  let sz = base;
  while(el.scrollWidth > el.clientWidth + 1 && sz > 8){ sz -= 0.5; el.style.fontSize = sz+'px'; }
}
function rcIdTypeChange(){
  const sel=G('rc-idtype'), nid=G('rc-nid'), oth=G('rc-idother'), lab=G('rc-nid-label');
  if(!sel||!nid) return;
  const v=sel.value;
  nid.value=''; if(oth) oth.value='';
  if(oth) oth.style.display = v==='__other' ? '' : 'none';
  if(v===''){
    lab.textContent='رقم البطاقة الوطنية';
    nid.placeholder='19XXXXXXXXXX'; nid.maxLength=12; nid.setAttribute('inputmode','numeric');
  } else {
    const nm = v==='__other' ? 'الهوية' : RC_ID_TYPES[v];
    lab.textContent = v==='__other' ? 'اسم ورقم الوثيقة' : 'رقم '+nm;
    nid.placeholder = v==='__other' ? 'اكتب رقم الوثيقة' : 'اكتب رقم '+nm;
    nid.maxLength=30; nid.setAttribute('inputmode','text');
  }
  rcFitText(nid);
}
function rcNidInput(el){
  const nat = !G('rc-idtype') || G('rc-idtype').value==='';
  if(nat) el.value = normDigits(el.value).replace(/[^0-9]/g,'');
  else    el.value = normDigits(el.value).replace(/[^A-Za-z0-9\-\/]/g,'').toUpperCase();
  rcFitText(el);
  donorSearch('nid', el.value);
}
// the id_type value to store: '' (national) | document name
function rcIdTypeValue(){
  const v=G('rc-idtype')?.value||'';
  if(v==='__other') return (G('rc-idother')?.value||'').trim();
  return v;
}
function rcSetIdType(t){
  const sel=G('rc-idtype'); if(!sel) return;
  t=(t||'').trim();
  const known = t==='' || [...sel.options].some(o=>o.value===t && o.value!=='__other');
  sel.value = known ? t : '__other';
  const nid=G('rc-nid'), keep=nid.value;
  rcIdTypeChange();
  nid.value=keep;
  if(!known && G('rc-idother')) G('rc-idother').value=t;
  rcFitText(nid); rcFitText(G('rc-idother'));
}

// ================================================================
// DONOR AUTOCOMPLETE — Smooth & Auto-fill
// ================================================================
let _acTimer = null;

// ── حماية ربط المتبرع (v356): لا يُربط تسجيل جديد بمتبرع قديم باسم/هوية مختلفة، ولا تُكتب هوية جديدة فوق هوية موجودة ──
function rcNameKey(s){ const t=String(s||'').replace(/\s+/g,' ').trim(); try{ return normalizeAr(t); }catch(e){ return t; } }
// نفس الاسم: تطابق تام، أو اختلاف كلمة واحدة فقط (خطأ إملائي) مع بقاء كلمتين مشتركتين على الأقل
function rcSameName(a,b){
  const x=rcNameKey(a).split(' ').filter(Boolean), y=rcNameKey(b).split(' ').filter(Boolean);
  if(!x.length||!y.length) return false;
  if(x.join(' ')===y.join(' ')) return true;
  const sy=new Set(y), common=x.filter(t=>sy.has(t)).length, mn=Math.min(x.length,y.length);
  return common>=Math.max(2,mn-1) && common>=Math.min(2,mn);
}
// هل يصح ربط التسجيل بهذا المتبرع؟  ok | name (الاسم لا يطابق) | nid (هويته المسجلة تختلف عن المكتوبة)
function rcLinkVerdict(donor,name,nid){
  if(!donor) return {ok:false,reason:'none'};
  if(!rcSameName(donor.full_name,name)) return {ok:false,reason:'name'};
  if(donor.national_id && nid && String(donor.national_id).trim()!==String(nid).trim()) return {ok:false,reason:'nid'};
  return {ok:true};
}
// المستخدم عدّل الاسم/الهوية بعد التعبئة التلقائية: نفكّ الربط ولا نعدّل سجل المتبرع القديم
function rcUnlinkIfEdited(field,val){
  const f=G('s-reception'); if(!f||!f.dataset.existingDonorId) return;
  let bad=false;
  if(field==='name') bad=!rcSameName(val,f.dataset.fName||'');
  else if(field==='nid') bad=!!(f.dataset.fNid) && String(val||'').trim()!==f.dataset.fNid;
  if(!bad) return;
  delete f.dataset.existingDonorId; f.dataset.hadIdType=''; const bn=G('rcFilledBanner'); if(bn) bn.classList.remove('show');
  try{ toast('ℹ️ تغيّر الاسم/الهوية بعد التعبئة — فُكّ الربط بالمتبرع القديم وسيُعامَل كتسجيل مستقل','info',4500); }catch(e){}
}

async function donorSearch(field, val){
  try{ rcUnlinkIfEdited(field,val); }catch(e){}
  const listId = 'ac-'+field;
  const list   = G(listId);
  if(!list) return;
  // Hide other lists
  ['ac-name','ac-nid','ac-mob'].filter(id=>id!==listId)
    .forEach(id=>{ const e=G(id); if(e) e.classList.remove('show'); });

  if(field==='mob'){ list.classList.remove('show'); return; }   // رقم الهاتف قد يتشاركه إخوة/أصدقاء: لا يُعبّأ ولا يُقترح منه متبرع (التدقيق بالاسم ورقم الهوية)
  const minLen = {name:3, nid:6, mob:7}[field]||3;
  if(!val||val.trim().length<minLen){ list.classList.remove('show'); return; }

  clearTimeout(_acTimer);
  _acTimer = setTimeout(async()=>{
    try{
      let data=null;
      if(IS_ONLINE){
        let q = db.from('donors')
          .select('id,full_name,birth_year,gender,mother_name,national_id,id_type,mobile,address,occupation,donor_number')
          .eq('is_deleted',false).limit(6);
        if(field==='name') q=q.ilike('full_name','%'+val.trim().replace(/ة/g,'ه')+'%');
        if(field==='nid')  q=q.eq('national_id',val.trim());
        if(field==='mob')  q=q.eq('mobile',val.trim());
        try{ const r=await q; if(!r.error && !r._cached) data=r.data; }catch(e){}
      }
      // لا اتصال بالسيرفر: نبحث بالنسخة المحلية للمتبرعين
      if(data==null && window.bbm){ try{ data=await bbm.searchDonors(field,val,6); }catch(e){ data=null; } }
      if(!data||!data.length){ list.classList.remove('show'); return; }

      // Auto-fill immediately if single match (NID or mobile)
      if(data.length===1 && (field==='nid'||field==='mob')){
        // v356: إن كان الاسم مكتوباً أصلاً ولا يطابق صاحب هذه الهوية فلا نملأ فوقه (قد تكون الهوية مسجّلة خطأً على غيره)
        const _typed=(G('rc-name')?.value||'').trim();
        if(field==='nid' && _typed.length>=3 && !rcSameName(_typed,data[0].full_name)){
          list.classList.remove('show');
          try{ toast('⚠️ رقم الهوية مسجّل باسم «'+data[0].full_name+'» (متبرع '+(data[0].donor_number||'؟')+') ولا يطابق الاسم المكتوب — لم يُملأ تلقائياً. راجع الهوية','warning',9000); }catch(e){}
          return;
        }
        fillDonor(data[0]); return;
      }

      // Show compact list for multiple matches or name search
      list.innerHTML = data.map(d=>`
        <div class="ac-item" onmousedown="fillDonor(${JSON.stringify(d).replace(/"/g,'&quot;')})">
          <div class="ac-av">${esc(d.full_name.charAt(0))}</div>
          <div class="ac-info">
            <div class="ac-name">${esc(d.full_name)}</div>
            <div class="ac-sub">${esc(d.mobile||'—')} | ${esc(d.national_id||'—')}</div>
          </div>
        </div>`).join('');
      list.classList.add('show');
    }catch(e){ list.classList.remove('show'); }
  }, 250);
}

function fillDonor(d){
  if(G('rc-name'))  G('rc-name').value = d.full_name||'';
  if(G('rc-by'))    G('rc-by').value   = d.birth_year||'';
  if(G('rc-gen'))   G('rc-gen').value  = d.gender||'ذكر';
  if(G('rc-mom'))   G('rc-mom').value  = d.mother_name||'';
  if(G('rc-nid'))   G('rc-nid').value  = d.national_id||'';
  rcSetIdType(d.id_type||'');
  if(G('rc-mob'))   G('rc-mob').value  = d.mobile||'';
  if(G('rc-addr'))  G('rc-addr').value = d.address||'';
  if(G('rc-job'))   G('rc-job').value  = d.occupation||'';
  if(G('rc-donornum')) G('rc-donornum').value = d.donor_number||'تلقائي';
  calcRcAge();

  // Mark as returning donor
  const form=G('s-reception');
  if(form){ form.dataset.existingDonorId=d.id; form.dataset.hadIdType=d.id_type?'1':''; form.dataset.fName=d.full_name||''; form.dataset.fNid=(d.national_id||'').trim(); }

  // Show filled banner with blood type if known
  const banner=G('rcFilledBanner');
  const txt=G('rcFilledText');
  if(banner&&txt){
    const btLabel = d.blood_type ? ` | فصيلة: ${d.blood_type}` : '';
    txt.textContent='✅ متبرع معروف: '+d.full_name+btLabel;
    banner.classList.add('show');
  }

  // Close all lists
  ['ac-name','ac-nid','ac-mob'].forEach(id=>{ const e=G(id); if(e) e.classList.remove('show'); });

  // Run both safety checks the instant a suggestion is picked, and pop a centered, hard-to-miss
  // modal right away if either applies — this is on top of (not instead of) the inline banners,
  // which stay as the ongoing indicator while the form is open and still catch a name typed by
  // hand without ever picking a suggestion.
  checkDonorSafetyOnSelect(d);
}

// Finds a matching donor for when the staff typed the name by hand instead of picking a
// suggestion from the list — without this, a manually-typed name that matches an existing
// donor silently creates a SECOND, separate donor record (same person, new id), which then
// breaks every check that depends on donor_id (the donation interval, blood-type history...).
// Matching is tiered by confidence, from strongest to weakest, and stops at the first hit:
//   1) exact national_id match
//   2) exact mobile match
//   3) normalized name match AND matching birth year together (never name alone — a shared
//      name is common in Iraq and must not silently merge two different people)
async function _findExistingDonorFallback(nm, by, nid, mob){
  if(nid){
    const{data}=await db.from('donors').select('id,full_name,donor_number,blood_type').eq('is_deleted',false).eq('national_id',nid).limit(1);
    if(data&&data.length) return Object.assign({_via:'nid'},data[0]);
  }
  if(nm && by){
    const firstWord=nm.trim().split(/\s+/)[0];
    if(firstWord.length>2){
      const{data}=await db.from('donors').select('id,full_name,birth_year,donor_number,blood_type,national_id')
        .eq('is_deleted',false).eq('birth_year',by).ilike('full_name','*'+firstWord+'*').limit(20);
      if(data&&data.length){
        const norm=s=>normalizeAr((s||'').replace(/\s+/g,' '));
        const nmNorm=norm(nm);
        // v356: نفس الاسم والسنة لكن هويته المسجّلة تختلف عن المكتوبة = شخص آخر (اسم + هوية هما المعيار)، فلا نربط ولا نكتب فوق هويته
        const hit=data.find(r=>norm(r.full_name)===nmNorm && !(r.national_id && nid && String(r.national_id).trim()!==String(nid).trim()));
        if(hit) return hit;
      }
    }
  }
  return null;
}

// The one place that actually queries rejected_donors — used both by the live-typing check
// (checkRejectedName) and by the immediate on-select check below, so they can never drift out
// of sync with each other.
// v346: قائمة المرفوضين مؤقتاً السارين: كانت تُسحب كاملة (حتى 2000 صف) مع كل فحص اسم. الآن تُسحب مرة ثم في كل فحص نسأل السيرفر عن «التغييرات منذ آخر مرة» فقط (حيّ ودقيق)، وكاملة كل ساعة أو إن لم يوجد عمود updated_at.
let _tmpRej=null;
async function _tempRejList(NEW){
  const cols=NEW+',id,is_deleted,updated_at';
  const liveRows=()=>[..._tmpRej.map.values()].filter(x=>x && !x.is_deleted && x.rejection_type==='مؤقت' && !x.lifted_at);
  const mx=(a,b)=>(!a||(b&&b>a))?b:a;
  // v358: القائمة الكاملة تُحفظ محلياً (تبقى عبر إعادة فتح الصفحة) وتُجدَّد كاملة كل 6 ساعات؛ بين ذلك نسأل عن «التغييرات منذ آخر مرة» فقط
  if(!_tmpRej){ try{ const sv=JSON.parse(localStorage.getItem('bb_tmprej')||'null'); if(sv && sv.wm && Array.isArray(sv.rows) && Date.now()-sv.full<6*3600e3) _tmpRej={map:new Map(sv.rows.map(x=>[String(x.id),x])),wm:sv.wm,full:sv.full}; }catch(e){} }
  const _save=()=>{ try{ localStorage.setItem('bb_tmprej',JSON.stringify({wm:_tmpRej.wm,full:_tmpRej.full,rows:[..._tmpRej.map.values()].filter(x=>x&&!x.is_deleted&&x.rejection_type==='مؤقت'&&!x.lifted_at)})); }catch(e){} };
  if(_tmpRej && _tmpRej.wm && Date.now()-_tmpRej.full<6*3600e3){
    const since=new Date(Date.parse(_tmpRej.wm)-2*60e3).toISOString();
    const d=await db.from('rejected_donors').select(cols).eq('rejection_type','مؤقت').gt('updated_at',since).limit(2000);
    if(!d.error && d.data){ d.data.forEach(x=>{ _tmpRej.map.set(String(x.id),x); _tmpRej.wm=mx(_tmpRej.wm,x.updated_at); }); if(d.data.length) _save(); return liveRows(); }
    _tmpRej=null;
  }
  let t=await db.from('rejected_donors').select(cols).eq('is_deleted',false).eq('rejection_type','مؤقت').is('lifted_at',null).limit(2000);
  if(t.error){   // لا يوجد عمود updated_at بعد: الاستعلام القديم كما كان
    const o=await db.from('rejected_donors').select(NEW).eq('is_deleted',false).eq('rejection_type','مؤقت').is('lifted_at',null).limit(2000);
    return (!o.error && o.data)?o.data:null;
  }
  const map=new Map(); let wm=null; (t.data||[]).forEach(x=>{ map.set(String(x.id),x); wm=mx(wm,x.updated_at); });
  _tmpRej={map,wm,full:Date.now()}; _save();
  return liveRows();
}
async function _queryRejectedMatch(nm, nid, mob, donorId){
  nm=(nm||'').trim(); nid=(nid||'').trim(); mob=(mob||'').trim();
  const fw=nm.split(/\s+/)[0]||'', safe=s=>String(s).replace(/[^0-9A-Za-z\u0600-\u06FF_-]/g,'');
  const conds=[];
  // الاسم: أول كلمة مع تساهل بأشكال الحروف (أ/إ/آ/ا، ي/ى، ة/ه) عبر «_» = أي حرف واحد، كي لا يفوّت الفحص «أحمد» مقابل «احمد»
  if(nm.length>=3 && fw.length>=3) conds.push('full_name.ilike.*'+safe(fw).replace(/[أإآا]/g,'_').replace(/[يى]/g,'_').replace(/[ةه]/g,'_')+'*');
  if(nid.length>=3) conds.push('national_id.eq.'+safe(nid));
  if(bbRejMobKey(mob)) conds.push('mobile.eq.'+safe(mob));
  if(donorId) conds.push('donor_id.eq.'+safe(donorId));
  if(!conds.length) return null;
  if(!IS_ONLINE) return await checkRejectedOffline(nm, nid, mob, donorId);
  // المطابقة: ربط سجل المتبرع ← رقم البطاقة ← الموبايل ← الاسم (كلمات متجاورة). الرفض المؤقت المنتهي أو المرفوع لا يمنع.
  const NEW='full_name,rejection_reason,rejection_type,rejection_date,rejection_days,national_id,mobile,donor_id,lifted_at';
  const OLD='full_name,rejection_reason,rejection_type,rejection_date';
  let r=await db.from('rejected_donors').select(NEW).eq('is_deleted',false).or(conds.join(',')).limit(50);
  if(r.error){
    // أعمدة المدة/الهوية لم تُنشأ بعد (SQL لم يُشغَّل): نرجع للمطابقة بالاسم فقط كما كانت
    const nameOnly=conds.filter(c=>c.startsWith('full_name'));
    if(nameOnly.length) r=await db.from('rejected_donors').select(OLD).eq('is_deleted',false).or(nameOnly.join(',')).limit(50);
  }
  if(r.error) return await checkRejectedOffline(nm, nid, mob, donorId); // السيرفر لا يستجيب: نفحص النسخة المحلية بدل التجاوز بصمت
  let rows=r.data||[];
  // كل المرفوضين مؤقتاً السارين (عددهم قليل) تُفحص أسماؤهم محلياً بالمطابقة الدقيقة، فلا يفوت الفحص أي اختلاف بكتابة الاسم
  if(nm.length>=3 && !(NEW && r.error)){
    const tl=await _tempRejList(NEW); if(tl) rows=rows.concat(tl);
  }
  return bbRejFind(rows,{name:nm,nid,mob,donorId}) || null;
}
// عرض تنبيه الرفض (سبب + مدة) بشكل موحّد
function _showRejWarn(hit){
  const w=G('rejWarn'); if(!w) return;
  if(hit){
    G('rejWarnTitle').textContent='⛔ '+hit.full_name+' — '+(hit.rejection_type||'مرفوض');
    G('rejWarnReason').textContent='السبب: '+hit.rejection_reason+' — '+bbRejInfo(hit);
    w.classList.add('show');
  } else w.classList.remove('show');
}

async function checkDonorSafetyOnSelect(d){
  const nm=d.full_name||'', nid=d.national_id||'', mob=d.mobile||'';
  let rejHit=null, intervalResult=null;
  try{
    [rejHit, intervalResult] = await Promise.all([
      _queryRejectedMatch(nm, nid, mob, d.id||null),
      d.id ? checkDonationInterval(d.id) : Promise.resolve(null)
    ]);
  }catch(e){
    toast('⚠️ تعذّر التحقق من حالة هذا المتبرع — '+e.message,'error',8000);
    return;
  }

  // Update the inline banners/blocking state too (still needed for the save-time block and as
  // a persistent reminder while the form stays open).
  _showRejWarn(rejHit);
  const iw=G('intervalWarn');
  if(iw){
    if(intervalResult && !intervalResult.allowed){
      const remaining=intervalResult.required-intervalResult.diffDays;
      G('intervalWarnTitle').textContent='⛔ لا يمكن التبرع — آخر تبرع منذ '+intervalResult.diffDays+' يوم فقط';
      G('intervalWarnReason').textContent='المدة الدنيا بين التبرعات '+intervalResult.required+' يوماً — يتبقى '+remaining+' يوم للتمكن من التبرع (آخر تبرع: '+intervalResult.lastDate+')';
      iw.style.display='flex'; iw.dataset.blocked='1'; iw.dataset.req=String(intervalResult.required);
    } else { iw.style.display='none'; iw.dataset.blocked=''; }
  }

  // Centered popup — immediate, impossible to miss. Being مصاب/مرفوض always takes priority
  // over a timing issue, since it's the more serious reason and staff need to see it first.
  if(rejHit){
    window._rejPopKey=(rejHit.full_name||'')+'|'+(rejHit.rejection_date||'')+'|'+(rejHit.rejection_reason||'');
    showIntervalBlockModal('⛔ هذا الشخص مصاب / مرفوض من التبرع ('+(rejHit.rejection_type||'مرفوض')+') — السبب: '+rejHit.rejection_reason+' — '+bbRejInfo(rejHit));
  } else if(intervalResult && !intervalResult.allowed){
    const remaining=intervalResult.required-intervalResult.diffDays;
    showIntervalBlockModal('⛔ لا يمكن قبول تبرع هذا الشخص الآن — آخر تبرع له منذ '+intervalResult.diffDays+' يوم فقط (المطلوب '+intervalResult.required+' يوماً) — يتبقى '+remaining+' يوم.');
  }
}

function clearDonorFill(){
  const form=G('s-reception');
  if(form) delete form.dataset.existingDonorId;
  const banner=G('rcFilledBanner');
  if(banner) banner.classList.remove('show');
  if(G('rc-donornum')) fetchNextDonorNumberPreview();
  ['ac-name','ac-nid','ac-mob'].forEach(id=>{ const e=G(id); if(e) e.classList.remove('show'); });
}

document.addEventListener('click',e=>{
  if(!e.target.closest('.ac-wrap'))
    ['ac-name','ac-nid','ac-mob'].forEach(id=>{ const e2=G(id); if(e2) e2.classList.remove('show'); });
});

function newDonor(){
  G('rcPrintModal').classList.remove('on');
  G('rcSaveBtn').style.display='flex';
  resetReception();
  _lastDonation = null;
}

// WORKFLOW — RECEPTION (الاستقبال)
// ================================================================
function setupReception(){
  if(G('rc-date')) G('rc-date').value=fd(bbToday());
  if(G('rc-time')) G('rc-time').value=new Date().toTimeString().substring(0,5);
  fetchNextDonorNumberPreview();
}

// Preview-only: shows the donor sequence number this NEW donor will likely get (based on the
// highest donor_number currently on file). The real, final number is always assigned by the
// database sequence at the moment of saving — this is just a live estimate for the employee to see.
async function fetchNextDonorNumberPreview(){
  const el=G('rc-donornum');
  if(!el) return;
  if(G('s-reception')?.dataset?.existingDonorId) return; // an existing donor's real number is already shown
  try{
    const{data}=await db.from('donors').select('donor_number').order('donor_number',{ascending:false}).limit(1);
    const next=(data && data.length && data[0].donor_number) ? data[0].donor_number+1 : 1;
    el.value=next;
  }catch(e){ /* preview only — ignore failures */ }
}

function getHospName(){
  const v=G('rc-hosp')?.value.trim()||'';
  return v==='أخرى' ? (G('rc-hosp-other')?.value.trim()||'') : v;
}

function toggleRcPat(){
  const isTaw = G('rc-dtype').value==='طوعي';
  ['rc-pat-grp','rc-hosp-grp'].forEach(id=>{
    const e=G(id); if(e) e.style.display=isTaw?'none':'flex';
  });
}

function calcRcAge(){
  const by=parseInt(G('rc-by').value);
  if(by>1900&&by<2010) G('rc-age').value=(new Date().getFullYear()-by)+' سنة';
}

async function checkRejectedName(){
  const nm  = G('rc-name').value.trim();
  const nid = G('rc-nid')?.value.trim()||'';
  const mob = G('rc-mob')?.value.trim()||'';
  const hit = await _queryRejectedMatch(nm, nid, mob, G('s-reception')?.dataset?.existingDonorId||null);
  _showRejWarn(hit);
  // نافذة وسط الشاشة مرة واحدة لكل شخص مرفوض (لا تتكرر مع كل خروج من حقل)
  if(hit){ const k=(hit.full_name||'')+'|'+(hit.rejection_date||'')+'|'+(hit.rejection_reason||'');
    if(window._rejPopKey!==k){ window._rejPopKey=k; showIntervalBlockModal('⛔ هذا الشخص مرفوض ('+(hit.rejection_type||'مرفوض')+') — السبب: '+hit.rejection_reason+' — '+bbRejInfo(hit)); } }
  else window._rejPopKey=null;
}

// حماية الضغط المزدوج (v326): ضغطتان متتاليتان على «تأكيد القبول» كانتا تسجّلان قنينتين؛ الآن تُنفَّذ واحدة والثانية تُتجاهل حتى تنتهي الأولى
async function saveReception(){
  if(window._rcSaving) return;
  window._rcSaving=true;
  try{ await _saveReceptionRun(); } finally { window._rcSaving=false; }
}
async function _saveReceptionRun(){
  if(G('rejWarn').classList.contains('show')){
    toast('المتبرع مرفوض — لا يمكن المتابعة','error'); return;
  }
  // Block if the donation interval (DON_GAP) is not met (UI-detected case: donor picked from autocomplete)
  const _iw=G('intervalWarn');
  if(_iw && _iw.dataset.blocked==='1'){
    showIntervalBlockModal('⛔ لا يمكن الحفظ — لم تمر '+(_iw.dataset.req||DON_GAP.blood)+' يوماً على آخر تبرع لهذا المتبرع.');
    return;
  }
  const nm=G('rc-name').value.trim(), by=parseInt(G('rc-by').value);
  if(!nm||!by){ toast('يرجى تعبئة الاسم وسنة التولد','error'); return; }
  { const _e=bbIdLenError(G('rc-mob'))||bbIdLenError(G('rc-nid')); if(_e){ toast('⚠️ '+_e,'error',3500); return; } }
  const _mobVal=G('rc-mob')?.value.trim()||'';
  if(_mobVal && !/^07[0-9]{9}$/.test(_mobVal)){ toast('رقم الموبايل يجب أن يكون 11 رقم ويبدأ بـ 07','error'); return; }
  const _nidVal=G('rc-nid')?.value.trim()||'';
  const _idType=rcIdTypeValue();
  if(G('rc-idtype')?.value==='__other' && !_idType && _nidVal){ toast('اكتب اسم الهوية','error'); return; }
  if(!_idType && G('rc-idtype')?.value!=='__other'){
    if(_nidVal && _nidVal.length!==12){ toast('رقم البطاقة الوطنية يجب أن يكون 12 رقم','error'); return; }
  } else if(_nidVal && _nidVal.length<3){ toast('رقم الهوية قصير جداً','error'); return; }
  // فحص نهائي للرفض (اسم/بطاقة/موبايل/سجل المتبرع) حتى لو لم يمرّ الاسم بحقل الإدخال أو تغيّرت البطاقة بعده
  try{
    const _rh=await _queryRejectedMatch(nm,_nidVal,_mobVal,G('s-reception')?.dataset?.existingDonorId||null);
    if(_rh){ _showRejWarn(_rh); showIntervalBlockModal('⛔ لا يمكن الحفظ — هذا الشخص مرفوض ('+(_rh.rejection_type||'مرفوض')+') — السبب: '+_rh.rejection_reason+' — '+bbRejInfo(_rh)); return; }
  }catch(e){ console.log('save-time reject check:',e); }
  load(true);
  // Safety net: re-check by national ID / mobile even if no autocomplete suggestion was picked
  const _intervalBlock = await checkIntervalBeforeSave(G('rc-nid')?.value, G('rc-mob')?.value);
  if(_intervalBlock){ load(false); showIntervalBlockModal(_intervalBlock.message); return; }
  try{
    const btype = G('rc-btype')?.value;
    let bnum  = parseInt(G('rc-bnum')?.value)||null;
    const seqId = G('rc-bnum')?.dataset?.seqId;
    const poolId = G('rc-bnum')?.dataset?.poolId;
    if(!btype){ toast('يرجى اختيار نوع القنينة','error'); load(false); return; }
    // بدون اتصال: الرقم الظاهر معاينة فقط، والرقم الحقيقي يُحجز من السيرفر عند المزامنة
    if(!bnum && !IS_ONLINE && G('rc-bnum')?.dataset?.preview==='1') bnum=0;
    if(!bnum && !(bnum===0 && !IS_ONLINE)){  toast('يرجى اختيار نوع القنينة للحصول على الرقم','error'); load(false); return; }

    const payload = {
      full_name:nm, birth_year:by, gender:G('rc-gen').value,
      mother_name:G('rc-mom').value.trim()||null,
      national_id:G('rc-nid').value.trim()||null,
      id_type:(G('rc-nid').value.trim() && _idType) ? _idType : null,
      mobile:G('rc-mob').value.trim()||null,
      address:G('rc-addr').value.trim()||null,
      occupation:G('rc-job').value.trim()||null,
      donation_type:G('rc-dtype').value,
      patient_name:G('rc-pat').value.trim()||null,
      hospital_name:getHospName()||null,
      donation_date:bbToday(),
      donation_time:new Date().toTimeString().substring(0,5),
      existing_donor_id:G('s-reception')?.dataset?.existingDonorId||null,
      blood_pressure:G('rc-bp').value.trim()||null,
      pulse:parseInt(G('rc-pulse').value)||null,
      temperature:parseFloat(G('rc-temp').value)||null,
      weight:parseFloat(G('rc-weight').value)||null,
      hemoglobin:parseFloat(G('rc-hgb').value)||null,
      bottle_type:btype,
      bottle_number:bnum,
      seq_id:seqId,
      pool_id:poolId,
      created_by:SES?.user?.id
    };

    if(!IS_ONLINE || (typeof SYNC_RUNNING!=='undefined' && SYNC_RUNNING)){
      // بدون اتصال (أو أثناء المزامنة، حفاظاً على الترتيب): يُحفظ بالطابور + سجل محلي مؤقت (يراه السحب والمختبر) + تُطبع الأوراق بشكل طبيعي
      const _rnd=()=>Date.now().toString(36)+Math.random().toString(36).slice(2,7);
      if(payload.existing_donor_id && window.bbm){   // v356: نفس تحقق الربط بدون نت (من النسخة المحلية)
        try{ const _r=await bbm.runQuery('donors',[['select',['id,full_name,national_id']],['eq',['id',payload.existing_donor_id]],['limit',1]]); const _dd=_r&&_r.data&&_r.data[0];
          if(_dd){ const _v=rcLinkVerdict(_dd,nm,payload.national_id); if(!_v.ok){ payload.existing_donor_id=null; { const f=G('s-reception'); if(f) delete f.dataset.existingDonorId; } toast('⚠️ فُكّ الربط بمتبرع معروف لأن '+(_v.reason==='nid'?'رقم الهوية يختلف عن المسجّل له':'الاسم لا يطابق')+' — يُسجَّل كشخص مستقل','warning',7000); } }
        }catch(e){}
      }
      payload.local_id='local-'+_rnd();
      payload.local_donor_id = payload.existing_donor_id ? null : 'local-d-'+_rnd();
      payload.local_bn = G('rc-bnum')?.dataset?.local==='1' && bnum>0;
      payload.renewed_cycle = G('rc-bnum')?.dataset?.renewed==='1' && bnum>0;
      const _donorNoShown = parseInt(G('rc-donornum')?.value)||null;
      payload.donor_number_shown=_donorNoShown;
      await enqueueOp('reception', payload);
      if(payload.local_bn && window.bbm) { try{ await bbm.commitBN(seqKey(btype),bnum); }catch(e){} }
      const _now=new Date().toISOString();
      try{
        if(window.bbm) await bbm.addLocal({
          id:payload.local_id, donor_id:payload.existing_donor_id||payload.local_donor_id, bottle_type:btype, bottle_number:bnum||null,
          component_type:'دم كامل', donation_type:payload.donation_type, patient_name:payload.patient_name, hospital_name:payload.hospital_name,
          donation_date:payload.donation_date, donation_time:payload.donation_time, blood_pressure:payload.blood_pressure, pulse:payload.pulse,
          temperature:payload.temperature, weight:payload.weight, hemoglobin:payload.hemoglobin, status:'pending_draw', is_deleted:false,
          created_by:payload.created_by, created_at:_now, updated_at:_now
        }, payload.local_donor_id ? {
          id:payload.local_donor_id, full_name:nm, birth_year:by, gender:payload.gender, mother_name:payload.mother_name, national_id:payload.national_id,
          id_type:payload.id_type, mobile:payload.mobile, address:payload.address, occupation:payload.occupation, donor_number:_donorNoShown,
          is_deleted:false, created_at:_now, updated_at:_now } : null);
      }catch(e){ console.log('addLocal failed',e); }
      const q = await getPendingQueue();
      updateOfflineBar('offline', q.length+' عملية معلّقة');
      _lastDonation = {
        id:payload.local_id, donor_name:nm, bottle_number:bnum||'', bottle_type:btype, donor_number:_donorNoShown,
        donation_date:payload.donation_date, donation_time:payload.donation_time, birth_year:by, gender:payload.gender,
        mobile:payload.mobile||'', national_id:payload.national_id||'', id_type:payload.id_type||'', mother_name:payload.mother_name||'',
        address:payload.address||'', occupation:payload.occupation||'', donation_type:payload.donation_type, patient_name:payload.patient_name||'',
        hospital_name:payload.hospital_name||'', blood_pressure:payload.blood_pressure||'', pulse:payload.pulse||'', temperature:payload.temperature||'',
        weight:payload.weight||'', hemoglobin:payload.hemoglobin||'', expiry_date:''
      };
      // الاسم ينضم لاستمارة سحب الدم المحلية (تُغلق عند 10 أسماء وتُطبع بدون نت)
      let _formInfo=null;
      try{ _formInfo=bbofAssign(payload.local_id,btype,{full_name:nm,bottle_number:bnum||'',hospital_name:payload.hospital_name||'',patient_name:payload.patient_name||''}); }catch(e){ console.log('offline form assign failed',e); }
      toast('💾 حُفظ بدون اتصال — يمكنك الطباعة الآن، والإرسال تلقائي عند عودة الإنترنت'+(bnum?(' (رقم القنينة '+bnum+')'):''),'warning',6000);
      G('rcPrintModal').classList.add('on');
      { const eb=G('rcEditBtn'); if(eb) eb.style.display='none'; }
      resetReception();
      if(_formInfo && typeof colSchedulePopup==='function') colSchedulePopup(_formInfo, bbFormGroup(btype));
      G('rcSaveBtn').style.display='flex';
    } else {
      // Online: send directly
      // Check if existing donor selected via autocomplete — or, if not, whether one can be
      // found anyway (see _findExistingDonorFallback for why this matters).
      let existingId = G('s-reception')?.dataset?.existingDonorId;
      if(existingId){
        // v356: تحقّق أن المتبرع المرتبط هو نفسه الشخص المكتوب (اسماً وهوية) قبل أي تعديل على سجله
        const{data:_ld}=await db.from('donors').select('id,full_name,national_id').eq('id',existingId).limit(1);
        const _v=rcLinkVerdict(_ld&&_ld[0],nm,payload.national_id);
        if(!_v.ok){ existingId=null; { const f=G('s-reception'); if(f) delete f.dataset.existingDonorId; } toast('⚠️ فُكّ الربط بمتبرع معروف لأن '+(_v.reason==='nid'?'رقم الهوية يختلف عن المسجّل له':'الاسم لا يطابق المتبرع المرتبط')+' — يُسجَّل كشخص مستقل','warning',7000); }
      }
      if(!existingId){
        const fallbackMatch = await _findExistingDonorFallback(nm, by, payload.national_id, payload.mobile);
        if(fallbackMatch && fallbackMatch._via==='nid' && !rcSameName(fallbackMatch.full_name,nm)){
          throw new Error('رقم الهوية '+payload.national_id+' مسجّل لمتبرع باسم «'+fallbackMatch.full_name+'» (رقم '+(fallbackMatch.donor_number||'؟')+') ولا يطابق الاسم المكتوب «'+nm+'». لم يُحفظ شيء — راجع رقم الهوية.');
        }
        if(fallbackMatch){
          existingId = fallbackMatch.id;
          toast('ℹ️ تم التعرف على متبرع معروف تلقائياً: '+fallbackMatch.full_name,'info',4000);
        }
      }
      const _hadIdType = G('s-reception')?.dataset?.hadIdType==='1';
      let dn;
      if(existingId){
        // Update existing donor with any newly filled fields
        const updateFields = {};
        if(payload.mother_name)  updateFields.mother_name  = payload.mother_name;
        if(payload.national_id){ updateFields.national_id = payload.national_id; if(payload.id_type) updateFields.id_type = payload.id_type; else if(_hadIdType) updateFields.id_type = null; }
        if(payload.mobile)       updateFields.mobile        = payload.mobile;
        if(payload.address)      updateFields.address       = payload.address;
        if(payload.occupation)   updateFields.occupation    = payload.occupation;
        if(payload.birth_year)   updateFields.birth_year    = payload.birth_year;

        if(Object.keys(updateFields).length > 0){
          await db.from('donors').update(updateFields).eq('id', existingId);
        }
        dn = {id: existingId};
      } else {
        const{data:nd,error:de}=await db.from('donors').insert({
          full_name:payload.full_name, birth_year:payload.birth_year, gender:payload.gender,
          mother_name:payload.mother_name, national_id:payload.national_id,
          ...(payload.id_type?{id_type:payload.id_type}:{}),
          mobile:payload.mobile, address:payload.address, occupation:payload.occupation,
          created_by:payload.created_by
        }).select().single();
        if(de) throw de;
        dn = nd;
      }
      // The number on screen is only a preview: claim the real one atomically on the server right now (two PCs can
      // show the same number; the server hands each save a different one and skips numbers already in use).
      let claimed=false;
      { const shown=bnum;
        let{data:cl,error:cle}=await db.rpc('claim_bottle_number',{p_type:btype});
        // انتهى التسلسل لحظة الحفظ (مثلاً جهاز آخر أخذ الرقم الأخير): نجدّده تلقائياً من القالب ونعيد المحاولة مرة واحدة بدل أن يفشل الحفظ
        if(cle && /انتهى تسلسل/.test(cle.message||'')){ try{ const _rn=await seqAutoRenew(seqKey(btype)); if(_rn){ const _r2=await db.rpc('claim_bottle_number',{p_type:btype}); cl=_r2.data; cle=_r2.error; } }catch(x){} }
        if(!cle && cl && cl.number){ bnum=cl.number; claimed=true;
          if(bnum!==shown) toast('ℹ️ رقم القنينة صار '+bnum+' (الرقم '+shown+' كان مستخدماً)','info',6000); }
        else if(cle && /لا يوجد تسلسل/.test(cle.message||'') && bnum>0){ /* الدالة لا ترى التسلسل: نعتمد الرقم الظاهر ويُقدَّم العدّاد بعد الحفظ */ }
        else if(cle && !/claim_bottle_number|function|PGRST202/i.test(cle.message||'')) throw new Error(cle.message);
      }
      const{data:don,error:doe}=await db.from('blood_donations').insert({
        donor_id:dn.id, bottle_type:btype, bottle_number:bnum, donation_type:payload.donation_type,
        patient_name:payload.patient_name, hospital_name:payload.hospital_name,
        donation_date:payload.donation_date, donation_time:payload.donation_time,
        blood_pressure:G('rc-bp').value.trim()||null,
        pulse:parseInt(G('rc-pulse').value)||null,
        temperature:parseFloat(G('rc-temp').value)||null,
        weight:parseFloat(G('rc-weight').value)||null,
        hemoglobin:parseFloat(G('rc-hgb').value)||null,
        status:'pending_draw', created_by:payload.created_by
      }).select().single();
      if(doe){ if(claimed){ try{ await releaseBottleNumber(btype,bnum); }catch(x){ toast('⚠️ تعذر إرجاع الرقم '+bnum+' للمخزن (قد يُفقد من التسلسل): '+(x.message||x),'error',12000); } } setTimeout(()=>{ try{ db.rpc('bb_heal_numbers').then(()=>{},()=>{}); }catch(x){} },60000); throw doe; }
      try{ bbDupWarn(bnum,don.id); }catch(x){}
      // the donation joins the open collection form of its group (a new form opens automatically after 10 names)
      const formInfo = await bbAssignForm(don.id, btype);
      // بعد حفظ التبرع هذه الخطوات مستقلة عن بعضها (وكانت تُنفَّذ بالتسلسل) → تُنفَّذ معاً: التدقيق + استهلاك الرقم + جلب رقم الاستمارة
      let donorNumber = dn.donor_number;
      await Promise.all([
        (async()=>{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'blood_donations',record_id:don.id,new_values:{donor:nm,status:'pending_draw',bottle:bnum}}); })().catch(()=>{}),
        (async()=>{
          // Consume the bottle number: from the reuse pool if that's where it came from, otherwise advance the main sequence.
          if(claimed){ /* already consumed on the server */ }
          else if(payload.pool_id){
            // الحذف يجب أن ينجح وإلا يبقى الرقم بالمخزن ويُعرض لمتبرع ثانٍ: نتحقق من الخطأ ونعيد المحاولة مرة
            // نطلب الصفوف المحذوفة: حذف صفر صفوف (صلاحية/RLS) لا يُرجع خطأ لكنه يترك الرقم بالمخزن
            const _pd=async()=>{ const r=await db.from('bottle_number_pool').delete().eq('id', payload.pool_id).select('id'); if(r.error) return r.error; if(!r._queued && Array.isArray(r.data) && r.data.length===0) return {message:'لم يُحذف الصف'}; return null; };
            let pe=await _pd();
            if(pe) pe=await _pd();
            if(pe) toast('⚠️ الرقم '+bnum+' بقي بمخزن الأرقام المعادة — أبلغ المسؤول لتنظيفه','error',8000);
          } else if(payload.seq_id){
            await db.from('bottle_sequences')
              .update({current_number: bnum+1})
              .eq('id', payload.seq_id).lt('current_number', bnum+1);
          }
        })().catch(()=>{}),
        (async()=>{
          // donor_number: the insert returns it for a brand-new donor; for an existing donor dn has only {id}
          if(donorNumber==null){
            const{data:dRow}=await db.from('donors').select('donor_number').eq('id',dn.id).single();
            donorNumber = dRow?.donor_number ?? null;
          }
        })().catch(()=>{})
      ]);
      // Store for printing
      _lastDonation = {
        id:don.id,
        donor_name:nm, bottle_number:bnum,
        bottle_type:btype,
        donor_number:donorNumber,
        donation_date:payload.donation_date,
        donation_time:payload.donation_time,
        birth_year:by,
        gender:G('rc-gen').value,
        mobile:G('rc-mob').value.trim(),
        national_id:G('rc-nid').value.trim(),
        id_type:(G('rc-nid').value.trim() && _idType) ? _idType : '',
        mother_name:G('rc-mom').value.trim(),
        address:G('rc-addr').value.trim(),
        occupation:G('rc-job').value.trim(),
        donation_type:G('rc-dtype').value,
        patient_name:G('rc-pat').value.trim(),
        hospital_name:getHospName(),
        blood_pressure:G('rc-bp').value.trim(),
        pulse:G('rc-pulse').value,
        temperature:G('rc-temp').value,
        weight:G('rc-weight').value,
        hemoglobin:G('rc-hgb').value,
        expiry_date:'', // will calculate from bottle type
      };
      // Show print options as a centered popup instead of resetting the form
      G('rcPrintModal').classList.add('on');
      { const eb=G('rcEditBtn'); if(eb) eb.style.display=_lastDonation?.id?'':'none'; }
      // the form is cleared right away (behind the popup) so the next donor can be entered immediately;
      // _lastDonation keeps what the print / edit buttons need
      resetReception();
      G('rcSaveBtn').style.display='flex';
      toast('✅ تم الحفظ — رقم القنينة: '+bnum,'success',4000);
      if(formInfo && typeof colSchedulePopup==='function') colSchedulePopup(formInfo, bbFormGroup(btype));
    }
  }catch(e){toast('خطأ: '+e.message,'error',/مشكلة/.test(e.message||'')?14000:undefined);}
  finally{load(false);}
}

function resetReception(){
  { const f=G('s-reception'); if(f) delete f.dataset.existingDonorId; const bn=G('rcFilledBanner'); if(bn) bn.classList.remove('show'); }
  rcSetIdType('');
  { const f=G('s-reception'); if(f) f.dataset.hadIdType=''; }
  try{ bbAddrRemember(G('rc-addr')?.value); }catch(e){}
  ['rc-name','rc-by','rc-age','rc-mom','rc-nid','rc-mob','rc-addr','rc-job','rc-pat','rc-hosp','rc-hosp-other','rc-bp','rc-pulse','rc-temp','rc-weight','rc-hgb'].forEach(id=>{const e=G(id);if(e)e.value='';});
  const _ho=G('rc-hosp-other'); if(_ho) _ho.style.display='none';
  if(G('rc-date')){ const t=bbToday(); G('rc-date').value=fd(t); }
  if(G('rc-time')){ G('rc-time').value=new Date().toTimeString().substring(0,5); }
  fetchNextDonorNumberPreview();
  if(G('rc-btype')) G('rc-btype').value='';
  if(G('rc-bnum'))  { G('rc-bnum').value=''; G('rc-bnum').dataset.seqId=''; G('rc-bnum').dataset.poolId=''; }
  const iw2=G('intervalWarn'); if(iw2){ iw2.style.display='none'; iw2.dataset.blocked=''; }
  G('rc-dtype').value='طوعي';
  G('rejWarn').classList.remove('show');
  toggleRcPat();
}

// ================================================================
// اقتراح العناوين: كلما كتب الموظف حرفين فأكثر في «عنوان السكن» تُقترح عناوين مخزّنة سابقاً (حسب بداية أي كلمة، الأكثر استعمالاً أولاً)
// ================================================================
const BB_ADDR={rows:null,ts:0,loading:null};
const BB_ADDR_IDS=['rc-addr','ed-addr','f-addr'];
function _addrNorm(s){ return (typeof normalizeAr==='function'?normalizeAr(String(s||'')):String(s||'')).replace(/\s+/g,' ').trim(); }
async function bbAddrLoad(force){
  if(!force && BB_ADDR.rows && Date.now()-BB_ADDR.ts<600000) return BB_ADDR.rows;
  if(BB_ADDR.loading) return BB_ADDR.loading;
  BB_ADDR.loading=(async()=>{
    const cnt=new Map();
    // 1) النسخة المحلية للمتبرعين (فورية، وتعمل بدون نت) — هي المصدر الأول
    try{
      if(window.bbm && bbm.donorAddresses){
        const loc=await bbm.donorAddresses();
        if(loc && loc.length){ loc.forEach(x=>{ const k=_addrNorm(x.a); const o=cnt.get(k); if(o) o.n+=x.n; else cnt.set(k,{a:x.a,n:x.n,k}); }); BB_ADDR.rows=[...cnt.values()]; BB_ADDR.ts=Date.now(); BB_ADDR.loading=null; return BB_ADDR.rows; }
      }
    }catch(e){}
    // 2) لا توجد نسخة محلية بعد: من السيرفر مرتّبة (ترتيب ثابت حتى لا تتكرر/تضيع صفوف بين الدفعات)
    try{
      for(let from=0; from<60000; from+=1000){
        const r=await db.from('donors').select('address').eq('is_deleted',false).order('id',{ascending:true}).range(from,from+999);
        if(r.error||!r.data) break;
        r.data.forEach(x=>{ const a=String(x.address||'').replace(/\s+/g,' ').trim(); if(a.length<2) return; const k=_addrNorm(a); const o=cnt.get(k); if(o) o.n++; else cnt.set(k,{a,n:1,k}); });
        if(r.data.length<1000) break;
      }
    }catch(e){}
    BB_ADDR.rows=[...cnt.values()]; BB_ADDR.ts=Date.now(); BB_ADDR.loading=null; return BB_ADDR.rows;
  })();
  return BB_ADDR.loading;
}
function bbAddrRemember(a){
  a=String(a||'').replace(/\s+/g,' ').trim(); if(a.length<2||!BB_ADDR.rows) return;
  const k=_addrNorm(a), o=BB_ADDR.rows.find(r=>r.k===k); if(o) o.n++; else BB_ADDR.rows.push({a,n:1,k});
}
(function(){
  let box=null, cur=null;
  function hide(){ if(box) box.style.display='none'; }
  function ensure(){
    if(box) return box;
    box=document.createElement('div'); box.id='bb-addr-list';
    box.style.cssText='position:absolute;z-index:99999;background:#fff;border:1px solid #D1D5DB;border-radius:10px;box-shadow:0 6px 18px rgba(0,0,0,.15);max-height:220px;overflow:auto;display:none;direction:rtl';
    document.body.appendChild(box); return box;
  }
  async function show(el){
    cur=el; const q=_addrNorm(el.value);
    if(q.length<2){ hide(); return; }
    const rows=await bbAddrLoad();
    if(cur!==el || _addrNorm(el.value)!==q) return;
    const starts=[], has=[];
    rows.forEach(r=>{ if(r.k===q) return; if(r.k.startsWith(q)) starts.push(r); else if((' '+r.k).includes(' '+q)) has.push(r); });
    const by=(a,b)=>b.n-a.n || a.a.length-b.a.length;
    const list=starts.sort(by).concat(has.sort(by)).slice(0,7);
    if(!list.length){ hide(); return; }
    const b=ensure(), rc=el.getBoundingClientRect();
    b.style.left=(rc.left+window.scrollX)+'px'; b.style.top=(rc.bottom+window.scrollY+2)+'px'; b.style.width=rc.width+'px';
    b.innerHTML=list.map((r,i)=>'<div class="bb-addr-it" data-i="'+i+'" style="padding:10px 12px;border-bottom:1px solid #F3F4F6;cursor:pointer;font-size:15px">'+esc(r.a)+'</div>').join('');
    b._list=list; b.style.display='block';
  }
  document.addEventListener('input',e=>{ const t=e.target; if(t&&BB_ADDR_IDS.includes(t.id)) show(t); });
  document.addEventListener('focusin',e=>{ const t=e.target; if(t&&BB_ADDR_IDS.includes(t.id)) bbAddrLoad(); });
  document.addEventListener('mousedown',e=>{
    const it=e.target&&e.target.closest&&e.target.closest('.bb-addr-it');
    if(it&&box&&cur){ e.preventDefault(); const r=box._list[+it.dataset.i]; if(r){ cur.value=r.a; cur.dispatchEvent(new Event('change',{bubbles:true})); } hide(); return; }
    if(!(e.target&&BB_ADDR_IDS.includes(e.target.id))) hide();
  });
  document.addEventListener('keydown',e=>{ if(e.key==='Escape'||e.key==='Enter') hide(); });
})();

// ترميم تلقائي: أي رقم ضاع بين أرقام مستخدمة (حفظ فاشل) يرجع للمخزن (الدالة bb_heal_numbers بالسيرفر؛ تتجاهل الخطأ لو غير منشأة)
try{ setTimeout(()=>{ try{ db.rpc('bb_heal_numbers').then(()=>{},()=>{}); }catch(x){} },8000); }catch(x){}
