// ================================================================
// FORMS VIEW — عرض الاستمارات المشترك لوحدات العمل (السحب، ثم التصنيف والفيروسات والفصل)
// الاستمارة = مجموعة حتى 10 أسماء (نفس استمارة السحب A4). كل وحدة تعرض الاستمارة وأسماءها بألوان:
//   أخضر = جاهز لعملي  |  إطار أحمر = غير جاهز بعد  |  رمادي ✓ = أنجزته هذه الوحدة  |  أحمر مظلل = خرج (تالف/مرفوض...) مع السبب
// عند انتهاء كل أسماء الاستمارة من عمل الوحدة تنتقل لأرشيفها، وقلم تعديل عمل الوحدة (يسار كل اسم) متاح دائماً حتى بعد زمن طويل.
// كل وحدة تمرّر إعدادات cfg: { unit, host, groups, chk, onSel, bigBottle, stateOf(m), workDate(m), sub(m), actions(m,st,ctx),
//                              bulkBar(), legacy() }
// ================================================================
const FV = (function(){
  const units = {};
  const GN = new Proxy({A:'قديمة'},{ get:(o,k)=>{ if(typeof k!=='string') return o[k]; if(k==='A') return o.A; return (typeof bbFormGroupName==='function'?bbFormGroupName(k):'')||o[k]; } });
  const esc2 = s => (typeof esc==='function' ? esc(s) : String(s==null?'':s));
  const dfmt = v => (typeof bbDmy==='function' ? bbDmy(v) : '');   // DD/MM/YYYY
  const today = () => new Date().toLocaleDateString('en-CA');

  (function css(){
    if(document.getElementById('fv-css')) return;
    const s=document.createElement('style'); s.id='fv-css';
    s.textContent=`
.fv-top{display:flex;flex-direction:column;gap:8px;margin-bottom:10px}
.fv-search{width:100%;padding:10px 12px;border:1px solid #D1D5DB;border-radius:10px;font-size:15px}
.fv-tabs{display:flex;gap:6px}.fv-tabs button{flex:1;justify-content:center}
.fv-card{display:flex;align-items:center;gap:10px;padding:12px 14px;border:1px solid #E5E7EB;border-radius:12px;background:#fff;margin-bottom:8px;cursor:pointer}
.fv-no{min-width:54px;text-align:center;font-weight:800;font-size:19px;color:#BE123C}
.fv-mid{flex:1;min-width:0}.fv-mid b{font-size:16px}.fv-sub{font-size:13px;color:#6B7280;margin-top:2px}
.fv-badges{display:flex;gap:4px;flex-wrap:wrap;justify-content:flex-end;max-width:46%}
.fv-b{font-size:12.5px;font-weight:700;padding:3px 8px;border-radius:999px;white-space:nowrap}
.fv-b.g{background:#DCFCE7;color:#166534}.fv-b.r{background:#fff;color:#B91C1C;border:1.5px solid #DC2626}.fv-b.d{background:#F3F4F6;color:#4B5563}.fv-b.x{background:#FEE2E2;color:#991B1B}.fv-b.o{background:#DBEAFE;color:#1E40AF}
.fv-back{display:inline-flex;align-items:center;gap:6px;cursor:pointer;color:#BE123C;font-weight:700;margin-bottom:8px}
.fv-head{padding:10px 12px;background:#F9FAFB;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:10px;font-size:14.5px}
.fv-m.fv-ready{border:2px solid #16A34A !important}
.fv-m.fv-notready{border:2px solid #DC2626 !important;background:#fff}
.fv-m.fv-done{border:1px solid #D1D5DB !important;background:#F9FAFB}
.fv-m.fv-excl{border:2px solid #DC2626 !important;background:#FEE2E2}
.fv-m.fv-excl .fc-name,.fv-m.fv-excl .fc-sub.fv-nm{text-decoration:line-through}
.fv-m.fv-infected{border:2px solid #B91C1C !important;background:#FEF2F2}
.fv-b.inf{background:#B91C1C;color:#fff}
.fv-m .fc-act{display:flex;flex-direction:column;gap:6px;align-items:stretch;justify-content:center}
.fv-m .fc-act .btn{width:132px;min-height:38px;justify-content:center;text-align:center;white-space:nowrap;font-size:15px;padding:6px 8px;box-sizing:border-box}
.fv-m .fc-act .ibtn.fv-pen{width:auto;align-self:center}
.fv-st{font-size:13px;font-weight:700;margin-top:3px}
.fv-st.ready{color:#166534}.fv-st.notready{color:#6B7280}.fv-st.done{color:#4B5563}.fv-st.excl{color:#991B1B}.fv-st.infected{color:#B91C1C}`;
    document.head.appendChild(s);
  })();

  // قنينة مصابة (فحص موجب أو حالتها «مرفوض دائم»): تُعلَّم مصابة في كل الأقسام بدون زر عمل، ويبقى اسمها بالاستمارة
  const isInf = m => !!m && m.status!=='pending_draw' && m.exit_reason!=='medical_reject' && (m.status==='rejected_positive' || m.serology_result==='Positive');
  function effBase(u,m){
    const st=u.cfg.stateOf(m);
    if(!isInf(m)){
      // فحص الفايروسات السالب يظهر «سليم» بكل الأقسام (كما تظهر المصابة): وحدة الفحص تعرض نتيجتها بنفسها
      if(u.cfg.unit==='virology') return st;
      if(m.serology_result==='Negative' && m.status!=='pending_draw' && m.exit_reason!=='medical_reject' && st.k!=='excl' && st.t && !/سليم|سالب/.test(st.t))
        return Object.assign({},st,{t:st.t+' — ✅ الفحص سليم'});
      return st;
    }
    const why = m.serology_type ? ' ('+m.serology_type+')' : '';
    if(u.cfg.noInfect) return Object.assign({},st,{t:(st.t?st.t+' — ':'')+'🦠 مصابة'+why});
    return {k:'infected', t:'🦠 قنينة مصابة'+why+' — تذهب للإتلاف (لا يُعمل عليها)'};
  }
  // الفصيلة متى تحددت تظهر بكل الأقسام (وحدة التصنيف تعرضها بنفسها) — نص فقط، لا تغيّر حالة البطاقة
  function eff(u,m){
    const st=effBase(u,m);
    if(!m || !m.blood_type || u.cfg.unit==='classification' || m.status==='pending_draw' || m.exit_reason==='medical_reject' || !st.t || st.t.indexOf('الفصيلة')>=0) return st;
    return Object.assign({},st,{t:st.t+' — 🩸 الفصيلة: '+m.blood_type});
  }
  function scrollTopHost(u){
    try{
      const h=G(u.cfg.host); if(!h) return;
      let p=h.parentElement;
      while(p){ if(p.scrollHeight>p.clientHeight+2 && /auto|scroll/.test(getComputedStyle(p).overflowY)) p.scrollTop=0; p=p.parentElement; }
      h.scrollIntoView({block:'start'});
      window.scrollTo&&window.scrollTo(0,0);
    }catch(e){}
  }
  async function rpc(fn,args){ const r=await db.rpc(fn,args||{}); if(r.error) throw r.error; return r.data; }

  // ===== v347: أسماء الاستمارات «بالتغيير فقط» =====
  // كان كل فتح/إجراء يعيد تحميل أسماء كل الاستمارات (نحو 60 استمارة ≈ 330 KB) فاستهلك معظم حصة Supabase.
  // الآن: تحميل كامل مرة واحدة لكل استمارة (وكل ساعة كإجراء احتياطي)، ثم في كل عرض نسأل السيرفر فقط عن القنينات التي تغيّرت
  // منذ آخر مرة (updated_at) وندمجها. الاستمارات التي سبق فتحها (الأرشيف) تبقى في الذاكرة ما دام الجهاز مفتوحاً.
  // بلا اتصال أو مع عمليات معلّقة: الطريقة القديمة (النسخة المحلية) كما كانت.
  const MC_FULL_EVERY=6*60*60e3, MC_FULL_SAFE=60*60e3, MC_DELTA_LIMIT=3000;   // v370: الست ساعات فقط إن كان «كاشف الخروج» (bb_exits_since) يعمل؛ وإلا ساعة كما كان (الصفوف المحذوفة لا يراها استعلام الفرق)   // v361: تحميل كامل احتياطي كل 6 ساعات (كان كل ساعة؛ التغييرات تُلتقط بالفرق updated_at)
  const MC_COLS='id,collection_form_id,donor_id,bottle_number,bottle_type,donation_type,status,is_deleted,exit_reason,draw_date,donation_date,blood_type,bottle_note,hospital_name,patient_name,created_at,component_type,parent_donation_id,serology_result,serology_type,expiry_date,campaign_name,not_separated,updated_at';
  // v365: حفظ ذاكرة أسماء الاستمارات على الجهاز (IndexedDB مستقلة) كي لا تُحمَّل من جديد عند فتح التطبيق: تُحمَّل من الجهاز ثم تأتي التغييرات فقط (updated_at).
  //   تُهمَل النسخة المحفوظة إن مضى عليها أكثر من MC_FULL_EVERY أو اختلف المستخدم أو الأعمدة، فيعمل التحميل الكامل كما كان. الحقول المشتقة (تبدأ بـ _) لا تُحفظ.
  const MC_VER=1, MC_PERSIST_MS=15000;
  const MC_STORE={
    _p:null,
    open(){ return this._p||(this._p=new Promise((res,rej)=>{ const r=indexedDB.open('bb_mc',1); r.onupgradeneeded=()=>{ r.result.createObjectStore('kv'); }; r.onsuccess=()=>res(r.result); r.onerror=()=>rej(r.error); })); },
    async get(k){ const d=await this.open(); return new Promise((res,rej)=>{ const q=d.transaction('kv').objectStore('kv').get(k); q.onsuccess=()=>res(q.result); q.onerror=()=>rej(q.error); }); },
    async set(k,v){ const d=await this.open(); return new Promise((res,rej)=>{ const tx=d.transaction('kv','readwrite'); tx.objectStore('kv').put(v,k); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); },
    async del(k){ const d=await this.open(); return new Promise((res,rej)=>{ const tx=d.transaction('kv','readwrite'); tx.objectStore('kv').delete(k); tx.oncomplete=()=>res(); tx.onerror=()=>rej(tx.error); }); }
  };
  const mcUid=()=>{ try{ return (typeof SES!=='undefined'&&SES&&SES.user&&SES.user.id)||''; }catch(e){ return ''; } };
  function mkMemberCache(pkey){
    const S={mem:new Map(),known:new Set(),wm:null,dwm:null,full:0,chain:Promise.resolve(),loaded:false,dirty:false,pt:null,ex:null};
    const fullEvery=()=>S.ex===true?MC_FULL_EVERY:MC_FULL_SAFE;
    async function loadSaved(deps){
      S.loaded=true; if(!pkey || typeof indexedDB==='undefined') return;
      try{
        const v=await MC_STORE.get(pkey); const now=deps.now();
        let fl=0; try{ fl=+localStorage.getItem('bb_mc_flush')||0; }catch(e){}   // زر ↻ يمسح النسخة المحفوظة: ما حُفظ قبل آخر ضغطة لا يُستعمل
        if(!v || v.ver!==MC_VER || v.cols!==MC_COLS || v.uid!==mcUid() || !v.wm || !Array.isArray(v.mem) || !Array.isArray(v.known) || !(v.full>0) || v.full>now+60e3 || now-v.full>=(v.ex===1?MC_FULL_EVERY:MC_FULL_SAFE) || (fl && v.full<=fl)) return;
        S.mem=new Map(v.mem.map(m=>[m.id,m])); S.known=new Set(v.known); S.wm=v.wm; S.dwm=v.dwm||null; S.full=v.full; S.ex=v.ex===1?true:null;
      }catch(e){}
    }
    function persist(){
      if(!pkey || !S.wm || typeof indexedDB==='undefined') return;
      S.dirty=true; if(S.pt) return;
      S.pt=setTimeout(async()=>{
        S.pt=null; if(!S.dirty || !S.wm) return; S.dirty=false;
        try{
          const mem=[]; S.mem.forEach(m=>{ const o={}; for(const k in m){ if(k.charAt(0)!=='_') o[k]=m[k]; } mem.push(o); });
          await MC_STORE.set(pkey,{ver:MC_VER,cols:MC_COLS,uid:mcUid(),wm:S.wm,dwm:S.dwm,full:S.full,ex:S.ex===true?1:0,known:[...S.known],mem});
        }catch(e){}
      },MC_PERSIST_MS);
    }
    const cmp=(a,b)=>{ const x=Date.parse(a.created_at)||0, y=Date.parse(b.created_at)||0; return x!==y ? x-y : String(a.created_at||'').localeCompare(String(b.created_at||'')); };
    async function fetchForms(list,deps){
      for(let i=0;i<list.length;i+=40){ const part=list.slice(i,i+40); const rows=await deps.members(part); (rows||[]).forEach(m=>S.mem.set(m.id,m)); part.forEach(f=>S.known.add(f)); }
    }
    async function run(ids,deps,wantKids){
      if(!(await deps.usable())) return null;
      const now=deps.now();
      if(!S.wm && !S.loaded) await loadSaved(deps);
      if(!S.wm || now-S.full>fullEvery()){
        const wm0=await deps.maxWm(); if(!wm0) return null;
        let d0=null; try{ d0=await deps.donorsMaxWm(); }catch(e){}
        S.mem=new Map(); S.known=new Set(); await fetchForms(ids,deps); S.wm=wm0; S.dwm=d0; S.full=now;
        S.ex=null; if(deps.exits){ try{ await deps.exits(new Date(now).toISOString()); S.ex=true; }catch(e){ if(e&&e.missing) S.ex=false; } }   // فحص واحد خفيف عند كل تحميل كامل: هل «كاشف الخروج» منشأ؟ (يحدّد الفاصل بين التحميلات الكاملة)
        persist();
      } else {
        const fresh=ids.filter(f=>!S.known.has(f)); if(fresh.length){ await fetchForms(fresh,deps); persist(); }   // الاستمارات الجديدة أولاً ثم التغييرات (الأحدث تُطبَّق آخراً)
        const since=new Date(Date.parse(S.wm)-(deps.overlapMs!=null?deps.overlapMs:2*60e3)).toISOString();
        const rows=await deps.delta(since);   // كل سجل تغيّر (بلا تصفية) كي نرى أيضاً من خرج من الاستمارة أو صار مكوّناً فرعياً
        if(rows.length>=MC_DELTA_LIMIT){ S.wm=null; return run(ids,deps,wantKids); }   // تغييرات كثيرة: تحميل كامل
        const prevWm=S.wm; let mx=S.wm; const kidParents=new Set();
        for(const r of rows){
          if(r.updated_at && r.updated_at>mx) mx=r.updated_at;
          if(r.parent_donation_id){ S.mem.delete(r.id); kidParents.add(r.parent_donation_id); continue; }   // مكوّن فرعي: ليس عضواً بالاستمارة، لكن يغيّر حالة أصله
          if(r.collection_form_id==null || !(!r.is_deleted || r.exit_reason==='medical_reject')){ S.mem.delete(r.id); continue; }
          const d=r.donors||{}, m={...r}; delete m.donors; delete m.updated_at;
          m.form_id=m.collection_form_id; delete m.collection_form_id;
          m.full_name=d.full_name==null?null:d.full_name; m.gender=d.gender==null?null:d.gender; m.birth_year=d.birth_year==null?null:d.birth_year;
          S.mem.set(m.id,m);
        }
        // v370: من خرج من الاستمارة (سُحب/حُذف/نُقل) صفّه محذوف ناعماً فلا يراه استعلام الفرق أبداً (سياسة القراءة تخفيه): نسأل دالة خفيفة عن المحذوفين منذ العلامة
        if(deps.exits){
          try{ const gone=await deps.exits(since); (gone||[]).forEach(id=>S.mem.delete(id)); if(S.ex!==true){ S.ex=true; persist(); } }
          catch(e){ if(e&&e.missing){ if(S.ex!==false){ S.ex=false; } } else throw e; }   // الدالة غير منشأة بعد: نعمل كالسابق (تحميل كامل كل ساعة)؛ أي خطأ آخر: يُعاد التحميل الكامل
        }
        S.wm=mx; if(mx!==prevWm) persist();   // الصفوف المتداخلة (هامش دقيقتين) لا تغيّر شيئاً: لا نكتب على الجهاز إلا إذا تقدّمت العلامة
        // تعديل اسم/بيانات متبرع (جدول المتبرعين) لا يغيّر سجل القنينة: نجلب المتبرعين المتغيّرين فقط ونحدّث أسماءهم
        if(S.dwm){ try{
          const ds=await deps.donorsDelta(new Date(Date.parse(S.dwm)-2*60e3).toISOString()); let dm=S.dwm;
          if(ds.length){ const byD=new Map(); ds.forEach(d=>{ byD.set(d.id,d); if(d.updated_at && d.updated_at>dm) dm=d.updated_at; });
            S.mem.forEach(m=>{ const d=byD.get(m.donor_id); if(d){ m.full_name=d.full_name==null?null:d.full_name; m.gender=d.gender==null?null:d.gender; m.birth_year=d.birth_year==null?null:d.birth_year; } }); }
          if(dm!==S.dwm) persist(); S.dwm=dm;
        }catch(e){ S.dwm=null; } }
        if(wantKids) kidParents.forEach(p=>{ const m=S.mem.get(p); if(m) m._dmgChk=false; });
      }
      const by={}; ids.forEach(f=>{ by[f]=[]; });
      S.mem.forEach(m=>{ if(by[m.form_id]) by[m.form_id].push(m); });
      ids.forEach(f=>by[f].sort(cmp));
      return by;
    }
    return { reset(){ S.wm=null; S.mem=new Map(); S.known=new Set(); if(pkey){ try{ MC_STORE.del(pkey); }catch(e){} } },
      get(ids,deps,wantKids){
        const p=S.chain.then(()=>run(ids,deps,wantKids).catch(e=>{ S.wm=null; throw e; }));
        S.chain=p.catch(()=>{}); return p;
      } };
  }
  const MC=mkMemberCache('mc_v1');
  const MCDEPS={
    now:()=>Date.now(), _dates:true,
    async usable(){
      try{
        if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE) return false;
        if(typeof bbofHasPending==='function' && bbofHasPending()) return false;
        if(typeof getPendingQueue==='function'){ const q=await getPendingQueue(); if(q && q.length) return false; }
        return true;
      }catch(e){ return false; }
    },
    members:ids=>rpc('form_members',{p_forms:ids}),
    async maxWm(){ const r=await db.from('blood_donations').select('updated_at').order('updated_at',{ascending:false}).limit(1); if(r.error) throw r.error; return (r.data&&r.data[0]&&r.data[0].updated_at)||null; },
    async delta(since){
      const build=cols=>db.from('blood_donations').select(cols+',donors(full_name,gender,birth_year)').gt('updated_at',since).order('updated_at',{ascending:true}).limit(MC_DELTA_LIMIT);
      let r=await build(MC_COLS+(this._dates?',blood_type_date,serology_date':''));
      if(r.error && this._dates){ this._dates=false; r=await build(MC_COLS); }   // عمودا التاريخ غير موجودين بقاعدتك: تبقى فارغة كما تفعل الدالة
      if(r.error) throw r.error; return r.data||[];
    },
    async exits(since){ const r=await db.rpc('bb_exits_since',{p_since:since}); if(r.error){ const e=new Error(r.error.message||'bb_exits_since'); e.missing=(r.error.code==='PGRST202'||/could not find|bb_exits_since/i.test(r.error.message||'')); throw e; } return (r.data||[]).map(x=>(x&&typeof x==='object')?(x.id||x.bb_exits_since):x); },
    async donorsMaxWm(){ const r=await db.from('donors').select('updated_at').order('updated_at',{ascending:false}).limit(1); if(r.error) throw r.error; return (r.data&&r.data[0]&&r.data[0].updated_at)||null; },
    async donorsDelta(since){ const r=await db.from('donors').select('id,full_name,gender,birth_year,updated_at').gt('updated_at',since).limit(MC_DELTA_LIMIT); if(r.error) throw r.error; return r.data||[]; },
  };
  // أسماء مجموعة استمارات: من الذاكرة + التغييرات، وإلا الطريقة القديمة (دفعات من 40 عبر الدالة)
  async function membersByForm(u,ids){
    ids=(ids||[]).filter(Boolean); const by={};
    if(!ids.length) return by;
    let got=null; try{ got=await MC.get(ids,MCDEPS,!!(u&&u.cfg&&u.cfg.childDmg)); }catch(e){ got=null; }
    if(got) return got;
    const chunks=[]; for(let i=0;i<ids.length;i+=40) chunks.push(ids.slice(i,i+40));
    const parts=await Promise.all(chunks.map(c=>rpc('form_members',{p_forms:c})));
    parts.forEach(r=>(r||[]).forEach(m=>{ (by[m.form_id]=by[m.form_id]||[]).push(m); }));
    return by;
  }

  // وحدات المختبر تخفي أصل التريما وتدمج ناتجيه بقنينة واحدة (cfg.filter / cfg.dedup)
  function shape(u,list){
    const cfg=u.cfg; let out=list||[];
    if(cfg.filter) out=out.filter(m=>cfg.filter(m));
    if(cfg.dedup){ const seen=new Set(); out=out.filter(m=>{ const k=cfg.dedup(m); if(seen.has(k)) return false; seen.add(k); return true; }); }
    return out;
  }
  // قنينة مفصولة كل مكوّناتها تالفة (تلف أثناء الفصل): لا شيء يُفحص ولا يُصنَّف — تُعلَّم m._allDmg لتظهر «تالفة» بوحدات المختبر
  async function markAllDmg(u,lists){
    if(!u.cfg.childDmg) return;
    const ms=[].concat(...lists).filter(m=>m && m.status==='separated' && !m.parent_donation_id && m.bottle_type!=='تريما' && !m._dmgChk);   // v347: من فُحص سابقاً (ولم يتغير) لا يُعاد فحصه
    if(!ms.length) return;
    const ids=ms.map(m=>m.id), kids={};
    for(let i=0;i<ids.length;i+=100){
      const{data,error}=await db.from('blood_donations').select('parent_donation_id,status').in('parent_donation_id',ids.slice(i,i+100)).eq('is_deleted',false);
      if(error) return;   // تعذّر الجلب: نترك الحالة الافتراضية (لا نخمّن)
      (data||[]).forEach(k=>{ (kids[k.parent_donation_id]=kids[k.parent_donation_id]||[]).push(k.status); });
    }
    ms.forEach(m=>{ const k=kids[m.id]; m._allDmg = !!(k&&k.length&&k.every(x=>x==='damaged')); m._dmgChk=true; });
  }
  // الطبقة الثانية: أسماء استمارة واحدة فقط عند فتحها
  async function loadMembers(u,id){
    const ms=(await membersByForm(u,[id]))[id]||[];
    u.by[id]=shape(u,ms); await markAllDmg(u,[u.by[id]]);
  }
  let _ovMissing=false;   // دالة forms_overview غير موجودة بقاعدة البيانات → الطريقة القديمة
  async function loadDataOld(u){
    const forms = await rpc('forms_recent',{p_groups:u.cfg.groups,p_limit:u.limit||60}) || [];
    const ids = forms.map(f=>f.id), by = {};
    const mb=await membersByForm(u,ids); ids.forEach(id=>{ by[id]=shape(u,mb[id]||[]); });
    await markAllDmg(u,Object.values(by));
    u.forms = forms; u.by = by;
  }
  // الاستمارة تبقى كاملة (كل أسمائها) في كل قسم: تُدمج قائمة السيرفر (forms_overview) مع الأحدث (forms_recent)، وتُجلب أسماء
  // كل استمارة، وتُحسب حالة كل اسم (جاهز / غير جاهز / تم العمل / خرج) محلياً. الاستمارة تنتقل لأرشيف القسم فقط حين لا يبقى فيها اسم يحتاج عمله.
  async function loadData(u){
    const lim=u.limit||60;
    const [ov,rc]=await Promise.all([
      _ovMissing ? Promise.resolve([]) : rpc('forms_overview',{p_unit:u.cfg.unit,p_groups:u.cfg.groups,p_limit:lim,p_types:u.cfg.types?u.cfg.types():[]}).catch(e=>{
        if(/forms_overview|PGRST202|42883|could not find/i.test((e.code||'')+' '+(e.message||''))){ _ovMissing=true; return []; }
        return [];   // خطأ مؤقت بدالة السيرفر: نكتفي بالأحدث
      }),
      rpc('forms_recent',{p_groups:u.cfg.groups,p_limit:lim}).catch(()=>[])
    ]);
    const map={}; (rc||[]).forEach(f=>{ map[f.id]=f; }); (ov||[]).forEach(f=>{ map[f.id]=Object.assign({},map[f.id]||{},f); });
    const forms=Object.values(map).sort((x,y)=> String(y.last_name_at||'').localeCompare(String(x.last_name_at||'')) || (y.form_no-x.form_no));
    u.forms=forms; u.by={};
    const ids=forms.map(f=>f.id), by={};
    const mb=await membersByForm(u,ids);
    ids.forEach(id=>{ u.by[id]=shape(u,mb[id]||[]); });
    await markAllDmg(u,Object.values(u.by));
  }
  function counts(u,f){
    const ms=u.by[f.id];
    if(!ms && f.c) return {ready:f.c.ready||0,notready:f.c.notready||0,done:f.c.done||0,excl:f.c.excl||0,inf:f.c.inf||0,total:f.c.total||0};
    const c={ready:0,notready:0,done:0,excl:0,inf:0}; (ms||[]).forEach(m=>{ c[eff(u,m).k]++; });
    c.total=(ms||[]).length; return c;
  }
  const isActive = (u,f)=>{ const c=counts(u,f); return f.status==='open' || c.ready+c.notready>0; };

  function rng(u,f){
    const ms=u.by[f.id]; const n=(ms||[]).map(m=>parseInt(m.bottle_number)).filter(x=>x>0);
    if(!n.length) return ''; const lo=Math.min(...n), hi=Math.max(...n); return lo===hi?('رقم '+lo):('من '+lo+' إلى '+hi);
  }
  function card(u,f){
    const c=counts(u,f);
    const b=[];
    if(f.status==='open') b.push('<span class="fv-b o">مفتوحة</span>');
    if(c.ready) b.push(`<span class="fv-b g">${c.ready} قيد العمل</span>`);
    if(c.notready) b.push(`<span class="fv-b r">${c.notready} بانتظار السحب</span>`);
    if(c.done) b.push(`<span class="fv-b d">${c.done} تم العمل</span>`);
    if(c.excl) b.push(`<span class="fv-b x">${c.excl} خرج</span>`);
    if(c.inf) b.push(`<span class="fv-b inf">🦠 ${c.inf} مصابة</span>`);
    return `<div class="fv-card" onclick="FV.open('${u.cfg.unit}','${f.id}')">
      <div class="fv-mid"><div style="display:flex;align-items:center;gap:10px;flex-wrap:wrap"><b>استمارة رقم (${f.form_no})</b>${rng(u,f)?'<span style="font-size:14px;font-weight:700;color:#374151">'+rng(u,f)+'</span>':''}</div><div class="fv-sub" style="font-size:11.5px;color:#9CA3AF">${dfmt(f.last_name_at)} — ${c.total} أسماء</div></div>
      <div class="fv-badges">${b.join('')}</div></div>`;
  }

  // فاصل يومي بين الاستمارات: عنوان «استمارات + التاريخ» وخط تحته (الأحدث أولاً)
  function dayKey(f){ const v=f.last_name_at||f.printed_at||f.created_at; if(!v) return ''; const d=new Date(v); if(isNaN(d)) return String(v).slice(0,10); const z=n=>String(n).padStart(2,'0'); return d.getFullYear()+'-'+z(d.getMonth()+1)+'-'+z(d.getDate()); }
  function dayGroups(list,cardFn,u){
    const m=new Map(); list.forEach(f=>{ const k=dayKey(f); (m.get(k)||m.set(k,[]).get(k)).push(f); });
    return [...m.keys()].sort((a,b)=>String(b).localeCompare(String(a))).map(k=>{
      const ORD=Object.assign({R:0,T:1,B:2,A:3},...(typeof bbFormGroupIds==='function'?bbFormGroupIds():[]).filter(x=>!'RTBA'.includes(x)).map((x,i)=>({[x]:4+i})));
      const fs=m.get(k).sort((x,y)=>((ORD[x.form_group]??9)-(ORD[y.form_group]??9)) || ((+y.form_no||0)-(+x.form_no||0)));
      const gs=[]; fs.forEach(f=>{ const l=gs[gs.length-1]; if(l&&l.g===f.form_group) l.f.push(f); else gs.push({g:f.form_group,f:[f]}); });
      const p=k.split('-'), t=p.length===3?(p[2]+'/'+p[1]+'/'+p[0]):'بدون تاريخ';
      return '<div style="display:flex;align-items:center;gap:8px;margin:16px 0 10px;padding-bottom:6px;border-bottom:2px solid #1E1B4B"><b style="font-size:15px;color:#1E1B4B">📅 استمارات '+t+'</b><span style="font-size:12px;color:#6B7280">'+fs.length+'</span></div>'+gs.map(x=>'<div style="margin:10px 0 6px;font-weight:800;color:#BE123C;font-size:14px">🩸 '+(GN[x.g]||'')+' <span style="color:#6B7280;font-weight:600">· '+x.f.length+'</span></div>'+x.f.map(f=>cardFn(u,f)).join('')).join('');
    }).join('');
  }

  function memberCard(u,m,archive){
    const cfg=u.cfg, st=eff(u,m), k=st.k;
    const ctx={archive, canEdit: archive && (k==='done') && String(cfg.workDate?cfg.workDate(m)||'':'').slice(0,10)===today()};
    const _ed0 = cfg.edit ? cfg.edit(m,st,ctx) : '';
    const uwc = (archive && cfg.undoKind && (k==='done'||(cfg.undoExcl&&k==='excl')) && _ed0) ? `<input type="checkbox" class="uw-chk" value="${m.id}" onclick="event.stopPropagation();uwSel()" style="width:18px;height:18px;flex-shrink:0">` : '';
    const chk = uwc ? uwc : (k==='ready' && !archive && cfg.chk) ? `<input type="checkbox" class="${cfg.chk}" value="${m.id}" data-bt="${esc2(m.bottle_type||'')}" data-bn="${esc2(m.bottle_number||'')}" onclick="${cfg.onSel}()" style="width:18px;height:18px;flex-shrink:0">` : '<span style="width:18px;flex-shrink:0"></span>';
    const name = esc2(m.full_name||'—');
    const lines = cfg.bigBottle
      ? `<div class="fc-name fc-bn" onclick="event.stopPropagation();FV.info('${m.id}')" style="cursor:pointer" title="بيانات المتبرع">${esc2(m.bottle_number||'—')}</div><div class="fc-sub fc-dn fv-nm">${name} — ${esc2(m.bottle_type||'')}</div>`
      : `<div class="fc-name">${name}</div><div class="fc-sub">${esc2(cfg.sub(m))}</div>`;
    const tag = st.t ? `<div class="fv-st ${k}">${esc2(st.t)}</div>` : '';
    // قلم تعديل «عمل الوحدة» (التصنيف/الفحص/الفصل/السحب) — متاح دائماً حتى بعد زمن طويل، يسار الأزرار
    const edFn = cfg.edit ? cfg.edit(m,st,ctx) : '';
    const act = (cfg.actions ? cfg.actions(m,st,ctx) : '') + (edFn ? `<button class="ibtn fv-pen" onclick="event.stopPropagation();${edFn}" title="تعديل ${esc2(cfg.editLabel||'العمل')}" style="color:#B45309"><i class="ti ti-pencil"></i></button>` : '');
    const nc = cfg.nameClick ? ` onclick="${cfg.nameClick(m)}" style="flex:1;min-width:0;cursor:pointer"` : ` style="flex:1;min-width:0"`;
    return `<div class="flow-card fv-m fv-${k}">${chk}<div class="fc-av" onclick="event.stopPropagation();FV.info('${m.id}')" title="بيانات المتبرع" style="cursor:pointer">${typeof BAG!=='undefined'?BAG:''}</div><div${nc}>${lines}${tag}</div><div class="fc-act">${act}</div></div>`;
  }

  async function render(unit){
    const u=units[unit]; if(!u) return;
    const host=G(u.cfg.host); if(!host) return;
    try{
      if(!u.forms || u.reload!==false){
        load(true);
        // السجلات القديمة (بلا استمارة) تُجلب بالتوازي مع الاستمارات بدل التسلسل
        u._lp = (u.tab!=='archive' && u.cfg.legacy) ? Promise.resolve().then(()=>u.cfg.legacy()).catch(()=>'') : null;
        try{ await loadData(u); } finally{ load(false); }
      }
      u.reload=true;
      if(u.view==='detail') return renderDetail(u,host);
      await renderList(u,host);
    }catch(e){ host.innerHTML='<div class="empty"><i class="ti ti-alert-circle"></i><p>تعذر التحميل: '+esc2(e.message||String(e))+'<br><small>تأكد من تشغيل SQL الاستمارات</small></p></div>'; }
  }

  // ===== الأرشيف: بحث برقم الاستمارة أو بتاريخ (من/إلى)، وبدونهما تُعرض استمارات اليوم فقط =====
  const _p2=n=>String(n).padStart(2,'0');
  function archBounds(af,at){   // حدود الأيام المحلية: [من 00:00 ، إلى 00:00 لليوم التالي)
    const pr=x=>{ const a=x.split('-').map(Number); return new Date(a[0],a[1]-1,a[2]); };
    const a=pr(af), b=pr(at); b.setDate(b.getDate()+1); return [a.toISOString(), b.toISOString()];
  }
  function archFilter(u){
    const n=String(normDigits(u.an||'')).replace(/\D/g,'');
    let af=u.af||'', at=u.at||'';
    if(!n){ if(!af&&!at){ af=at=today(); } else { af=af||at; at=at||af; } }
    return {n, af, at, isToday: !n && af===today() && at===today() && !u.af && !u.at};
  }
  async function archLoad(u){
    const F=archFilter(u); let rows=null;
    // v347: قائمة استمارات مدى منتهٍ (قبل اليوم) تُحفظ في الذاكرة 10 دقائق — إعادة فتح التاريخ نفسه لا تحمّل من جديد
    const _mk = (!F.n && F.at<today()) ? (u.cfg.unit+'|'+F.af+'|'+F.at+'|'+(u.cfg.groups||[]).join(',')) : null;
    const _W = (window.__perf&&window.__perf.w)||0;
    if(_mk){ const c=(u._archMemo||(u._archMemo={}))[_mk]; if(c && c.w===_W && Date.now()-c.t<10*60e3) rows=c.rows.map(x=>({...x})); }
    if(rows===null) try{
      let q=db.from('collection_forms').select('id,form_no,form_group,last_name_at,printed_at,status,range_lo,range_hi,names_count').in('form_group',u.cfg.groups);
      if(F.n) q=q.eq('form_no',parseInt(F.n,10));
      else { const b=archBounds(F.af,F.at); q=q.gte('last_name_at',b[0]).lt('last_name_at',b[1]).order('last_name_at',{ascending:false}).limit(400); }
      const r=await q; if(r.error) throw r.error; rows=r.data||[];
      if(_mk) u._archMemo[_mk]={t:Date.now(),w:_W,rows:rows.map(x=>({...x}))};
    }catch(e){ rows=null; }
    if(rows===null){   // تعذّر الجلب (بلا اتصال): نكتفي بما حُمّل سابقاً
      rows=(u.forms||[]).filter(f=> F.n ? String(f.form_no)===F.n : (dayKey(f)>=F.af && dayKey(f)<=F.at));
      u._archOff=true;
    } else u._archOff=false;
    u._archCap = !F.n && rows.length>=400;
    rows.forEach(f=>{ u.extra[f.id]=Object.assign({},u.extra[f.id]||{},f); });
    const ids=rows.map(f=>f.id).filter(id=>true);
    if(ids.length){
      try{
        const by=await membersByForm(u,ids);
        ids.forEach(id=>{ u.by[id]=shape(u,by[id]||[]); });
        await markAllDmg(u,ids.map(id=>u.by[id]));
      }catch(e){ u._archOff=true; }
    }
    // بدون رقم: نعرض فقط ما أُنجز عمله (الأرشيف). برقم الاستمارة: تظهر كما هي مع حالتها.
    u._arch = rows.filter(f=>{ const c=counts(u,f); return c.total>0 && (F.n || !isActive(u,f)); })
                  .map(f=>Object.assign({},f,{status:f.status}));
    u._archF=F;
  }
  function archControls(u){
    const un=u.cfg.unit, F=archFilter(u);
    const lbl = F.n ? ('🔢 استمارة رقم '+esc2(F.n)) : (F.isToday ? '📅 استمارات اليوم فقط' : ('📅 من '+F.af.split('-').reverse().join('/')+' إلى '+F.at.split('-').reverse().join('/')));
    return `<div id="fv-ac-${un}" style="margin:10px 0;padding:10px;border:1px solid #E5E7EB;border-radius:12px;background:#fff">
      <div style="display:flex;gap:8px;margin-bottom:8px"><input class="fv-search" id="fv-an-${un}" type="text" inputmode="numeric" placeholder="🔢 رقم الاستمارة" value="${esc2(u.an||'')}" onkeydown="if(event.key==='Enter')FV.archGo('${un}')" style="flex:1"><button class="btn btn-p" onclick="FV.archGo('${un}')">بحث</button></div>
      <div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap">
        <label style="display:flex;align-items:center;gap:6px;flex:1 1 140px;font-weight:700;font-size:14px">من <input type="date" class="fv-search" id="fv-af-${un}" value="${esc2(u.af||'')}" style="flex:1;min-width:0"></label>
        <label style="display:flex;align-items:center;gap:6px;flex:1 1 140px;font-weight:700;font-size:14px">إلى <input type="date" class="fv-search" id="fv-at-${un}" value="${esc2(u.at||'')}" style="flex:1;min-width:0"></label>
        <button class="btn" onclick="FV.archToday('${un}')">اليوم</button>
      </div>
      <div style="margin-top:8px;font-size:13.5px;font-weight:800;color:#1E1B4B">${lbl}</div>
      ${u._archCap?'<div style="margin-top:4px;font-size:12.5px;color:#B45309">⚠️ عُرض أحدث 400 استمارة فقط — ضيّق المدى</div>':''}
      ${u._archOff?'<div style="margin-top:4px;font-size:12.5px;color:#B45309">⚠️ تعذّر الاتصال بالخادم: المعروض من البيانات المحمّلة سابقاً فقط</div>':''}
    </div>`;
  }
  async function renderList(u,host){
    const arch = u.tab==='archive';
    if(arch){ try{ await archLoad(u); }catch(e){ u._arch=[]; u._archF=archFilter(u); } }
    const list = arch ? (u._arch||[]) : u.forms.filter(f=> isActive(u,f));
    const top = `<div class="fv-top">
      <input class="fv-search" id="fv-q-${u.cfg.unit}" placeholder="🔍 ابحث بالاسم في كل الاستمارات" value="${esc2(u.q||'')}" oninput="FV.search('${u.cfg.unit}',this.value)">
      <div class="fv-tabs"><button class="btn ${arch?'':'btn-p'}" onclick="FV.tab('${u.cfg.unit}','active')">الاستمارات</button><button class="btn ${arch?'btn-p':''}" onclick="FV.tab('${u.cfg.unit}','archive')">الأرشيف</button>${u.cfg.extra?`<button class="btn" style="border-color:#B91C1C;color:#B91C1C;font-weight:800" onclick="${u.cfg.extra.fn}">${u.cfg.extra.label}</button>`:''}</div></div>`;
    let body = list.length ? dayGroups(list,card,u) : `<div class="empty"><i class="ti ti-check"></i><p>${arch?(u._archF&&u._archF.n?'لا توجد استمارة بهذا الرقم في هذا القسم':(u._archF&&u._archF.isToday?'لا توجد استمارات منجزة اليوم — اختر تاريخاً أو ابحث برقم الاستمارة':'لا توجد استمارات منجزة بهذا التاريخ')):'لا توجد استمارات بانتظار هذه الوحدة'}</p></div>`;
    let legacy='';
    if(arch && u.cfg.campArch){ try{ legacy=await campArchive(u.cfg.campArch); }catch(e){} }
    if(!arch && u.cfg.legacy){
      const lp=u._lp; u._lp=null;
      try{ legacy = await (lp || u.cfg.legacy()); }catch(e){}
    }
    if(arch && u._archF && u._archF.n) legacy=''; if(arch && legacy && !list.length) body='';
    const more = (!arch && u.forms.length >= (u.limit||60)) ? `<button class="btn" style="width:100%;justify-content:center;margin:10px 0" onclick="FV.more('${u.cfg.unit}')"><i class="ti ti-chevron-down"></i> عرض المزيد</button>` : '';
    host.innerHTML = top + (arch?archControls(u):'') + `<div id="fv-res-${u.cfg.unit}"></div><div id="fv-list-${u.cfg.unit}">${body}${legacy}${more}</div>`;
    if(u.q && u.q.trim().length>=2) FV.search(u.cfg.unit,u.q,true);
  }

  async function renderDetail(u,host){
    const f = u.forms.find(x=>x.id===u.formId) || (u.extra||{})[u.formId];
    if(!f){ u.view='list'; return renderList(u,host); }
    const ms = u.by[f.id]||[];
    const arch = !isActive(u,f) ;
    const anyReady = ms.some(m=>eff(u,m).k==='ready');
    const head = `<div class="fv-back" onclick="FV.back('${u.cfg.unit}')"><i class="ti ti-arrow-right"></i> رجوع للاستمارات</div>
      <div class="fv-head"><b>استمارة #${f.form_no} — ${GN[f.form_group]||''}</b> — ${dfmt(f.last_name_at)} — ${ms.length} أسماء${f.status==='open'?' (مفتوحة: تُضاف لها أسماء جديدة)':''}${arch?' — <b>الأرشيف</b>':''}</div>`;
    const bar = (!arch && u.cfg.bulkBar) ? u.cfg.bulkBar() : '';
    const sel = (!arch && u.cfg.chk) ? selAllRow(u.cfg.chk,u.cfg.onSel,anyReady) : '';
    const uwBar = (arch && u.cfg.undoKind && ms.some(m=>{ const k=eff(u,m).k; return k==='done'||(u.cfg.undoExcl&&k==='excl'); })) ? `<div id="uwBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px"><span id="uwBarN">0 محدد</span><div style="display:flex;gap:6px"><button class="btn" style="background:#B91C1C;color:#fff;border:none" onclick="uwBulk('${u.cfg.undoKind}')"><i class="ti ti-arrow-back-up"></i> إلغاء نتيجة المحدد وإرجاعه للعمل</button><button class="btn" style="background:#374151;color:#fff;border:none" onclick="uwSelAll(false)">إلغاء التحديد</button></div></div><label style="display:flex;gap:8px;align-items:center;margin:0 0 8px;font-weight:700;color:#6B7280"><input type="checkbox" onchange="uwSelAll(this.checked)" style="width:18px;height:18px"> تحديد كل القناني المنجزة</label>` : '';
    host.innerHTML = head + bar + sel + uwBar + (ms.length ? ms.map(m=>memberCard(u,m,arch)).join('') : '<div class="empty"><p>لا توجد أسماء بهذه الاستمارة</p></div>');
  }

  // مجلدات الحملات: قناني الحملة تبقى خارج الاستمارات وتظهر كمجلد باسم الحملة يُفتح لقنانيه
  // opts: {chk,onSel,bulkLabel,bulkFn,row(r)->html}
  function folders(rows,opts){
    // v357: القنينة المصابة (opts.isInf) تظهر داخل مجلد الحملة بعلامة «مصابة» ولا يُطلب عمل عليها: لا تُحسب ضمن المطلوب،
    //   والحملة التي لم يبقَ فيها إلا مصابات تُعدّ مُنجَزة فلا تظهر هنا (تنتقل للأرشيف) — المصابة لا تعطّل إنجاز الحملة.
    const isI=opts.isInf||(()=>false);
    const by={}; (rows||[]).forEach(r=>{ const k=r.campaign_name||'حملة'; (by[k]=by[k]||[]).push(r); });
    Object.keys(by).forEach(k=>{ if(!by[k].some(r=>!isI(r))) delete by[k]; });
    const ks=Object.keys(by); if(!ks.length) return '';
    return '<div style="margin:14px 0 6px;font-weight:700;color:#6B7280">🚐 الحملات</div>'+ks.map((k,i)=>{
      const id='fvf-'+Math.random().toString(36).slice(2,8)+i;
      return `<details class="fv-folder" style="border:1px solid #E5E7EB;border-radius:12px;background:#fff;margin-bottom:8px;padding:6px 10px">
        <summary style="cursor:pointer;font-weight:800;font-size:16px;padding:6px 0">📁 ${esc2(k)} <span class="fv-b g" style="margin-right:6px">${by[k].filter(r=>!isI(r)).length} قنينة</span>${by[k].some(isI)?`<span class="fv-b" style="margin-right:4px;background:#FEE2E2;color:#991B1B">🦠 ${by[k].filter(isI).length} مصابة</span>`:''}</summary>
        <div id="${id}" style="padding-top:6px">
          ${opts.chk?`<div style="display:flex;gap:6px;flex-wrap:wrap;margin-bottom:8px">
            <button class="btn" onclick="(function(b){var bx=b.closest('details').querySelectorAll('.${opts.chk}');var all=[].every.call(bx,function(c){return c.checked});bx.forEach(function(c){c.checked=!all});${opts.onSel}()})(this)">تحديد الكل / إلغاء</button>
            ${opts.bulkFn?`<button class="btn btn-p" onclick="${opts.bulkFn}">${opts.bulkLabel||'تنفيذ للمحدد'}</button>`:''}
          </div>`:''}
          ${by[k].map(opts.row).join('')}
        </div></details>`;
    }).join('');
  }

  // أرشيف الحملات لكل قسم: كل حملة مجلد باسمها يضم قنانيها التي أُنجز عليها عمل هذا القسم.
  // الضغط على القلم يفتح نافذة تعديل/إلغاء عمل القسم لتلك القنينة (نفس نافذة استمارات المتبرعين).
  // opts: {filter(q)->q (شرط «تم العمل»)، sub(r)->نص، cols (أعمدة إضافية)، kind (undoKind للقلم)}
  const _ca={};   // مفتاح المجلد -> {rows,row}: تُرسم قناني المجلد عند فتحه فقط (آلاف القناني لا تُحمَّل بالصفحة دفعة واحدة)
  function campOpen(det){
    if(!det || !det.open || det.dataset.f) return;
    const c=_ca[det.dataset.k]; if(!c) return;
    det.dataset.f='1'; const b=det.querySelector('.fv-fbody'); if(b) b.innerHTML=c.rows.map(c.row).join('');
  }
  async function campArchive(opts){
    let rows=[];
    try{
      rows=await bbFetchAll(()=>opts.filter(db.from('blood_donations').select('id,bottle_number,bottle_type,campaign_name,blood_type,serology_result,serology_type,status'+(opts.cols?','+opts.cols:'')).is('donor_id',null).not('campaign_name','is',null).eq('is_deleted',false).is('parent_donation_id',null)));
    }catch(e){ return ''; }
    const seen=new Set(); rows=rows.filter(r=>{ const k=r.campaign_name+'|'+r.bottle_number; if(seen.has(k)) return false; seen.add(k); return true; });
    if(!rows.length) return '';
    rows.sort((a,b)=>(+a.bottle_number||0)-(+b.bottle_number||0));
    const by={}; rows.forEach(r=>{ (by[r.campaign_name]=by[r.campaign_name]||[]).push(r); });
    const ks=Object.keys(by).sort((a,b)=>a.localeCompare(b,'ar'));
    const base='fvca-'+(opts.kind||'x')+'-';
    const rowFn=name=>r=>{
      const pen = (opts.kind && typeof uwChoose==='function' && !(opts.noPen&&opts.noPen(r))) ? `<button class="ibtn fv-pen" onclick="event.stopPropagation();uwChoose('${opts.kind}','${r.id}','${typeof sq==='function'?sq(name):''}','${r.bottle_number||''}','')" title="تعديل العمل" style="color:#B45309"><i class="ti ti-pencil"></i></button>` : '';
      return `<div class="flow-card"><div class="fc-av" onclick="FV.info('${r.id}')" style="cursor:pointer">${typeof BAG!=='undefined'?BAG:'🩸'}</div><div style="flex:1;min-width:0"><div class="fc-name fc-bn" onclick="FV.info('${r.id}')" style="cursor:pointer">${esc2(r.bottle_number||'—')}</div><div class="fc-sub"><bdi>${esc2(r.bottle_type||'')}</bdi> &nbsp;|&nbsp; <bdi>${opts.sub(r)}</bdi></div></div><div class="fc-act">${pen}</div></div>`;
    };
    return '<div style="margin:14px 0 6px;font-weight:700;color:#6B7280">🚐 الحملات (كل الأيام)</div>'+ks.map((k,i)=>{
      const key=base+i; _ca[key]={rows:by[k],row:rowFn(k)};
      return `<details class="fv-folder" data-k="${key}" ontoggle="FV.campOpen(this)" style="border:1px solid #E5E7EB;border-radius:12px;background:#fff;margin-bottom:8px;padding:6px 10px"><summary style="cursor:pointer;font-weight:800;font-size:16px;padding:6px 0">📁 ${esc2(k)} <span class="fv-b g" style="margin-right:6px">${by[k].length} قنينة</span></summary><div class="fv-fbody" style="padding-top:6px"></div></details>`;
    }).join('');
  }

  // نافذة صغيرة مربعة ببيانات المتبرع عند الضغط على القنينة: الاسم، تاريخ التبرع، السكن، نوع القنينة
  async function info(id){
    let box=document.getElementById('fvInfo');
    if(!box){
      box=document.createElement('div'); box.id='fvInfo';
      box.style.cssText='position:fixed;inset:0;background:rgba(0,0,0,.45);z-index:9500;display:flex;align-items:center;justify-content:center;padding:14px';
      box.onclick=e=>{ if(e.target===box) box.remove(); };
      document.body.appendChild(box);
    }
    box.innerHTML='<div style="background:#fff;border-radius:16px;width:min(340px,92vw);padding:16px;text-align:center">جاري التحميل...</div>';
    try{
      const{data:r,error}=await db.from('blood_donations').select('bottle_number,bottle_type,donation_date,campaign_name,blood_type,serology_result,serology_type,status,exit_reason,donors(full_name,address)').eq('id',id).single();
      if(error) throw error;
      const dn=r.donors||{};
      const row=(l,v)=>`<div style="display:grid;grid-template-columns:92px 1fr;gap:6px;margin-bottom:6px;text-align:right"><div style="background:#1E1B4B;color:#fff;border-radius:6px;padding:6px 8px;font-size:13px;font-weight:700;text-align:center">${l}</div><div style="background:#F1F5F9;border:1px solid #E2E8F0;border-radius:6px;padding:6px 8px;font-size:15px;font-weight:600;word-break:break-word">${v?esc2(v):'—'}</div></div>`;
      box.innerHTML=`<div style="background:#fff;border-radius:16px;width:min(340px,92vw);padding:14px">
        <div style="display:flex;justify-content:space-between;align-items:center;margin-bottom:10px"><b style="font-size:17px;color:#BE123C">قنينة ${esc2(r.bottle_number||'—')}</b><button class="ibtn" onclick="document.getElementById('fvInfo').remove()" style="font-size:20px"><i class="ti ti-x"></i></button></div>
        ${row('الاسم',dn.full_name||(r.campaign_name?'🚐 '+r.campaign_name:''))}
        ${row('تاريخ التبرع',r.donation_date?(typeof fd==='function'?fd(r.donation_date):r.donation_date):'')}
        ${row('السكن',dn.address)}
        ${row('نوع القنينة',r.bottle_type)}
        ${row('الفصيلة',r.blood_type||'لم تُحدَّد بعد')}
        ${row('نتيجة الفحص',r.serology_result==='Positive'?'⚠️ موجب'+(r.serology_type?' ('+r.serology_type+')':''):(r.serology_result==='Negative'?'✅ سليم':'لم يُفحص بعد'))}
      </div>`;
    }catch(e){ box.innerHTML='<div style="background:#fff;border-radius:16px;width:min(340px,92vw);padding:16px;text-align:center">تعذر التحميل: '+esc2(e.message||String(e))+'</div>'; }
  }

  let _qt=null;
  return { _mc:{mk:mkMemberCache,deps:MCDEPS}, folders, campArchive, campOpen, info, isInf,
    view(unit){ const u=units[unit]; return u?u.view:null; },
    formId(unit){ const u=units[unit]; return u?u.formId:null; },
    async show(cfg){
      const prev=units[cfg.unit];
      units[cfg.unit]={cfg, view:'list', tab:'active', q:'', forms:null, by:{}, extra:{}};
      await render(cfg.unit);
    },
    async refresh(unit){ if(!units[unit]) return; units[unit].reload=true; await render(unit); },
    async open(unit,id){ const u=units[unit]; if(!u) return; u.formId=id; u.view='detail';
      if(!(u.by[id])){ try{ load(true); await loadMembers(u,id); } finally{ load(false); } }
      u.reload=false; await render(unit); scrollTopHost(u); setTimeout(()=>scrollTopHost(u),60); },
    async back(unit){ const u=units[unit]; if(!u) return; u.view='list'; u.reload=true; await render(unit); scrollTopHost(u); },
    async more(unit){ const u=units[unit]; if(!u) return; u.limit=(u.limit||60)+60; u.view='list'; u.reload=true; await render(unit); },
    async archGo(unit){
      const u=units[unit]; if(!u) return;
      const g=id=>{ const e=G(id); return e?String(normDigits(e.value||'')).trim():''; };
      const n=g('fv-an-'+unit).replace(/\D/g,''), af=g('fv-af-'+unit), at=g('fv-at-'+unit);
      if(af&&at&&af>at){ toast('تاريخ «من» يجب أن يكون قبل «إلى»','error'); return; }
      u.an=n; u.af=af; u.at=at; u.view='list'; u.reload=false; await render(unit);
    },
    async archToday(unit){ const u=units[unit]; if(!u) return; u.an=''; u.af=''; u.at=''; u.view='list'; u.reload=false; await render(unit); },
    async tab(unit,t){ const u=units[unit]; if(!u) return; u.tab=t; u.view='list'; u.reload=false; await render(unit); },
    search(unit,q,immediate){
      const u=units[unit]; if(!u) return; u.q=q||'';
      clearTimeout(_qt);
      const run=async()=>{
        const res=G('fv-res-'+unit), lst=G('fv-list-'+unit); if(!res) return;
        const t=(u.q||'').trim();
        if(t.length<2){ res.innerHTML=''; if(lst) lst.style.display=''; return; }
        try{
          const rows=await rpc('search_form_members',{p_q:t,p_groups:u.cfg.groups})||[];
          rows.forEach(r=>{ u.extra[r.form_id]={id:r.form_id,form_no:r.form_no,form_group:r.form_group,last_name_at:r.last_name_at,status:'closed'}; });
          if(lst) lst.style.display='none';
          res.innerHTML = rows.length ? rows.map(r=>`<div class="fv-card" onclick="FV.open('${unit}','${r.form_id}')"><div class="fv-no">#${r.form_no}</div><div class="fv-mid"><b>${esc2(r.full_name)}</b><div class="fv-sub">استمارة ${GN[r.form_group]||''} — ${dfmt(r.last_name_at)} — قنينة ${esc2(r.bottle_number||'—')} (${esc2(r.bottle_type||'')})</div></div></div>`).join('') : '<div class="empty"><p>لا توجد نتائج</p></div>';
        }catch(e){ res.innerHTML='<div class="empty"><p>تعذر البحث: '+esc2(e.message||String(e))+'</p></div>'; }
      };
      if(immediate) run(); else _qt=setTimeout(run,350);
    }
  };
})();

// إلغاء عمل الوحدة من الأرشيف (يُحمَّل undo-work.js عند أول استعمال)
async function uwChoose(kind,id,name,bn,date){ try{ await loadOneScript('undo-work.js'); }catch(e){ toast('تعذر التحميل','error'); return; } return uwChooseImpl(kind,id,name,bn,date); }
async function uwBulk(kind){ try{ await loadOneScript('undo-work.js'); }catch(e){ toast('تعذر التحميل','error'); return; } return uwBulkImpl(kind); }
