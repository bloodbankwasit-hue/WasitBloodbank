// ============================================================================
// قسم التتبع — يُحمّل عند فتح القسم لأول مرة (الدخول: loadAudit).
//  • «تتبع قنينة»: بحث بالرقم ← أين هي الآن + المسار الزمني الكامل + البيانات المحفوظة (RPC: bottle_track).
//    يعتمد على سجل الأحداث التلقائي (bottle_events) المُركَّب بملف bottle-track.sql.
//  • «سجل العمليات»: آخر 100 عملية من audit_log (كما كان).
// ملاحظة: AUDIT_STATUS_LABELS / humanizeAuditValues معرّفتان بالملف الرئيسي (donors.js يعتمد عليهما).
// ============================================================================
let _TRK = { tab: 'forms', seq: 0, form: null };

const TRK_FIELD = {
  status:'الحالة', blood_type:'الفصيلة', serology_result:'نتيجة الفحص', serology_type:'نوع الإصابة',
  component_type:'المكوّن', bottle_type:'نوع القنينة', bottle_number:'رقم القنينة', unit_suffix:'حرف الوحدة',
  is_deleted:'محذوفة', hospital_name:'المستشفى', patient_name:'المريض', dispatch_date:'تاريخ الصرف',
  damaged_date:'تاريخ التلف', damage_reason:'سبب التلف', exit_reason:'سبب الخروج', expiry_date:'تاريخ النفاد',
  draw_date:'تاريخ السحب', donation_date:'تاريخ التبرع', donation_time:'وقت التبرع', donor_id:'المتبرع',
  collection_form_id:'الاستمارة', bottle_note:'ملاحظة', pool_numbers:'أرقام الدمج', pooled_into:'مدموجة في',
  not_separated:'غير مفصولة', destruction_report_id:'محضر الإتلاف', campaign_name:'الحملة',
  donation_type:'نوع التبرع', parent_donation_id:'القنينة الأم', number_assigned_at:'وقت تخصيص الرقم',
  created_by:'أُنشئت بواسطة', created_at:'وقت الإنشاء'
};
const TRK_EXIT = { medical_reject:'رفض طبي', cancelled:'إلغاء', deleted:'حذف' };
const TRK_VERB = {   // وصف الانتقال بين الحالات
  'pending_draw>pending_lab':'تم السحب — بانتظار المختبر',
  'pending_lab>pending_release':'اكتمل الفحص والتصنيف — بانتظار قرار الفصل (أو دمج صفيحات الريفيوس)',
  'pending_release>in_stock':'دخلت المخزون (التجهيز)',
  'pending_lab>in_stock':'اكتمل الفحص والتصنيف — دخلت المخزون (التجهيز)',
  'in_stock>dispatched':'صُرفت',
  'dispatched>in_stock':'أُرجع الصرف — عادت للمخزون',
  'pending_lab>separated':'فُصلت إلى مكوّنات', 'pending_release>separated':'فُصلت إلى مكوّنات',
  'pending_draw>separated':'سُحبت وفُصلت إلى مكوّنات'
};
const TRK_STATUS_TO = {
  damaged:'تلف', rejected_positive:'نتيجة موجبة — مرفوضة دائماً', rejected_medical:'رفض طبي',
  separated:'فُصلت إلى مكوّنات', dispatched:'صُرفت', in_stock:'دخلت المخزون', pending_release:'بانتظار الفصل/الدمج',
  pending_lab:'بانتظار المختبر', pending_draw:'بانتظار السحب'
};

// ---------------------------------------------------------------- أدوات
function _trkSt(s){ return (typeof AUDIT_STATUS_LABELS!=='undefined' && AUDIT_STATUS_LABELS[s]) || s || '—'; }
function _trkPoolCount(r){ return r && r.pool_numbers ? String(r.pool_numbers).split(/[^0-9]+/).filter(Boolean).length : 0; }
function _trkIsPool(r){ return !!r && r.donor_id==null && _trkPoolCount(r)>1; }
function _trkLbl(r){ return (_trkIsPool(r) ? 'Bolling' : (r.component_type||'دم كامل')) + (r.unit_suffix?' '+r.unit_suffix:''); }
function _trkNum(s){   // يقبل الأرقام العربية-الهندية والفارسية
  return String(s||'').replace(/[٠-٩]/g,d=>'٠١٢٣٤٥٦٧٨٩'.indexOf(d)).replace(/[۰-۹]/g,d=>'۰۱۲۳۴۵۶۷۸۹'.indexOf(d)).replace(/\D/g,'');
}
function _trkIsDate(v){ return typeof v==='string' && /^\d{4}-\d{2}-\d{2}$/.test(v); }
function _trkIsTs(v){ return typeof v==='string' && /^\d{4}-\d{2}-\d{2}[T ]\d{2}:\d{2}/.test(v); }

function _trkVal(k, v, ctx){
  if(v===null || v===undefined || v==='') return '—';
  if(k==='status') return _trkSt(v);
  if(k==='is_deleted' || k==='not_separated') return v ? 'نعم' : 'لا';
  if(k==='exit_reason') return TRK_EXIT[v]||v;
  if(k==='collection_form_id'){ const f=ctx.forms.get(v); return f ? ('استمارة رقم '+(f.form_no??'؟')) : 'استمارة'; }
  if(k==='destruction_report_id'){ const f=ctx.reps.get(v); return f ? ('محضر رقم '+(f.report_no??'؟')) : 'محضر إتلاف'; }
  if(k==='donor_id'){ const r=ctx.byDonor.get(v); return r ? (r.donor_name||'متبرع') : 'متبرع'; }
  if(k==='parent_donation_id' || k==='pooled_into'){ const r=ctx.byId.get(v); return r ? _trkLbl(r)+' '+(r.bottle_number??'') : 'قنينة أخرى'; }
  if(k==='created_by') return 'مستخدم';
  if(_trkIsTs(v)) return bbDmyTime(v);
  if(_trkIsDate(v)) return bbDmy(v);
  if(typeof v==='object') return JSON.stringify(v);
  return String(v);
}

function _trkChangeLines(ch, ctx){
  return Object.entries(ch||{}).map(([k,pair])=>{
    const lbl=TRK_FIELD[k]||k;
    const a=Array.isArray(pair)?pair[0]:null, b=Array.isArray(pair)?pair[1]:pair;
    return esc(lbl)+': <span class="trk-old">'+esc(_trkVal(k,a,ctx))+'</span> ← <b>'+esc(_trkVal(k,b,ctx))+'</b>';
  });
}

// وصف حدث واحد: {icon, title, lines:[html], tone}
function _trkDescribe(e, ctx){
  const ch=e.changes||{};
  if(e.action==='INSERT'){
    const keys=['bottle_type','donation_type','component_type','status','blood_type','donation_date','donation_time','draw_date','expiry_date','campaign_name','collection_form_id'];
    const lines=keys.filter(k=>ch[k]!==null&&ch[k]!==undefined&&ch[k]!=='').map(k=>esc(TRK_FIELD[k]||k)+': <b>'+esc(_trkVal(k,ch[k],ctx))+'</b>');
    return { icon:'🆕', title: ch.parent_donation_id ? 'إنشاء مكوّن جديد' : 'تسجيل القنينة بالنظام', lines, tone:'ok' };
  }
  if(e.action==='DELETE'){
    return { icon:'🛑', title:'حذف نهائي للصف من قاعدة البيانات', lines:['الحالة وقت الحذف: <b>'+esc(_trkSt(ch.status))+'</b>'], tone:'bad' };
  }
  const lines=_trkChangeLines(ch, ctx);
  if(ch.is_deleted){
    if(ch.is_deleted[1]===true)  return { icon:'⛔', title:'إلغاء / حذف (ناعم)', lines, tone:'bad' };
    if(ch.is_deleted[1]===false) return { icon:'♻️', title:'استرجاع بعد الحذف', lines, tone:'ok' };
  }
  if(ch.status){
    const a=ch.status[0], b=ch.status[1];
    const t=TRK_VERB[a+'>'+b] || TRK_STATUS_TO[b] || ('تغيّرت الحالة إلى '+_trkSt(b));
    const tone=(b==='damaged'||b==='rejected_positive'||b==='rejected_medical')?'bad':(b==='dispatched'||b==='in_stock')?'ok':'';
    const icon=({damaged:'🗑️',rejected_positive:'⚠️',rejected_medical:'⛔',dispatched:'🚑',in_stock:'📦',pending_release:'⏳',pending_lab:'🧪',separated:'✂️'})[b]||'🔄';
    return { icon, title:t, lines, tone };
  }
  if(ch.serology_result){
    const v=ch.serology_result[1];
    return { icon:'🧪', title:'نتيجة الفحص: '+(v==='Positive'?'موجبة':v==='Negative'?'سالبة':_trkVal('serology_result',v,ctx)), lines, tone:v==='Positive'?'bad':'' };
  }
  if(ch.blood_type) return { icon:'🩸', title:'تحديد/تعديل الفصيلة', lines, tone:'' };
  if(ch.hospital_name||ch.patient_name||ch.dispatch_date) return { icon:'🚑', title:'تعديل بيانات الصرف', lines, tone:'' };
  return { icon:'✏️', title:'تعديل بيانات', lines, tone:'' };
}

// ---------------------------------------------------------------- «أين هي الآن»
function _trkPlace(r, ctx){
  if(_trkIsPool(r)){
    const st=r.destruction_report_id ? 'أُتلفت' : r.is_deleted ? 'ملغاة' : _trkSt(r.status);
    return '🧬 قنينة دمج (Bolling) للأرقام: '+esc(r.pool_numbers)+' — الحالة: <b>'+esc(st)+'</b>';
  }
  if(r.destruction_report_id){
    const rep=ctx.reps.get(r.destruction_report_id);
    return '🗑️ <b>أُتلفت</b> بمحضر إتلاف'+(rep?(' رقم '+esc(rep.report_no??'؟')+(rep.report_date?' بتاريخ '+esc(bbDmy(rep.report_date)):'')):'');
  }
  if(r.is_deleted){
    return '⛔ <b>ملغاة / محذوفة</b> (حذف ناعم)'+(r.exit_reason?' — السبب: '+esc(TRK_EXIT[r.exit_reason]||r.exit_reason):'');
  }
  switch(r.status){
    case 'pending_draw':      return '🩸 <b>بانتظار السحب</b> (الاستقبال)';
    case 'pending_lab':       return '🧪 <b>المختبر</b>: بانتظار الفحص/التصنيف'+(r.blood_type?' — الفصيلة '+esc(r.blood_type):'');
    case 'pending_release':   return (r.component_type==='صفائح دموية'?'🟡 <b>مخزن صفيحات الريفيوس</b>: بانتظار الدمج':'⏳ <b>بانتظار قرار الفصل</b>')+(r.blood_type?' — '+esc(r.blood_type):'')+(r.expiry_date?' — النفاد '+esc(bbDmy(r.expiry_date)):'');
    case 'in_stock':          return '📦 <b>مخزون التجهيز</b>'+(r.blood_type?' — '+esc(r.blood_type):'')+(r.expiry_date?' — النفاد '+esc(bbDmy(r.expiry_date)):'');
    case 'separated':
      if(r.pooled_into){ const p=ctx.byId.get(r.pooled_into); return '🧬 <b>دُمجت</b> بقنينة Bolling'+(p&&p.pool_numbers?' ('+esc(p.pool_numbers)+')':''); }
      return '✂️ <b>فُصلت</b> إلى مكوّنات (انظر مكوّناتها)';
    case 'dispatched':        return '🚑 <b>صُرفت</b>'+(r.hospital_name?' إلى '+esc(r.hospital_name):'')+(r.patient_name?' — المريض: '+esc(r.patient_name):'')+(r.dispatch_date?' — '+esc(bbDmy(r.dispatch_date)):'');
    case 'damaged':           return '🗑️ <b>مخزن التالفة</b> (بانتظار الإتلاف)'+(r.damage_reason?' — '+esc(r.damage_reason):'')+(r.damaged_date?' — '+esc(bbDmy(r.damaged_date)):'');
    case 'rejected_positive': return '⚠️ <b>مرفوضة دائماً</b> (نتيجة موجبة)'+(r.serology_type?' — '+esc(r.serology_type):'');
    case 'rejected_medical':  return '⛔ <b>رفض طبي</b>';
    default:                  return esc(_trkSt(r.status));
  }
}

// ---------------------------------------------------------------- «البيانات المحفوظة»
function _trkFacts(r, ctx){
  const f=[];
  const add=(l,v)=>{ if(v!==null&&v!==undefined&&v!=='') f.push('<div class="trk-fr"><span>'+esc(l)+'</span><b>'+v+'</b></div>'); };
  add('سُجّلت بالنظام', esc(bbDmyTime(r.created_at)));
  if(r.donor_name) add('المتبرع', esc(r.donor_name)+(r.donor_number?' (رقم '+esc(r.donor_number)+')':''));
  add('نوع القنينة', esc(r.bottle_type)); add('نوع التبرع', esc(r.donation_type));
  if(r.donation_date) add('تاريخ التبرع', esc(bbDmy(r.donation_date))+(r.donation_time?' '+esc(ft(r.donation_time)):''));
  add('تاريخ السحب', r.draw_date?esc(bbDmy(r.draw_date)):''); add('تاريخ النفاد', r.expiry_date?esc(bbDmy(r.expiry_date)):'');
  add('الفصيلة', esc(r.blood_type));
  add('نتيجة الفحص', r.serology_result?esc(r.serology_result==='Positive'?'موجبة':r.serology_result==='Negative'?'سالبة':r.serology_result):'');
  add('نوع الإصابة', esc(r.serology_type));
  if(r.collection_form_id){ const fm=ctx.forms.get(r.collection_form_id); add('الاستمارة', fm?('رقم '+esc(fm.form_no??'؟')+(fm.status?' — '+esc(fm.status==='closed'?'مغلقة':'مفتوحة'):'')):'مرتبطة'); }
  add('الحملة', esc(r.campaign_name));
  if(r.hospital_name||r.dispatch_date) add('الصرف', esc([r.hospital_name,r.patient_name,r.dispatch_date?bbDmy(r.dispatch_date):''].filter(Boolean).join(' — ')));
  if(r.damage_reason||r.damaged_date) add('التلف', esc([r.damage_reason,r.damaged_date?bbDmy(r.damaged_date):''].filter(Boolean).join(' — ')));
  if(r.destruction_report_id){ const rep=ctx.reps.get(r.destruction_report_id); add('محضر الإتلاف', rep?('رقم '+esc(rep.report_no??'؟')+(rep.report_date?' — '+esc(bbDmy(rep.report_date)):'')+(rep.method?' — '+esc(rep.method):'')):'مرتبط'); }
  if(r.pool_numbers) add('أرقام الدمج', esc(r.pool_numbers));
  add('ملاحظة', esc(r.bottle_note));
  if(r.exit_reason) add('سبب الخروج', esc(TRK_EXIT[r.exit_reason]||r.exit_reason));
  return f.join('');
}

// ---------------------------------------------------------------- المسار الزمني لمجموعة (قنينة + مكوّناتها)
function _trkTimeline(group, P, ctx){
  const ids=new Set(group.map(r=>r.id));
  const since=P.tracking_since ? new Date(P.tracking_since).getTime() : null;
  const items=[];
  const merged=new Map();   // دمج الأحداث المتطابقة التي حصلت بعملية واحدة (مثلاً تأكيد عدة مكوّنات)
  (P.events||[]).filter(e=>e.donation_id && ids.has(e.donation_id)).forEach(e=>{
    const key=e.txid+'|'+e.action+'|'+JSON.stringify(e.changes||{});
    if(!merged.has(key)) merged.set(key,{ e, rows:[] });
    merged.get(key).rows.push(ctx.byId.get(e.donation_id));
  });
  merged.forEach(m=>{
    const d=_trkDescribe(m.e, ctx);
    const comps=m.rows.filter(r=>r && r.parent_donation_id).map(_trkLbl);
    const who=m.e.user_name || (m.e.source==='db' ? 'قاعدة البيانات (خارج التطبيق)' : 'مستخدم غير معروف');
    items.push({ t:new Date(m.e.event_at).getTime(), ord:Number(m.e.id)||0, icon:d.icon, title:d.title, lines:d.lines, tone:d.tone, who, comps, auto:true });
  });
  // سجل العمليات القديم: قبل تفعيل التتبع التلقائي فقط (لتفادي التكرار)
  (P.audit||[]).forEach(a=>{
    const t=new Date(a.created_at).getTime();
    if(since!==null && t>=since-60000) return;
    if(!ids.has(a.record_id)) return;
    const det=(typeof humanizeAuditValues==='function') ? humanizeAuditValues(a.new_values) : '';
    items.push({ t, ord:0, icon:'📝', title:'سجل التطبيق: '+(a.action==='INSERT'?'إضافة':a.action==='DELETE'?'حذف':'تعديل'),
      lines: det?[esc(det)]:[], tone:'legacy', who:a.user_name||'النظام', comps:[], auto:false });
  });
  items.sort((x,y)=> x.t-y.t || x.ord-y.ord);
  return items;
}

function _trkItemHtml(it){
  return '<div class="trk-it '+(it.tone?'trk-'+it.tone:'')+'">'
    +'<div class="trk-it-h"><span class="trk-ic">'+it.icon+'</span><b>'+esc(it.title)+'</b>'
    +(it.comps&&it.comps.length?' <span class="pill py">'+esc([...new Set(it.comps)].join('، '))+'</span>':'')+'</div>'
    +'<div class="trk-it-m">'+esc(bbDmyTime(new Date(it.t).toISOString()))+' · '+esc(it.who)+(it.auto?'':' · <i>سجل قديم</i>')+'</div>'
    +(it.lines&&it.lines.length?'<div class="trk-it-l">'+it.lines.map(l=>'<div>'+l+'</div>').join('')+'</div>':'')
    +'</div>';
}

// ---------------------------------------------------------------- عرض النتيجة
function _trkRender(P, num, focusId){
  const rows=P.rows||[];
  const warnHtml=(P.warnings&&P.warnings.length)?'<div class="hint" style="margin:8px 0;font-size:12px;color:var(--warn,#b45309)">⚠ بعض الأقسام الجانبية تعذّر جلبها: '+P.warnings.map(w=>esc(String(w))).join(' | ')+'</div>':'';
  const byId=new Map(rows.map(r=>[r.id,r]));
  const byDonor=new Map(); rows.forEach(r=>{ if(r.donor_id) byDonor.set(r.donor_id,r); });
  const ctx={ byId, byDonor, forms:new Map((P.forms||[]).map(f=>[f.id,f])), reps:new Map((P.reports||[]).map(r=>[r.id,r])) };
  if(!rows.length){
    return '<div class="empty"><i class="ti ti-search-off"></i><p>لا توجد قنينة بالرقم '+esc(num)+'</p></div>'
      +((P.pool&&P.pool.length)?'<div class="trk-note">الرقم محجوز في مخزن الأرقام لكن لا توجد قنينة مسجّلة به.</div>':'');
  }
  let roots=rows.filter(r=>!r.parent_donation_id || !byId.has(r.parent_donation_id));
  const others=roots.length;
  if(focusId && roots.some(r=>r.id===focusId)) roots=roots.filter(r=>r.id===focusId);
  const kids=new Map();
  rows.forEach(r=>{ if(r.parent_donation_id && byId.has(r.parent_donation_id)){ if(!kids.has(r.parent_donation_id)) kids.set(r.parent_donation_id,[]); kids.get(r.parent_donation_id).push(r); } });
  const since=P.tracking_since;
  let html='';
  if(focusId && others>roots.length) html+='<div class="trk-warn">⚠️ يوجد تبرع آخر بنفس الرقم '+esc(num)+' (أُعيد استعمال الرقم). المعروض هو تبرع هذه الاستمارة فقط؛ ابحث بالرقم في تبويب «تتبع قنينة» لعرض الكل.</div>';
  else if(roots.filter(r=>!_trkIsPool(r)).length>1) html+='<div class="trk-warn">⚠️ الرقم '+esc(num)+' استُعمل لأكثر من تبرع (أُلغي أحدها وأُعيد الرقم). كل تبرع أدناه بمساره المستقل.</div>';
  html+= since
    ? '<div class="trk-note">المسار الزمني الدقيق يبدأ من '+esc(bbDmyTime(since))+' (تفعيل التتبع التلقائي). ما قبله يظهر من «سجل العمليات القديم» ومن «البيانات المحفوظة» فقط، وقد يكون ناقصاً.</div>'
    : '<div class="trk-note">التتبع التلقائي لم يسجّل أي حدث بعد؛ يظهر ما هو محفوظ بالقنينة وسجل العمليات القديم فقط.</div>';
  roots.forEach(root=>{
    const comps=(kids.get(root.id)||[]).slice().sort((a,b)=>String(a.component_type).localeCompare(String(b.component_type)));
    const group=[root,...comps];
    const title=_trkIsPool(root) ? '🧬 قنينة دمج Bolling' : ('🩸 '+esc(root.bottle_type||'')+' رقم '+esc(root.bottle_number)+(root.unit_suffix?' '+esc(root.unit_suffix):''));
    const who=root.donor_name ? '<span>'+esc(root.donor_name)+(root.donor_number?' (متبرع '+esc(root.donor_number)+')':'')+'</span>' : '';
    const badge=root.is_deleted ? '<span class="pill pr">محذوفة</span>' : '<span class="pill pg">قائمة</span>';
    const now=group.map(r=>'<div class="trk-pl"><span class="trk-pl-n">'+(r===root?'القنينة':esc(_trkLbl(r)))+'</span><span>'+_trkPlace(r,ctx)+'</span></div>').join('');
    const tl=_trkTimeline(group,P,ctx);
    const facts=group.map(r=>'<details class="trk-d"'+(r===root?' open':'')+'><summary>'+(r===root?'بيانات القنينة':'بيانات '+esc(_trkLbl(r)))+'</summary><div class="trk-facts">'+_trkFacts(r,ctx)+'</div></details>').join('');
    html+='<div class="trk-card">'
      +'<div class="trk-h"><div>'+title+' '+badge+'</div>'+who+'</div>'
      +'<div class="trk-sec">📍 أين هي الآن</div><div class="trk-now">'+now+'</div>'
      +'<div class="trk-sec">🕒 المسار الزمني (من الأول إلى الآخر)</div>'
      +(tl.length?'<div class="trk-tl">'+tl.map(_trkItemHtml).join('')+'</div>':'<div class="trk-note">لا توجد أحداث مسجّلة لهذه القنينة.</div>')
      +'<div class="trk-sec">🗂️ البيانات المحفوظة</div>'+facts
      +'</div>';
  });
  html+='<div class="trk-foot">آخر تحديث للبيانات من الخادم: '+esc(bbDmyTime(P.now))+'</div>';
  return warnHtml+html;
}

// ---------------------------------------------------------------- تشغيل البحث
async function _trkRunInto(out, n, focusId, backHtml){
  const my=++_TRK.seq;   // يتجاهل أي ردّ قديم إذا بدأ بحث أحدث
  out.innerHTML=(backHtml||'')+'<div class="empty"><i class="ti ti-loader"></i><p>جاري التتبع...</p></div>';
  try{
    const r=await db.rpc('bottle_track',{p_num:Number(n)});
    if(my!==_TRK.seq) return;
    if(r.error) throw r.error;
    out.innerHTML=(backHtml||'')+_trkRender(r.data||{rows:[]}, n, focusId);
  }catch(e){
    if(my!==_TRK.seq) return;
    out.innerHTML=(backHtml||'')+'<div class="empty"><i class="ti ti-alert-triangle"></i><p>'+_trkErr(e)+'</p></div>';
  }
}
function _trkErr(e){
  const m=String((e&&e.message)||e||'');
  if(/غير مصرّح/.test(m)) return 'التتبع للمدير فقط.';
  if(/Could not find the function|PGRST202/i.test(m)) return 'ملف التتبع غير مركَّب بقاعدة البيانات بعد. شغّل bottle-track.sql في Supabase مرة واحدة.';
  if(typeof IS_ONLINE!=='undefined' && !IS_ONLINE) return 'التتبع يحتاج اتصالاً بالإنترنت.';
  return 'تعذّر التتبع: '+esc(m);
}
async function bbTrack(numRaw){
  const input=G('trkNum'); if(input && numRaw!==undefined) input.value=String(numRaw);
  const n=_trkNum(input?input.value:numRaw);
  const out=G('trkOut'); if(!out) return;
  if(!/^\d{1,12}$/.test(n)){ out.innerHTML='<div class="empty"><i class="ti ti-alert-circle"></i><p>اكتب رقم القنينة (أرقاماً فقط)</p></div>'; return; }
  if(input) input.value=n;
  await _trkRunInto(out, n, null, '');
}

// ---------------------------------------------------------------- الاستمارات: قائمة ← أسماء ← قنينة
function _trkFormDate(f){ const v=f.last_name_at||f.printed_at||f.created_at||f.closed_at; return v?bbDmy(v):''; }
function _trkShort(r){
  if(r.destruction_report_id) return '🗑️ أُتلفت';
  if(r.is_deleted) return r.exit_reason==='medical_reject' ? '⛔ رفض طبي' : '⛔ ملغاة';
  const m={ pending_draw:'🩸 بانتظار السحب', pending_lab:'🧪 المختبر', pending_release:'⏳ بانتظار الفصل/الدمج', in_stock:'📦 مخزون', separated:'✂️ فُصلت',
            dispatched:'🚑 صُرفت', damaged:'🗑️ تالفة', rejected_positive:'⚠️ مصابة', rejected_medical:'⛔ رفض طبي' };
  return m[r.status] || esc(_trkSt(r.status));
}
async function trkFormsLoad(){
  const out=G('trkFormsOut'); if(!out) return;
  const q=(G('trkFq')&&G('trkFq').value||'').trim();
  const my=++_TRK.seq;
  out.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  try{
    const r=await db.rpc('track_forms_list',{p_q:q||null,p_limit:40});
    if(my!==_TRK.seq) return;
    if(r.error) throw r.error;
    const list=r.data||[];
    if(!list.length){ out.innerHTML='<div class="empty"><i class="ti ti-file-search"></i><p>لا توجد استمارات مطابقة</p></div>'; return; }
    out.innerHTML=list.map(f=>{
      const id=String(f.id||''); if(!/^[0-9a-f-]{36}$/i.test(id)) return '';
      const rng=(f.range_lo!=null&&f.range_hi!=null)?'من '+esc(f.range_lo)+' إلى '+esc(f.range_hi):'';
      return '<div class="trk-fc" onclick="trkFormOpen(\''+id+'\')">'
        +'<div class="trk-fc-h"><b>📋 استمارة رقم '+esc(f.form_no)+'</b><span class="pill '+(f.status==='closed'?'pg':'py')+'">'+(f.status==='closed'?'مغلقة':'مفتوحة')+'</span></div>'
        +'<div class="trk-fc-m">'+esc(f.members)+' اسم'+(rng?' · '+rng:'')+(_trkFormDate(f)?' · '+esc(_trkFormDate(f)):'')+'</div></div>';
    }).join('')+(list.length>=40?'<div class="trk-note">المعروض أحدث 40 استمارة. استعمل البحث (رقم الاستمارة أو رقم قنينة أو اسم) للوصول لغيرها.</div>':'');
  }catch(e){
    if(my!==_TRK.seq) return;
    out.innerHTML='<div class="empty"><i class="ti ti-alert-triangle"></i><p>'+_trkErr(e)+'</p></div>';
  }
}
async function trkFormOpen(id){
  const out=G('trkFormsOut'); if(!out || !/^[0-9a-f-]{36}$/i.test(String(id))) return;
  const my=++_TRK.seq;
  const back='<button class="btn trk-back" onclick="trkFormsLoad()"><i class="ti ti-chevron-right"></i> الاستمارات</button>';
  out.innerHTML=back+'<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  try{
    const r=await db.rpc('track_form_members',{p_form:id});
    if(my!==_TRK.seq) return;
    if(r.error) throw r.error;
    const f=r.data.form||{}, ms=r.data.members||[];
    _TRK.form={ id:String(id), no:f.form_no };
    out.innerHTML=back
      +'<div class="trk-card"><div class="trk-h"><div>📋 استمارة رقم '+esc(f.form_no)+' <span class="pill '+(f.status==='closed'?'pg':'py')+'">'+(f.status==='closed'?'مغلقة':'مفتوحة')+'</span></div>'
      +'<span>'+esc(ms.length)+' اسم — اضغط اسماً لتتبع قنينته</span></div>'
      +(ms.length?ms.map(m=>{
          const mid=String(m.id||''); if(!/^[0-9a-f-]{36}$/i.test(mid)) return '';
          return '<div class="trk-mb'+(m.is_deleted?' trk-mb-del':'')+'" onclick="trkFormBottle('+Number(m.bottle_number)+',\''+mid+'\')">'
            +'<div class="trk-mb-n">'+esc(m.bottle_number)+(m.unit_suffix?' '+esc(m.unit_suffix):'')+'</div>'
            +'<div class="trk-mb-i"><b>'+esc(m.donor_name||'—')+'</b><span>'+esc(m.bottle_type||'')+(m.blood_type?' · '+esc(m.blood_type):'')+'</span></div>'
            +'<div class="trk-mb-s">'+_trkShort(m)+'</div></div>';
        }).join(''):'<div class="trk-note">لا أسماء مسجّلة بهذه الاستمارة.</div>')
      +'</div>';
  }catch(e){
    if(my!==_TRK.seq) return;
    out.innerHTML=back+'<div class="empty"><i class="ti ti-alert-triangle"></i><p>'+_trkErr(e)+'</p></div>';
  }
}
async function trkFormBottle(num, donationId){
  const out=G('trkFormsOut'); if(!out || !_TRK.form) return;
  const back='<button class="btn trk-back" onclick="trkFormOpen(\''+_TRK.form.id+'\')"><i class="ti ti-chevron-right"></i> استمارة رقم '+esc(_TRK.form.no)+'</button>';
  await _trkRunInto(out, String(num), String(donationId), back);
}

// ---------------------------------------------------------------- سجل العمليات (القديم)
async function trkLoadRecent(){
  const host=G('trkRecent'); if(!host) return;
  host.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  try{
    const {data,error}=await db.from('audit_log').select('*').order('created_at',{ascending:false}).limit(100);
    if(error) throw error;
    if(data&&data.length){
      const rows=data.map(r=>`<div class="audit-row">
        <span class="a-time">${bbDmyTime(r.created_at)}</span>
        <span class="a-user">${esc(r.user_name||'النظام')}</span>
        <span class="a-action"><span class="pill ${r.action==='INSERT'?'pg':r.action==='DELETE'?'pr':'py'}">${esc(r.action)}</span></span>
        <span class="a-desc">${esc(AUDIT_TABLE_LABELS[r.table_name]||r.table_name)}${r.new_values?' — '+esc(humanizeAuditValues(r.new_values)):''}</span>
      </div>`).join('');
      host.innerHTML=`<div class="tw" style="max-height:60vh;overflow-y:auto">${rows}</div>`;
    } else host.innerHTML='<div class="empty"><i class="ti ti-shield-lock"></i><p>لا توجد سجلات بعد</p></div>';
  }catch(e){ host.innerHTML='<div class="empty"><i class="ti ti-alert-triangle"></i><p>تعذّر التحميل: '+esc((e&&e.message)||e)+'</p></div>'; }
}

function trkTab(t){
  _TRK.tab=t;
  ['forms','bottle','recent'].forEach(k=>{ const b=G('trkTab-'+k), p=G('trkPane-'+k); if(b) b.classList.toggle('on',k===t); if(p) p.style.display=(k===t)?'':'none'; });
  if(t==='recent') trkLoadRecent();
  else if(t==='forms'){ const o=G('trkFormsOut'); if(o && !o.dataset.ready){ o.dataset.ready='1'; trkFormsLoad(); } }
  else { const i=G('trkNum'); if(i) setTimeout(()=>{ try{ i.focus(); }catch(e){} },50); }
}

// ---------------------------------------------------------------- نقطة الدخول (nav('audit'))
function _trkStyle(){
  if(G('trk-style')) return;
  const s=document.createElement('style'); s.id='trk-style';
  s.textContent=`
  .trk-tabs{display:flex;gap:8px;margin-bottom:12px}
  .trk-tabs button{flex:1;padding:10px 8px;border:1px solid #E2E8F0;background:#fff;border-radius:12px;font:inherit;font-weight:700;color:#475569;cursor:pointer}
  .trk-tabs button.on{background:#BE123C;border-color:#BE123C;color:#fff}
  .trk-bar{display:flex;gap:8px;margin-bottom:10px}
  .trk-bar input{flex:1;min-width:0;padding:12px 14px;border:1.5px solid #CBD5E1;border-radius:12px;font:inherit;font-size:20px;text-align:center;letter-spacing:1px}
  .trk-card{background:#fff;border:1px solid #E2E8F0;border-radius:16px;padding:14px;margin-bottom:14px}
  .trk-h{display:flex;flex-direction:column;gap:4px;font-weight:800;font-size:17px;border-bottom:1px solid #F1F5F9;padding-bottom:10px;margin-bottom:6px}
  .trk-h span{font-weight:600;font-size:14px;color:#64748B}
  .trk-sec{font-weight:800;color:#BE123C;margin:12px 0 6px;font-size:15px}
  .trk-now{display:flex;flex-direction:column;gap:6px}
  .trk-pl{display:flex;gap:8px;align-items:flex-start;background:#F8FAFC;border-radius:10px;padding:8px 10px;font-size:14.5px;line-height:1.5}
  .trk-pl-n{font-weight:800;min-width:70px;color:#334155}
  .trk-tl{border-right:2px solid #E2E8F0;margin-right:8px;padding-right:16px}
  .trk-it{position:relative;padding:0 0 14px}
  .trk-it:before{content:'';position:absolute;right:-23px;top:6px;width:10px;height:10px;border-radius:50%;background:#94A3B8;border:2px solid #fff;box-shadow:0 0 0 1px #CBD5E1}
  .trk-it.trk-ok:before{background:#16A34A}.trk-it.trk-bad:before{background:#BE123C}.trk-it.trk-legacy:before{background:#CBD5E1}
  .trk-it-h{font-size:15px;line-height:1.5}.trk-ic{margin-left:6px}
  .trk-it-m{font-size:12.5px;color:#64748B;margin-top:1px}
  .trk-it-l{margin-top:4px;font-size:13.5px;color:#334155;display:flex;flex-direction:column;gap:2px}
  .trk-old{color:#94A3B8;text-decoration:line-through}
  .trk-d{border:1px solid #F1F5F9;border-radius:10px;margin-bottom:6px}
  .trk-d summary{padding:8px 10px;font-weight:700;cursor:pointer;color:#334155}
  .trk-facts{padding:4px 10px 10px;display:flex;flex-direction:column;gap:4px}
  .trk-fr{display:flex;justify-content:space-between;gap:10px;font-size:14px;border-bottom:1px dashed #F1F5F9;padding:3px 0}
  .trk-fr span{color:#64748B}
  .trk-note{background:#FFFBEB;border:1px solid #FDE68A;color:#92400E;border-radius:10px;padding:8px 10px;font-size:13px;margin:8px 0;line-height:1.6}
  .trk-warn{background:#FFF1F2;border:1px solid #FECDD3;color:#9F1239;border-radius:10px;padding:8px 10px;font-size:13.5px;margin:8px 0;line-height:1.6}
  .trk-fc{background:#fff;border:1px solid #E2E8F0;border-radius:14px;padding:12px 14px;margin-bottom:8px;cursor:pointer}
  .trk-fc:active{background:#F8FAFC}
  .trk-fc-h{display:flex;justify-content:space-between;align-items:center;gap:8px;font-size:16px}
  .trk-fc-m{color:#64748B;font-size:13.5px;margin-top:4px}
  .trk-back{margin-bottom:10px}
  .trk-mb{display:flex;align-items:center;gap:10px;padding:10px 6px;border-bottom:1px solid #F1F5F9;cursor:pointer}
  .trk-mb:last-child{border-bottom:none}.trk-mb:active{background:#F8FAFC}
  .trk-mb-del{opacity:.6}
  .trk-mb-n{font-weight:800;font-size:17px;min-width:64px;color:#BE123C}
  .trk-mb-i{flex:1;display:flex;flex-direction:column;min-width:0}.trk-mb-i span{font-size:12.5px;color:#64748B}
  .trk-mb-s{font-size:13px;white-space:nowrap;color:#334155}
  .trk-foot{text-align:center;color:#94A3B8;font-size:12px;margin:4px 0 20px}`;
  document.head.appendChild(s);
}

async function loadAudit(){
  _trkStyle();
  const root=G('trkRoot'); if(!root) return;
  if(!G('trkNum')){
    root.innerHTML=`
      <div class="trk-tabs">
        <button id="trkTab-forms" class="on" onclick="trkTab('forms')">📋 الاستمارات</button>
        <button id="trkTab-bottle" onclick="trkTab('bottle')">🔎 رقم قنينة</button>
        <button id="trkTab-recent" onclick="trkTab('recent')">📝 العمليات</button>
      </div>
      <div id="trkPane-forms">
        <div class="trk-bar">
          <input id="trkFq" type="text" autocomplete="off" placeholder="رقم استمارة أو قنينة أو اسم" onkeydown="if(event.key==='Enter'){event.preventDefault();trkFormsLoad();}">
          <button class="btn btn-p" onclick="trkFormsLoad()"><i class="ti ti-search"></i> بحث</button>
        </div>
        <div id="trkFormsOut"></div>
      </div>
      <div id="trkPane-bottle" style="display:none">
        <div class="trk-bar">
          <input id="trkNum" type="text" inputmode="numeric" autocomplete="off" placeholder="رقم القنينة" onkeydown="if(event.key==='Enter'){event.preventDefault();bbTrack();}">
          <button class="btn btn-p" onclick="bbTrack()"><i class="ti ti-search"></i> تتبع</button>
        </div>
        <div id="trkOut"><div class="empty"><i class="ti ti-route"></i><p>اكتب رقم القنينة (أو اقرأ باركودها) لترى مسارها من التسجيل حتى آخر مكان وصلت إليه</p></div></div>
      </div>
      <div id="trkPane-recent" style="display:none"><div id="trkRecent"></div></div>`;
  }
  trkTab(_TRK.tab||'forms');
}
