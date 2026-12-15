// ================================================================
// BOTTLE SEQUENCES MANAGEMENT
// ================================================================
async function loadSeqGrid(){
  const grid = G('seqGrid');
  if(!grid) return;
  const{data,error}=await db.from('bottle_sequences').select('*').order('bottle_type');
  if(error||!data){ grid.innerHTML='<div class="empty"><p>تعذّر التحميل</p></div>'; return; }
  if(!data.length){ grid.innerHTML='<div class="empty"><p>لا توجد تسلسلات</p></div>'; return; }

  // Reception always uses the NEWEST active sequence of a bottle type; any older active one of the
  // same type is ignored (and never used as a fallback), so it is flagged on its card.
  const inUse={};
  data.filter(s=>s.is_active).forEach(s=>{
    const c=inUse[s.bottle_type];
    if(!c || String(s.created_at)>String(c.created_at)) inUse[s.bottle_type]=s;
  });
  const campRes={};
  { const cs=data.filter(x=>x.bottle_type===SEQ_CAMP);
    for(const s of cs){ const nxt=cs.filter(x=>campIsRenewal(x) && String(x.created_at)>String(s.created_at) && x.start_number<=s.end_number && x.end_number>=s.start_number).map(x=>x.created_at).sort()[0]||null;   // الفاصل الزمني فقط عند «تجديد» لنفس المدى (نطاقات الحملات المختلفة مستقلة)
      campRes[s.id]=await campReservedCount(s.start_number,s.end_number,campIsRenewal(s)?s.created_at:null,nxt); } }
  let _tpl={}; try{ _tpl=await seqTplGet(); }catch(e){}
  // الأرقام المعادة بالمخزن (تُخدم أولاً قبل العدّاد): تُحسب مع المتبقي حتى لا يظهر النقص وكأنه ضياع
  const poolN={};
  try{ const{data:pl}=await db.from('bottle_number_pool').select('bottle_type').limit(5000); (pl||[]).forEach(p=>{ poolN[p.bottle_type]=(poolN[p.bottle_type]||0)+1; }); }catch(e){}
  grid.innerHTML = data.map(s=>{
    const isCamp = s.bottle_type===SEQ_CAMP;
    const remain = isCamp ? Math.max(0,(s.end_number-s.start_number+1)-(campRes[s.id]||0)) : Math.max(0, s.end_number - s.current_number + 1);   // current_number is the NEXT unused number
    const span = s.end_number - s.start_number;
    const pct = isCamp ? ((s.end_number-s.start_number+1)>0 ? Math.min(100,(campRes[s.id]||0)/(s.end_number-s.start_number+1)*100).toFixed(0) : '0') : span>0 ? Math.min(100, Math.max(0, (s.current_number - s.start_number)/span*100)).toFixed(0) : '0';
    const _pn = (!isCamp && s.is_active && inUse[s.bottle_type] && inUse[s.bottle_type].id===s.id) ? (poolN[s.bottle_type]||0) : 0;
    const cls = (remain+_pn) > 500 ? 'ok' : (remain+_pn) > 100 ? 'warn' : 'danger';
    const retired = SEQ_SHARED.includes(s.bottle_type);   // تسلسل قديم لنوع صار ضمن التسلسل المشترك
    const ignored = !retired && s.is_active && inUse[s.bottle_type] && inUse[s.bottle_type].id!==s.id;
    const cb=bbCbtGet(s.bottle_type);
    return `<div class="seq-card ${s.is_active?'active':''}">
      <button class="seq-edit" onclick="openEditSeq('${s.id}','${s.bottle_type}',${s.current_number},${s.end_number},${s.start_number})">تعديل</button>
      <div class="seq-type">${esc(srCardTitle(s,isCamp))}${cb?' <span style="font-size:12px;font-weight:800;color:#fff;background:#BE123C;border-radius:8px;padding:1px 7px;vertical-align:middle">مخصص</span>':''}${cb&&!cb.active?' <span style="font-size:12px;font-weight:800;color:#92400E;background:#FEF3C7;border-radius:8px;padding:1px 7px;vertical-align:middle">موقوف</span>':''}</div>
      ${cb?cbtInfoHtml(cb,s.notes):''}
      ${srCardInfo(s,isCamp)}
      <div class="seq-num">${isCamp ? (campRes[s.id]||0) : s.current_number}</div>
      ${isCamp?'<div style="font-size:13.5px;color:#6B7280;font-weight:700">محجوز لحملات</div>':''}
      <div class="seq-range">${s.start_number} ← ${s.end_number}</div>
      <div class="seq-remain ${cls}">${isCamp?'غير محجوز':'متبقي'}: ${remain} قنينة (${pct}%${isCamp?' محجوز':''})</div>
      ${_pn?'<div style="margin-top:4px;font-size:13.5px;font-weight:700;color:#0F766E">♻️ + '+_pn+' رقم معاد بالمخزن (يُستخدم أولاً) — المتاح فعلياً: '+(remain+_pn)+'</div>':''}
      ${srRenewLine(s,isCamp,retired,_tpl)}
      ${retired?'<div style="margin-top:6px;font-size:13.5px;font-weight:700;color:#6B7280">متوقف — النوع صار ضمن «'+SEQ_SHARED_KEY+'» (يمكن حذفه)</div>':''}
      ${ignored?'<div style="margin-top:6px;font-size:13.5px;font-weight:700;color:#B45309">⚠ غير مستخدم — يوجد تسلسل أحدث لنفس النوع (احذفه من «تعديل»)</div>':''}
      ${srCardBtn(s,isCamp)}
      ${cb?'<button class="btn" style="margin-top:8px;font-size:14px;padding:5px 10px" onclick="cbtEditOpen(\''+esc(cb.name).replace(/\'/g,'')+'\')">⚙️ إعدادات النوع (الاسم/الصلاحية/الفصل)</button>':''}
    </div>`;
  }).join('')
  + SEQR.normal.filter(r=>!data.some(s=>s.bottle_type===r.key)).map(r=>`<div class="seq-card">
      <div class="seq-type">${esc(r.name)} <span style="font-size:12px;font-weight:800;color:#fff;background:#BE123C;border-radius:8px;padding:1px 7px;vertical-align:middle">نطاق مخصص</span></div>
      <div style="font-size:13px;color:#6B7280;margin-top:4px">الأنواع: ${esc(r.types.join('، '))}</div>
      <div class="seq-remain danger">لا يوجد تسلسل أرقام — أضف أرقاماً من «إضافة نطاق تسلسل»</div>
      <button class="btn" style="margin-top:8px;font-size:14px;padding:5px 10px" onclick='srEditNormalOpen(${JSON.stringify(r.key).replace(/'/g,"&#39;")})'>⚙️ إعدادات النطاق</button></div>`).join('');
}

// سطر التجديد التلقائي بالبطاقة: لكل نطاق قالبه (نطاق الحملات المسمّى له قالبه، لا قالب الحملات الأصلي)
function srRenewLine(s,isCamp,retired,tpl){
  if(retired||!s.is_active) return '';
  const named=isCamp&&!!SEQR.camp[String(s.id)];
  const key=isCamp?(named?seqTplCampKey(s.notes||''):SEQ_CAMP):(seqKey(s.bottle_type)===s.bottle_type?s.bottle_type:null);
  if(!key) return '';
  const T=tpl[key];
  if(T) return '<div style="margin-top:6px;font-size:13px;font-weight:700;color:#1D4ED8">🔄 عند الانتهاء: يتجدد تلقائياً من '+T.start+' إلى '+T.end+'</div>';
  if(named||SEQR.normal.some(r=>r.key===s.bottle_type)) return '<div style="margin-top:6px;font-size:13px;font-weight:700;color:#6B7280">⏸ بلا تجديد تلقائي — حدده من «قوالب التجديد»</div>';
  return '';
}
// ===== بطاقة التسلسل: عنوان + أنواع + أزرار النطاق =====
function srCardTitle(s,isCamp){
  if(isCamp){ const nm=(s.notes&&s.notes!=='تجديد تلقائي'&&SEQR.camp[s.id])?s.notes:''; return nm?('الحملات — '+nm):'الحملات'; }
  const r=SEQR.normal.find(x=>x.key===s.bottle_type); if(r) return r.name;
  if(s.bottle_type===SEQ_SHARED_KEY) return 'بقية الأنواع';
  return s.bottle_type;
}
function srCardInfo(s,isCamp){
  let types=null, extra='';
  if(isCamp) types=seqrCampTypes(s.id);
  else if(s.bottle_type===SEQ_SHARED_KEY) types=SEQ_SHARED;
  else { const r=SEQR.normal.find(x=>x.key===s.bottle_type); if(r){ types=r.types; if(r.details) extra='<br>📝 '+esc(r.details); } }
  if(!types) return '';
  return '<div style="font-size:13px;color:#6B7280;margin-top:4px;line-height:1.7">'+(isCamp?'الأنواع المسموحة بالحملات: ':'الأنواع: ')+esc(types.join('، '))+extra+'</div>';
}
function srCardBtn(s,isCamp){
  if(isCamp && SEQR.camp[s.id]) return '<button class="btn" style="margin-top:8px;font-size:14px;padding:5px 10px" onclick=\'srEditCampOpen('+JSON.stringify(String(s.id)).replace(/\'/g,"&#39;")+','+JSON.stringify(s.notes||'').replace(/\'/g,"&#39;")+')\'>⚙️ الاسم والأنواع</button>';
  if(isCamp) return '';   // نطاق الحملات الأصلي (بلا اسم): لا يُمسّ لأن فاصل «التجديد» بين الدورات يعتمد على ملاحظته
  if(SEQR.normal.some(x=>x.key===s.bottle_type)) return '<button class="btn" style="margin-top:8px;font-size:14px;padding:5px 10px" onclick=\'srEditNormalOpen('+JSON.stringify(s.bottle_type).replace(/\'/g,"&#39;")+')\'>⚙️ إعدادات النطاق</button>';
  return '';
}
function cbtInfoHtml(cb,notes){
  const sp = cb.sep ? 'يُفصل مثل «'+cb.sep+'»' : 'لا يُفصل — يذهب للتجهيز مباشرة';
  return '<div style="font-size:13px;color:#475569;font-weight:700;margin:2px 0 6px;line-height:1.7">🧩 صلاحية '+cb.days+' يوماً — '+sp+' — يُستعمل باستمارة التبرع بالمركز'
    +(cb.details?'<br>📝 '+esc(cb.details):'')+(notes&&notes!=='تجديد تلقائي'?'<br>🗒️ '+esc(notes):'')+'</div>';
}

// عند تعديل/إضافة تسلسل: الأرقام المعادة القديمة (مخزن الأرقام المعادة) لهذا النوع تُهمَل حتى يأخذ المتبرع التالي من التسلسل الجديد مباشرة.
// تُسجَّل الأرقام المهمَلة بسجل التتبع. (لا خطر تكرار: الأرقام المهمَلة لن تُصرف مجدداً.)
async function seqDropPool(type){
  let n=0;
  try{
    const{data}=await db.from('bottle_number_pool').select('id,bottle_number').eq('bottle_type',type);
    if(data&&data.length){
      const{error}=await db.from('bottle_number_pool').delete().eq('bottle_type',type);
      if(!error){
        n=data.length;
        try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'bottle_number_pool',record_id:null,old_values:{bottle_type:type,count:data.length,numbers:data.map(x=>x.bottle_number).slice(0,300)}}); }catch(e){}
      }
    }
  }catch(e){}
  try{ if(window.bbm&&bbm.resetBN) await bbm.resetBN(type); }catch(e){}   // يحدّث لقطة التسلسل المحلية ويمسح «الرقم التالي» القديم
  return n;
}

// ===== سجل الأنواع المخصصة (app_settings) =====
// يقرأ أحدث نسخة من الخادم (لا يعتمد على النسخة المحلية) ثم يعدّلها ويحفظها؛ بدون اتصال يُرفض (حتى لا تتعارض أجهزة).
async function cbtMutate(fn){
  if(!IS_ONLINE) throw new Error('هذه العملية تحتاج اتصالاً بالإنترنت');
  const r=await db.from('app_settings').select('value').eq('key',CBT_KEY).maybeSingle();
  if(r.error) throw r.error;
  if(r._cached) throw new Error('لا يوجد اتصال بالخادم');
  const list=bbCbtClean(r.data&&r.data.value||[]);
  const out=fn(list.map(x=>Object.assign({},x)));
  const clean=bbCbtClean(out);
  const w=await db.from('app_settings').upsert({key:CBT_KEY,value:clean,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'});
  if(w.error) throw w.error;
  if(w._queued) throw new Error('تعذّر الحفظ الفوري (لا اتصال)');
  bbCbtSet(clean);
  return clean;
}
async function cbtSqlReady(){ try{ const r=await db.rpc('bb_custom_types_ready'); return !r.error && !r._queued && r.data===true; }catch(e){ return false; } }
const cbtNorm=v=>String(v||'').replace(/\s+/g,' ').trim();
function cbtNameError(name,except){
  if(name.length<2) return 'الاسم قصير';
  if(name.length>40) return 'الاسم طويل (الحد 40 حرفاً)';
  if(/[|\\\/'"<>`]/.test(name)) return 'الاسم لا يحتوي على الرموز | / \\ \' " < > `';
  const low=name.toLowerCase();
  if(CBT_BUILTIN.some(b=>b.toLowerCase()===low)) return 'الاسم «'+name+'» محجوز لنوع موجود';
  if(CBT.some(t=>t.name!==except && t.name.toLowerCase()===low)) return 'يوجد نوع مخصص بنفس الاسم';
  return '';
}
// ================================================================
// نطاقات التسلسل: إضافة نطاق (تبرع طبيعي / حملات) — النوع شيء والنطاق شيء آخر
//  • نطاق تبرع طبيعي جديد: اسم + أنواع (كل نوع بنطاق عادي واحد فقط، ومدموجة الأنواع لها نفس الفصل) + من/إلى
//  • إضافة أرقام لنطاق عادي موجود: من/إلى فقط (كما كان)
//  • نطاق حملات: اسم + أنواع (النوع يجوز بأكثر من نطاق حملات) + من/إلى، ويظهر بقائمة نطاقات الحملات
// ================================================================
const SR_BUILTIN_RANGES=[[SEQ_SHARED_KEY,'بقية الأنواع',SEQ_SHARED],['ريفيوس','ريفيوس',['ريفيوس']],['تريما','تريما',['تريما']]];
const SR_BASE_TYPES=['مفلتر','ريفيوس','رباعي','رباعي SAG','ثنائي','أحادي','تريما'];
const srAllTypes=()=>SR_BASE_TYPES.concat(CBT.map(t=>t.name));
// نطاق التبرع العادي الذي يملك النوع (أو null)
function srOwner(t){
  if(SEQ_SHARED.includes(t)) return SEQ_SHARED_KEY;
  if(t==='ريفيوس'||t==='تريما') return t;
  const r=SEQR.normal.find(x=>x.types.includes(t)); if(r) return r.key;
  if(Array.isArray(SEQR.have) && SEQR.have.includes(t) && bbCbtGet(t)) return t;   // نوع مخصص من نسخة سابقة له تسلسل باسمه
  return null;
}
function srOwnerName(k){ const b=SR_BUILTIN_RANGES.find(x=>x[0]===k); if(b) return b[1]; const r=SEQR.normal.find(x=>x.key===k); return r?r.name:k; }
// بصمة الفصل: أنواع لها نفس المكوّنات تُعدّ «نفس الفصل»
function srSig(t){ if(t==='تريما') return 'trima'; const c=COMPONENT_RULES[t]; return (c&&c.length)?c.map(x=>x.type).join('|'):'none'; }
function srSigLabel(t){ const g=srSig(t); return g==='none'?'لا يُفصل':(g==='trima'?'تريما (سحب آلي)':'يُفصل'); }
// تحقق دمج أنواع بنطاق عادي: كلها بنفس الفصل. يرجع نص الخطأ أو ''
function srCheckSameSep(types){
  if(types.length<2) return '';
  const s0=srSig(types[0]);
  const bad=types.find(t=>srSig(t)!==s0);
  return bad ? 'لا يمكن دمج «'+types[0]+'» ('+srSigLabel(types[0])+') مع «'+bad+'» ('+srSigLabel(bad)+') بنفس النطاق — يجب أن يكون لهما نفس الفصل' : '';
}
function srNameError(name,opt){
  opt=opt||{};
  if(name.length<2) return 'الاسم قصير';
  if(name.length>40) return 'الاسم طويل (الحد 40 حرفاً)';
  if(/[|\\\/'"<>`]/.test(name)) return 'الاسم لا يحتوي على الرموز | / \\ \' " < > `';
  const low=name.toLowerCase();
  if(opt.kind==='camp'){
    if(opt.campNames && opt.campNames.some(n=>String(n).toLowerCase()===low)) return 'يوجد نطاق حملات بنفس الاسم';
    return '';
  }
  if(low==='الحملات') return 'الاسم محجوز';
  if(SR_BUILTIN_RANGES.some(b=>b[0].toLowerCase()===low||b[1].toLowerCase()===low)) return 'الاسم «'+name+'» محجوز لنطاق موجود';
  if(SEQR.normal.some(r=>r.key!==opt.exceptKey && (r.key.toLowerCase()===low||r.name.toLowerCase()===low))) return 'يوجد نطاق بنفس الاسم';
  // اسم النطاق يجوز أن يساوي اسم نوع فقط إذا كان هذا النوع ضمن النطاق نفسه (حتى لا يلتبس مفتاح النطاق بنوع آخر)
  if(srAllTypes().some(t=>t.toLowerCase()===low) && !(opt.types||[]).some(t=>t.toLowerCase()===low)) return 'الاسم يطابق نوع قنينة موجود («'+name+'») — اختر اسماً آخر أو أدخل ذلك النوع ضمن النطاق';
  return '';
}
// سجل النطاقات (app_settings.seq_ranges): يقرأ أحدث نسخة من الخادم ثم يعدّلها (بدون اتصال يُرفض حتى لا تتعارض الأجهزة)
async function srMutate(fn){
  if(!IS_ONLINE) throw new Error('هذه العملية تحتاج اتصالاً بالإنترنت');
  const r=await db.from('app_settings').select('value').eq('key',SEQR_KEY).maybeSingle();
  if(r.error) throw r.error;
  if(r._cached) throw new Error('لا يوجد اتصال بالخادم');
  const cur=seqrClean(r.data&&r.data.value||{});
  const out=seqrClean(fn(JSON.parse(JSON.stringify(cur))));
  const w=await db.from('app_settings').upsert({key:SEQR_KEY,value:out,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'});
  if(w.error) throw w.error;
  if(w._queued) throw new Error('تعذّر الحفظ الفوري (لا اتصال)');
  seqrSet(out);
  return out;
}
async function srSqlReady(){ try{ const r=await db.rpc('bb_seq_ranges_ready'); return !r.error && !r._queued && r.data===true; }catch(e){ return false; } }

let _sqKeys=[];
async function openAddSeqModal(){
  _sqKeys=[];
  try{ const r=await db.from('bottle_sequences').select('bottle_type'); _sqKeys=[...new Set(((r&&r.data)||[]).map(x=>x.bottle_type))].filter(k=>k!==SEQ_CAMP); }catch(e){}
  const keys=[]; SR_BUILTIN_RANGES.forEach(b=>keys.push([b[0],b[1]]));
  SEQR.normal.forEach(r=>{ if(!keys.some(k=>k[0]===r.key)) keys.push([r.key,r.name]); });
  _sqKeys.forEach(k=>{ if(!keys.some(x=>x[0]===k)) keys.push([k,k]); });
  const box=G('addSeqBox');
  box.innerHTML=`<div class="modal-title">💉 إضافة نطاق تسلسل</div><div class="modal-body"><div class="fgrid">
    <div class="fgrp s2"><label>نوع النطاق *</label><select id="sq-kind" onchange="sqKindChanged()"><option value="normal">🩸 نطاق تبرع طبيعي (استمارة التبرع بالمركز)</option><option value="camp">🚐 نطاق حملات (يُختار عند إضافة الحملة)</option></select></div>
    <div class="fgrp s2" id="sq-target-wrap"><label>النطاق *</label><select id="sq-target" onchange="sqKindChanged()">${keys.map(k=>'<option value="'+esc(k[0])+'">'+esc(k[1])+' — إضافة أرقام لنطاق موجود</option>').join('')}<option value="__new__">➕ نطاق جديد…</option></select></div>
    <div class="fgrp s2" id="sq-name-wrap" style="display:none"><label id="sq-name-lbl">اسم النطاق *</label><input type="text" id="sq-name" maxlength="40" placeholder="مثال: حملات الأقضية"></div>
    <div class="fgrp s2" id="sq-types-wrap" style="display:none"><label id="sq-types-lbl">الأنواع التي يشملها النطاق *</label><div id="sq-types" style="display:flex;flex-direction:column;gap:6px;border:1.5px solid #EEF2F6;border-radius:12px;padding:10px;background:#FAFAFA"></div></div>
    <div class="fgrp s2" id="sq-form-wrap" style="display:none"><label>الاستمارة *</label><select id="sq-form"></select></div>
    <div class="fgrp s2" id="sq-tpl-wrap" style="display:none"><label>تجديد تلقائي عند انتهاء الأرقام (اختياري)</label><div style="display:flex;gap:8px"><input type="text" inputmode="numeric" id="sq-tpl-from" placeholder="من" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')"><input type="text" inputmode="numeric" id="sq-tpl-to" placeholder="إلى" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')"></div><div style="font-size:12.5px;color:#6B7280;margin-top:4px;line-height:1.6">إن تركتهما فارغين لا يتجدد النطاق (تضيف أرقامه يدوياً). وتقدر تحدده أو تغيّره لاحقاً من «قوالب التجديد».</div></div>
    <div class="fgrp s2" id="sq-details-wrap" style="display:none"><label>تفاصيل (اختياري)</label><input type="text" id="sq-details" maxlength="300" placeholder="وصف مختصر للنطاق"></div>
    <div class="fgrp"><label>من رقم *</label><input type="text" inputmode="numeric" id="sq-from" placeholder="21928" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')"></div>
    <div class="fgrp"><label>إلى رقم *</label><input type="text" inputmode="numeric" id="sq-to" placeholder="25000" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')"></div>
    <div class="fgrp s2" id="sq-notes-wrap"><label>ملاحظات</label><input type="text" id="sq-notes" placeholder="اختياري"></div>
  </div><div id="sq-hint" style="font-size:13px;color:#6B7280;margin-top:8px;line-height:1.7"></div></div>
  <div class="modal-foot"><button class="btn" onclick="G('addSeqModal').classList.remove('on')">إلغاء</button><button class="btn btn-p" onclick="saveNewSeq()">💾 حفظ</button></div>`;
  G('sq-target').value=SEQ_SHARED_KEY;
  sqKindChanged();
  G('addSeqModal').classList.add('on');
}
// قائمة أنواع النطاق: عادي = الأنواع غير المملوكة فقط (البقية معطّلة مع السبب)، حملات = كل الأنواع (ما عدا تريما)
function sqTypesRender(kind,checked,boxId,cls){
  boxId=boxId||'sq-types'; cls=cls||'sq-type-cb';
  const box=G(boxId); if(!box) return;
  checked=checked||[];
  const list = kind==='camp' ? srAllTypes().filter(t=>t!=='تريما') : srAllTypes();
  box.innerHTML=list.map((t,i)=>{
    const own = kind==='camp'?null:srOwner(t), dis=!!own;
    const inf = kind==='camp' ? '' : (dis?'<span style="color:#B45309;font-size:12.5px"> — ضمن نطاق «'+esc(srOwnerName(own))+'»</span>':'<span style="color:#6B7280;font-size:12.5px"> — '+srSigLabel(t)+'</span>');
    return '<label style="display:flex;align-items:center;gap:8px;font-weight:700;'+(dis?'opacity:.55':'')+'"><input type="checkbox" class="'+cls+'" value="'+esc(t)+'"'+(dis?' disabled':'')+(checked.includes(t)&&!dis?' checked':'')+' style="width:18px;height:18px;flex:none"> <span>'+esc(t)+inf+'</span></label>';
  }).join('');
}
function sqKindChanged(){
  const kind=G('sq-kind').value, tg=G('sq-target');
  const isNew = kind==='camp' || tg.value==='__new__';
  G('sq-target-wrap').style.display = kind==='camp' ? 'none' : '';
  G('sq-name-wrap').style.display = isNew ? '' : 'none';
  G('sq-types-wrap').style.display = isNew ? '' : 'none';
  G('sq-details-wrap').style.display = (kind==='normal' && isNew) ? '' : 'none';
  G('sq-form-wrap').style.display = (kind==='normal' && isNew) ? '' : 'none';
  G('sq-tpl-wrap').style.display = isNew ? '' : 'none';
  if(kind==='normal' && isNew){ const fs=G('sq-form'), keep=fs.value; fs.innerHTML='<option value="__new__">🆕 استمارة جديدة بنفس اسم النطاق</option>'+FG_BASE.filter(g=>g.id!=='T').concat(FG.groups).map(g=>'<option value="'+esc(g.id)+'">إضافة لاستمارة «'+esc(g.name)+'» الموجودة</option>').join(''); if([...fs.options].some(o=>o.value===keep)) fs.value=keep; }
  G('sq-notes-wrap').style.display = kind==='camp' ? 'none' : '';
  G('sq-name-lbl').textContent = kind==='camp' ? 'اسم نطاق الحملات *' : 'اسم النطاق *';
  G('sq-types-lbl').textContent = kind==='camp' ? 'أنواع القناني التي تشملها حملات هذا النطاق *' : 'أنواع القناني التي يشملها النطاق *';
  if(isNew) sqTypesRender(kind, [...document.querySelectorAll('.sq-type-cb:checked')].map(x=>x.value));
  G('sq-hint').innerHTML = kind==='camp'
    ? 'النوع الواحد يجوز أن يكون بأكثر من نطاق حملات. عند إضافة حملة تختار هذا النطاق وتوزّع عليه الأنواع.'
    : (isNew ? 'النوع الواحد لا يكون إلا بنطاق تبرع عادي واحد. يمكن دمج أكثر من نوع بالنطاق نفسه بشرط أن يكون لها نفس الفصل.' : 'تُضاف الأرقام لهذا النطاق ويستمر العمل بالرقم التالي كالمعتاد.');
}
const srPickedTypes=(cls)=>[...document.querySelectorAll('.'+(cls||'sq-type-cb')+':checked')].map(x=>x.value);
// حقلا التجديد التلقائي بنافذة الإضافة: يرجع {a,b} أو null (فارغان) أو {error}
function srReadTpl(){
  const fa=normDigits(G('sq-tpl-from').value).trim(), fb=normDigits(G('sq-tpl-to').value).trim();
  if(!fa&&!fb) return null;
  const a=parseInt(fa), b=parseInt(fb);
  if(!(a>=1)||!(b>a)) return {error:'أرقام التجديد التلقائي: اكتب «من» و«إلى» معاً و«من» أصغر من «إلى»، أو اتركهما فارغين'};
  return {a,b};
}
async function saveNewSeq(){
  const kind=G('sq-kind').value, target=G('sq-target').value;
  const from=parseInt(normDigits(G('sq-from').value)), to=parseInt(normDigits(G('sq-to').value));
  if(!from||!to||from>=to){ toast('تحقق من الأرقام: «من» يجب أن يكون أصغر من «إلى»','error'); return; }
  if(kind==='camp') return srSaveCamp(from,to);
  if(target==='__new__') return srSaveNormalNew(from,to);
  return srSaveNormalExisting(target,from,to);
}
// أرقام لنطاق عادي موجود (السلوك القديم نفسه)
async function srSaveNormalExisting(key,from,to){
  const notes=G('sq-notes').value.trim();
  load(true);
  { const _m=await bbRangeClash(from,to); if(_m){ load(false); toast('⛔ '+_m+'. غيّر الأرقام','error',9000); return; } }
  const{error}=await db.from('bottle_sequences').insert({bottle_type:key,start_number:from,end_number:to,current_number:from,is_active:true,notes:notes||null});
  if(!error){ await seqDropPool(key); if([SEQ_SHARED_KEY,'ريفيوس','تريما'].includes(key)) await seqTplSetFirst(key,from,to); }   // النطاق المخصص: بدون تجديد تلقائي
  load(false);
  if(error){ toast('خطأ: '+error.message,'error'); return; }
  srHaveSet(key,true);
  toast('✅ أُضيفت أرقام لنطاق «'+srOwnerName(key)+'»','success');
  G('addSeqModal').classList.remove('on');
  await loadSeqGrid(); refreshExpiryNotifications();
}
async function srSaveNormalNew(from,to){
  let fgId=null, fgMade=false, tplSaved=null;
  const name=cbtNorm(G('sq-name').value), details=G('sq-details').value.trim(), types=srPickedTypes();
  if(!types.length){ toast('اختر نوعاً واحداً على الأقل','error'); return; }
  const ne=srNameError(name,{types}); if(ne){ toast('⛔ '+ne,'error'); return; }
  for(const t of types){ const o=srOwner(t); if(o){ toast('⛔ النوع «'+t+'» موجود بنطاق «'+srOwnerName(o)+'» — النوع لا يكون إلا بنطاق تبرع عادي واحد','error',9000); return; } }
  const se=srCheckSameSep(types); if(se){ toast('⛔ '+se,'error',9000); return; }
  const tpl=srReadTpl(); if(tpl&&tpl.error){ toast('⛔ '+tpl.error,'error',8000); return; }
  if(!IS_ONLINE){ toast('إضافة نطاق جديد تحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  try{
    if(!(await srSqlReady())){ load(false); toast('⛔ شغّل سكربت ranges.sql مرة واحدة في Supabase ثم أعد المحاولة','error',12000); return; }
    { const _m=await bbRangeClash(from,to); if(_m){ load(false); toast('⛔ '+_m+'. غيّر الأرقام','error',9000); return; } }
    if(tpl){ const _t=await seqTplCheck(name,tpl.a,tpl.b); if(_t){ load(false); toast('⛔ '+_t,'error',9000); return; } }
    const fchoice=G('sq-form').value;
    if(fchoice!=='B'){ if(!(await fgSqlReady())){ load(false); toast('⛔ شغّل سكربت forms.sql مرة واحدة في Supabase ثم أعد المحاولة (أو اختر استمارة «بقية الأنواع»)','error',12000); return; } }
    if(fchoice==='__new__'){ const fe=fgNameError(name,null); if(fe){ load(false); toast('⛔ لا يمكن إنشاء استمارة بهذا الاسم: '+fe,'error',9000); return; } }
    else if(fchoice!=='B' && fchoice!=='R' && !FG.groups.some(g=>g.id===fchoice)){ load(false); toast('⛔ الاستمارة المختارة غير موجودة','error'); return; }
    const created=new Date().toISOString();
    await srMutate(c=>{ if(c.normal.some(r=>r.key===name)) throw new Error('يوجد نطاق بنفس الاسم'); types.forEach(t=>{ if(srOwner(t)) throw new Error('النوع «'+t+'» صار بنطاق آخر'); }); c.normal.push({key:name,name,types,details,created}); return c; });
    if(fchoice!=='B'){
      try{
        await fgMutate(c=>{
          let gid=fchoice;
          if(fchoice==='__new__'){ if(c.groups.some(g=>g.name.toLowerCase()===name.toLowerCase())) throw new Error('يوجد استمارة بنفس الاسم'); gid='G'+c.next; c.next=c.next+1; c.groups.push({id:gid,name}); fgMade=true; }
          else if(gid!=='R' && !c.groups.some(g=>g.id===gid)) throw new Error('الاستمارة المختارة غير موجودة');
          fgId=gid; types.forEach(t=>{ if(t!=='تريما') c.map[t]=gid; }); return c;
        });
      }catch(e){
        try{ await srMutate(c=>{ c.normal=c.normal.filter(r=>r.key!==name); return c; }); }catch(x){}
        load(false); toast('⛔ فشل ربط الاستمارة وأُلغي النطاق: '+(e.message||e),'error',9000); return;
      }
    }
    const fgUndo=async()=>{ if(!fgId) return; try{ await fgMutate(c=>{ types.forEach(t=>{ if(c.map[t]===fgId) delete c.map[t]; }); if(fgMade) c.groups=c.groups.filter(g=>g.id!==fgId); return c; }); }catch(e){} };
    const ins=await db.from('bottle_sequences').insert({bottle_type:name,start_number:from,end_number:to,current_number:from,is_active:true,notes:null});
    if(ins.error || ins._queued){
      await fgUndo();
      try{ await srMutate(c=>{ c.normal=c.normal.filter(r=>r.key!==name); return c; }); }catch(e){}
      load(false); toast('خطأ: '+(ins.error?ins.error.message:'تعذّر الحفظ بدون اتصال')+' — أُلغي النطاق','error',8000); return;
    }
    try{ await seqDropPool(name); }catch(e){}
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'bottle_sequences',record_id:null,new_values:{range:name,kind:'normal',types,start_number:from,end_number:to,form_group:fgId}}); }catch(e){}
    if(tpl){ try{ await seqTplPut(name,tpl.a,tpl.b); tplSaved=tpl; }catch(e){ toast('⚠️ أُضيف النطاق لكن لم يُحفظ التجديد التلقائي ('+(e.message||e)+'). حدده من «قوالب التجديد»','error',10000); } }
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  srHaveSet(name,true);
  toast('✅ أُضيف النطاق «'+name+'» وتظهر أنواعه بقائمة الاستقبال'+(fgMade?' واستمارة جديدة بنفس الاسم':(fgId?' ضمن استمارة «'+bbFormGroupName(fgId)+'»':''))+(tplSaved?' — يتجدد تلقائياً من '+tplSaved.a+' إلى '+tplSaved.b:' — بلا تجديد تلقائي'),'success',8000);
  G('addSeqModal').classList.remove('on');
  await loadSeqGrid(); try{ bbCbtFillSelects(); }catch(e){} refreshExpiryNotifications();
}
async function srSaveCamp(from,to){
  const name=cbtNorm(G('sq-name').value), types=srPickedTypes();
  if(!types.length){ toast('اختر نوعاً واحداً على الأقل','error'); return; }
  const tpl=srReadTpl(); if(tpl&&tpl.error){ toast('⛔ '+tpl.error,'error',8000); return; }
  load(true);
  let id=null, tplSaved=null;
  try{
    const ex=await db.from('bottle_sequences').select('id,notes').eq('bottle_type',SEQ_CAMP);
    if(ex.error) throw ex.error;
    const ne=srNameError(name,{kind:'camp',campNames:(ex.data||[]).map(x=>x.notes).filter(n=>n&&n!=='تجديد تلقائي')}); if(ne){ load(false); toast('⛔ '+ne,'error'); return; }
    { const _m=await bbRangeClash(from,to); if(_m){ load(false); toast('⛔ '+_m+'. غيّر الأرقام','error',9000); return; } }
    if(tpl){ const _t=await seqTplCheck(seqTplCampKey(name),tpl.a,tpl.b); if(_t){ load(false); toast('⛔ '+_t,'error',9000); return; } }
    const ins=await db.from('bottle_sequences').insert({bottle_type:SEQ_CAMP,start_number:from,end_number:to,current_number:from,is_active:true,notes:name}).select('id');
    if(ins.error) throw ins.error;
    if(ins._queued||!ins.data||!ins.data[0]) throw new Error('تعذّر الحفظ بدون اتصال');
    id=ins.data[0].id;
    try{ await srMutate(c=>{ c.camp[id]={types}; return c; }); }
    catch(e){ try{ await db.from('bottle_sequences').delete().eq('id',id); }catch(x){} throw e; }
    if(tpl){ try{ await seqTplPut(seqTplCampKey(name),tpl.a,tpl.b); tplSaved=tpl; }catch(e){ toast('⚠️ أُضيف النطاق لكن لم يُحفظ التجديد التلقائي ('+(e.message||e)+'). حدده من «قوالب التجديد»','error',10000); } }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'bottle_sequences',record_id:id,new_values:{range:name,kind:'camp',types,start_number:from,end_number:to}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('✅ أُضيف نطاق الحملات «'+name+'» ويظهر عند إضافة حملة'+(tplSaved?' — يتجدد تلقائياً من '+tplSaved.a+' إلى '+tplSaved.b:' — بلا تجديد تلقائي'),'success',7000);
  G('addSeqModal').classList.remove('on');
  await loadSeqGrid(); refreshExpiryNotifications();
}

// ================================================================
// تعديل / حذف النطاق (المخصص) — الأسماء والأنواع
// ================================================================
function srEditNormalOpen(key){
  const r=SEQR.normal.find(x=>x.key===key); if(!r) return;
  let ov=G('srEditModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='srEditModal'; ov.style.zIndex=9100;
  const ka=JSON.stringify(key).replace(/"/g,'&quot;');
  ov.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">⚙️ إعدادات نطاق التبرع «${esc(r.name)}»</div><div class="modal-body"><div class="fgrid">
    <div class="fgrp s2"><label>اسم النطاق *</label><input type="text" id="sre-name" maxlength="40" value="${esc(r.name)}"></div>
    <div class="fgrp s2"><label>تفاصيل</label><input type="text" id="sre-details" maxlength="300" value="${esc(r.details||'')}"></div>
    <div class="fgrp s2"><label>الأنواع التي يشملها</label><div id="sre-types" style="display:flex;flex-direction:column;gap:6px;border:1.5px solid #EEF2F6;border-radius:12px;padding:10px;background:#FAFAFA"></div></div>
  </div><div style="font-size:12.5px;color:#6B7280;margin-top:8px;line-height:1.7">النوع لا يكون إلا بنطاق تبرع واحد، والأنواع المدموجة يجب أن يكون لها نفس الفصل. تغيير الأنواع يسري على القناني الجديدة؛ ما سُجّل سابقاً لا يتغير.</div></div>
  <div class="modal-foot"><button class="btn" style="color:#B91C1C;margin-inline-end:auto" onclick="srDeleteNormal(${ka})">🗑️ حذف النطاق</button><button class="btn" onclick="G('srEditModal').remove()">إلغاء</button><button class="btn btn-p" onclick="srSaveNormalEdit(${ka})">💾 حفظ</button></div></div>`;
  document.body.appendChild(ov);
  G('sre-types').innerHTML=srAllTypes().map(t=>{
    const own=srOwner(t), mine=own===key, dis=!!own&&!mine;
    const inf=dis?'<span style="color:#B45309;font-size:12.5px"> — ضمن نطاق «'+esc(srOwnerName(own))+'»</span>':'<span style="color:#6B7280;font-size:12.5px"> — '+srSigLabel(t)+'</span>';
    return '<label style="display:flex;align-items:center;gap:8px;font-weight:700;'+(dis?'opacity:.55':'')+'"><input type="checkbox" class="sre-type-cb" value="'+esc(t)+'"'+(dis?' disabled':'')+(mine?' checked':'')+' style="width:18px;height:18px;flex:none"> <span>'+esc(t)+inf+'</span></label>';
  }).join('');
}
async function srSaveNormalEdit(key){
  const r=SEQR.normal.find(x=>x.key===key); if(!r) return;
  const name=cbtNorm(G('sre-name').value), details=G('sre-details').value.trim(), types=srPickedTypes('sre-type-cb');
  if(!types.length){ toast('يجب أن يبقى نوع واحد على الأقل (أو احذف النطاق)','error'); return; }
  const ne=srNameError(name,{types,exceptKey:key}); if(ne){ toast('⛔ '+ne,'error'); return; }
  for(const t of types){ const o=srOwner(t); if(o && o!==key){ toast('⛔ النوع «'+t+'» موجود بنطاق «'+srOwnerName(o)+'»','error',9000); return; } }
  const se=srCheckSameSep(types); if(se){ toast('⛔ '+se,'error',9000); return; }
  if(!IS_ONLINE){ toast('التعديل يحتاج اتصالاً بالإنترنت','error'); return; }
  if(name!==key && !(await bbConfirm('تغيير اسم النطاق «'+r.name+'» إلى «'+name+'»؟\nسيُنقل تسلسله وأرقامه المعادة للاسم الجديد.\nتأكد أنه لا توجد عمليات استقبال معلّقة على أجهزة أخرى بلا نت.'))) return;
  load(true);
  const done=[]; let newKey=key;
  try{
    if(name!==key){
      for(const tb of ['bottle_sequences','bottle_number_pool']){
        const x=await db.from(tb).update({bottle_type:name}).eq('bottle_type',key);
        if(x.error) throw new Error(tb+': '+x.error.message); if(x._queued) throw new Error('تعذّر بدون اتصال');
        done.push(tb);
      }
      newKey=name;
    }
    await srMutate(c=>{ const x=c.normal.find(y=>y.key===key); if(!x) throw new Error('النطاق غير موجود'); types.forEach(t=>{ c.normal.forEach(o=>{ if(o.key!==key && o.types.includes(t)) throw new Error('النوع «'+t+'» صار بنطاق آخر'); }); }); x.key=newKey; x.name=name; x.details=details; x.types=types; return c; });
    if(newKey!==key){ try{ const st=await db.from('app_settings').select('value').eq('key','seq_templates').maybeSingle(); const v=st.data&&st.data.value; if(v&&v[key]){ const nv=Object.assign({},v); nv[newKey]=nv[key]; delete nv[key]; await db.from('app_settings').upsert({key:'seq_templates',value:nv,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'}); } }catch(e){} }
    try{ if(window.bbm&&bbm.resetBN){ bbm.resetBN(key); bbm.resetBN(newKey); } }catch(e){}
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'bottle_sequences',record_id:null,old_values:{range:r},new_values:{range:{key:newKey,name,types,details}}}); }catch(e){}
  }catch(e){
    for(const tb of done.reverse()){ try{ await db.from(tb).update({bottle_type:key}).eq('bottle_type',name); }catch(x){} }
    load(false); toast('⛔ فشل التعديل'+(done.length?' وأُعيد كل شيء لوضعه':'')+': '+(e.message||e),'error',10000); return;
  }
  load(false);
  toast('✅ تم حفظ إعدادات النطاق «'+name+'»','success',5000);
  G('srEditModal')?.remove(); await loadSeqGrid(); try{ bbCbtFillSelects(); }catch(e){}
}
async function srDeleteNormal(key){
  const r=SEQR.normal.find(x=>x.key===key); if(!r) return;
  if(!IS_ONLINE){ toast('الحذف يحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  let n=0;
  try{
    for(const t of r.types){ const q=await db.from('blood_donations').select('id',{count:'exact',head:true}).eq('bottle_type',t); if(q.error) throw q.error; if(q._cached) throw new Error('لا يوجد اتصال'); n+=q.count||0; }
  }catch(e){ load(false); toast('تعذّر الفحص: '+(e.message||e),'error'); return; }
  load(false);
  if(n>0){ toast('⛔ لا يمكن حذف النطاق: توجد '+n+' قنينة مسجّلة بأنواعه. القناني لا تُحذف أبداً.','error',11000); return; }
  if(!(await bbConfirm('حذف النطاق «'+r.name+'» وتسلسلاته؟\nلا توجد قناني مسجّلة بأنواعه. لا يمكن التراجع.'))) return;
  load(true);
  try{
    const a=await db.from('bottle_sequences').delete().eq('bottle_type',key); if(a.error) throw a.error;
    const b=await db.from('bottle_number_pool').delete().eq('bottle_type',key); if(b.error) throw b.error;
    try{ const st=await db.from('app_settings').select('value').eq('key','seq_templates').maybeSingle(); const v=st.data&&st.data.value; if(v&&v[key]){ const nv=Object.assign({},v); delete nv[key]; await db.from('app_settings').upsert({key:'seq_templates',value:nv,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'}); } }catch(e){}
    await srMutate(c=>{ c.normal=c.normal.filter(x=>x.key!==key); return c; });
    try{ if(window.bbm&&bbm.resetBN) bbm.resetBN(key); }catch(e){}
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'bottle_sequences',record_id:null,old_values:{range:r}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  srHaveSet(key,false);
  toast('🗑️ حُذف النطاق «'+r.name+'»','success');
  G('srEditModal')?.remove(); await loadSeqGrid(); try{ bbCbtFillSelects(); }catch(e){}
}
function srEditCampOpen(id,name){
  let ov=G('srEditModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='srEditModal'; ov.style.zIndex=9100;
  ov.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">⚙️ نطاق الحملات</div><div class="modal-body"><div class="fgrid">
    <div class="fgrp s2"><label>اسم النطاق *</label><input type="text" id="sre-name" maxlength="40" value="${esc(name)}"></div>
    <div class="fgrp s2"><label>أنواع القناني التي تشملها حملات هذا النطاق</label><div id="sre-types" style="display:flex;flex-direction:column;gap:6px;border:1.5px solid #EEF2F6;border-radius:12px;padding:10px;background:#FAFAFA"></div></div>
  </div><div style="font-size:12.5px;color:#6B7280;margin-top:8px;line-height:1.7">تغيير الأنواع يسري على الحملات الجديدة فقط؛ الحملات المسجّلة سابقاً لا تتغير. النوع الواحد يجوز بأكثر من نطاق حملات.</div></div>
  <div class="modal-foot"><button class="btn" onclick="G('srEditModal').remove()">إلغاء</button><button class="btn btn-p" onclick="srSaveCampEdit('${esc(id)}')">💾 حفظ</button></div></div>`;
  document.body.appendChild(ov);
  sqTypesRender('camp',seqrCampTypes(id),'sre-types','sre-type-cb');
}
async function srSaveCampEdit(id){
  const name=cbtNorm(G('sre-name').value), types=srPickedTypes('sre-type-cb');
  if(!types.length){ toast('اختر نوعاً واحداً على الأقل','error'); return; }
  if(!IS_ONLINE){ toast('التعديل يحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  try{
    const ex=await db.from('bottle_sequences').select('id,notes').eq('bottle_type',SEQ_CAMP); if(ex.error) throw ex.error;
    const row=(ex.data||[]).find(x=>String(x.id)===String(id)); if(!row) throw new Error('النطاق غير موجود');
    const oldNotes=row.notes;
    const ne=srNameError(name,{kind:'camp',campNames:(ex.data||[]).filter(x=>String(x.id)!==String(id)).map(x=>x.notes).filter(n=>n&&n!=='تجديد تلقائي')}); if(ne){ load(false); toast('⛔ '+ne,'error'); return; }
    const oldTypes=seqrCampTypes(id);
    if(name!==oldNotes){ const u=await db.from('bottle_sequences').update({notes:name}).eq('id',id); if(u.error) throw u.error; if(u._queued) throw new Error('تعذّر بدون اتصال'); }
    try{ await srMutate(c=>{ c.camp[id]=Object.assign({},c.camp[id],{types}); return c; }); }
    catch(e){ if(name!==oldNotes){ try{ await db.from('bottle_sequences').update({notes:oldNotes}).eq('id',id); }catch(x){} } throw e; }
    if(name!==oldNotes){ try{ const tt=await seqTplGet(); const ok=seqTplCampKey(oldNotes); if(tt[ok]){ const T=tt[ok]; await seqTplPut(seqTplCampKey(name),T.start,T.end); await seqTplPut(ok,null); } }catch(e){ toast('⚠️ تغيّر الاسم لكن تعذّر نقل قالب التجديد — راجع «قوالب التجديد»','error',9000); } }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'bottle_sequences',record_id:id,old_values:{range:oldNotes,types:oldTypes},new_values:{range:name,types}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('✅ تم حفظ نطاق الحملات «'+name+'»','success',5000);
  G('srEditModal')?.remove(); await loadSeqGrid();
}
function cbtMgrOpen(){
  if(!(UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission('settings')))){ toast('⛔ هذا للمدير أو من لديه صلاحية الإعدادات','error'); return; }
  let ov=G('cbtMgrModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='cbtMgrModal'; ov.style.zIndex=9050;
  const rng=t=>{ const o=srOwner(t); return o?('نطاق «'+esc(srOwnerName(o))+'»'):'<span style="color:#B45309">بلا نطاق تبرع</span>'; };
  const base=SR_BASE_TYPES.map(t=>`<div style="display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid #EEF2F6;border-radius:10px;margin-bottom:6px"><div style="flex:1"><b>${esc(t)}</b><div style="font-size:12.5px;color:#6B7280">${t==='تريما'?'سحب آلي':('صلاحية '+(WHOLE_BLOOD_DAYS[t]??'—')+' يوم — '+srSigLabel(t))} — ${rng(t)}</div></div><span style="font-size:12px;color:#6B7280;font-weight:700">أصلي</span></div>`).join('');
  const cust=CBT.map(t=>`<div style="display:flex;gap:8px;align-items:center;padding:8px 10px;border:1px solid #FDA4AF;border-radius:10px;margin-bottom:6px;background:#FFF8F9"><div style="flex:1"><b>${esc(t.name)}</b>${t.active?'':' <span style="font-size:12px;color:#92400E;font-weight:800">موقوف</span>'}<div style="font-size:12.5px;color:#6B7280">صلاحية ${t.days} يوم — ${t.sep?('يُفصل مثل «'+esc(t.sep)+'»'):'لا يُفصل'} — ${rng(t.name)}</div>${t.details?'<div style="font-size:12.5px;color:#6B7280">📝 '+esc(t.details)+'</div>':''}</div><button class="btn" style="font-size:14px;padding:5px 10px" onclick="G('cbtMgrModal').remove();cbtEditOpen('${esc(t.name).replace(/'/g,'')}')">⚙️ تعديل</button></div>`).join('');
  ov.innerHTML=`<div class="modal" style="width:min(600px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">🧪 أنواع القناني</div><div class="modal-body">
    <div style="font-size:13.5px;color:#6B7280;margin-bottom:8px;line-height:1.7">النوع يحمل مدة الصلاحية وطريقة الفصل. يعمل النوع بعد ربطه بنطاق تبرع (لاستمارة المركز) أو إدراجه بنطاق حملات من «إضافة نطاق تسلسل». صلاحية الأنواع الأصلية تُعدَّل من «مدة الصلاحية».</div>
    <button class="btn btn-p" style="margin-bottom:10px" onclick="cbtAddOpen()">➕ نوع قنينة جديد</button>
    <div style="font-weight:800;color:#BE123C;margin:6px 0">الأنواع المضافة (${CBT.length})</div>${cust||'<div style="color:#6B7280;font-size:14px;margin-bottom:8px">لا توجد أنواع مضافة بعد</div>'}
    <div style="font-weight:800;color:#374151;margin:12px 0 6px">الأنواع الأصلية</div>${base}
  </div><div class="modal-foot"><button class="btn" onclick="G('cbtMgrModal').remove()">إغلاق</button></div></div>`;
  document.body.appendChild(ov);
}
function cbtAddOpen(){
  let ov=G('cbtAddModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='cbtAddModal'; ov.style.zIndex=9100;
  ov.innerHTML=`<div class="modal" style="width:min(520px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">➕ نوع قنينة جديد</div><div class="modal-body"><div class="fgrid">
    <div class="fgrp s2"><label>اسم النوع *</label><input type="text" id="cba-name" maxlength="40" placeholder="مثال: ثلاثي"></div>
    <div class="fgrp s2"><label>مدة الصلاحية (الإكسباير) بالأيام *</label><input type="text" inputmode="numeric" id="cba-days" value="35" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')"></div>
    <div class="fgrp s2"><label>الفصل *</label><select id="cba-sep"><option value="">لا يُفصل — يذهب للتجهيز مباشرة</option>${CBT_SEP_BASES.map(b=>'<option value="'+esc(b)+'">يُفصل مثل «'+esc(b)+'» (نفس المكوّنات ومددها)</option>').join('')}</select></div>
    <div class="fgrp s2"><label>تفاصيل (اختياري)</label><input type="text" id="cba-details" maxlength="300"></div>
  </div></div><div class="modal-foot"><button class="btn" onclick="G('cbtAddModal').remove()">إلغاء</button><button class="btn btn-p" onclick="cbtAddSave()">💾 حفظ</button></div></div>`;
  document.body.appendChild(ov);
}
async function cbtAddSave(){
  const name=cbtNorm(G('cba-name').value), days=parseInt(normDigits(G('cba-days').value)), sep=G('cba-sep').value||null, details=G('cba-details').value.trim();
  const ne=cbtNameError(name,null); if(ne){ toast('⛔ '+ne,'error'); return; }
  if(SEQR.normal.some(r=>r.key.toLowerCase()===name.toLowerCase()||r.name.toLowerCase()===name.toLowerCase())){ toast('⛔ الاسم مستعمل باسم نطاق','error'); return; }
  if(!Number.isInteger(days)||days<1||days>3650){ toast('مدة الصلاحية من 1 إلى 3650 يوم','error'); return; }
  if(!IS_ONLINE){ toast('إضافة نوع جديد تحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  try{
    if(sep && !(await cbtSqlReady())){ load(false); toast('⛔ لتفعيل «يُفصل» شغّل سكربت ranges.sql مرة واحدة في Supabase ثم أعد المحاولة (أو اختر «لا يُفصل»)','error',12000); return; }
    await cbtMutate(list=>{ if(list.some(t=>t.name===name)) throw new Error('يوجد نوع بنفس الاسم'); list.push({name,days,sep,details,active:true,dest:'center',created:new Date().toISOString()}); return list; });
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'bottle_sequences',record_id:null,new_values:{bottle_type_added:name,days,sep,details}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('✅ أُضيف النوع «'+name+'». اربطه بنطاق من «إضافة نطاق تسلسل» ليظهر بالاستقبال','success',8000);
  G('cbtAddModal')?.remove(); G('cbtMgrModal')?.remove(); cbtMgrOpen(); await loadSeqGrid();
}

// ================================================================
// الاستمارات (مجموعات): إضافة / تعديل / دمج أنواع / فصل أنواع / حذف
//  T=تريما ثابتة. R=ريفيوس، B=بقية الأنواع: تُعدَّل أنواعهما. مجموعات جديدة G1,G2... باسم وأنواع.
//  نقل نوع يسري على الاستمارات الجديدة فقط؛ الاستمارات القائمة تبقى بمجموعاتها.
// ================================================================
const fgHome=t=>t==='ريفيوس'?'R':'B';   // المجموعة الأصلية للنوع (غير تريما)
async function fgSqlReady(){ try{ const r=await db.rpc('bb_form_groups_ready'); return !r.error && !r._queued && r.data===true; }catch(e){ return false; } }
async function fgMutate(fn){
  if(!IS_ONLINE) throw new Error('هذه العملية تحتاج اتصالاً بالإنترنت');
  const r=await db.from('app_settings').select('value').eq('key',FG_KEY).maybeSingle();
  if(r.error) throw r.error;
  if(r._cached) throw new Error('لا يوجد اتصال بالخادم');
  const cur=fgClean(r.data&&r.data.value||{});
  const out=fgClean(fn(JSON.parse(JSON.stringify(cur))));
  const w=await db.from('app_settings').upsert({key:FG_KEY,value:out,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'});
  if(w.error) throw w.error;
  if(w._queued) throw new Error('تعذّر الحفظ الفوري (لا اتصال)');
  fgSet(out);
  return out;
}
function fgNameError(name,exceptId){
  if(name.length<2) return 'الاسم قصير';
  if(name.length>40) return 'الاسم طويل (الحد 40 حرفاً)';
  if(/[|\\\/'"<>`]/.test(name)) return 'الاسم لا يحتوي على الرموز | / \\ \' " < > `';
  const low=name.toLowerCase();
  if(FG_BASE.some(g=>g.id!==exceptId && g.name.toLowerCase()===low)||FG.groups.some(g=>g.id!==exceptId && g.name.toLowerCase()===low)) return 'يوجد استمارة بنفس الاسم';
  return '';
}
// يحسب خريطة الأنواع الجديدة عندما تصير مجموعة X تضم بالضبط أنواع chosen (يرجع {map,error})
function fgApplyTypes(map,X,chosen){
  const out=Object.assign({},map);
  for(const t of srAllTypes()){
    if(t==='تريما') continue;
    const cur=(function(){ const g=out[t]; if(g&&(g==='R'||g==='B'||FG.groups.some(x=>x.id===g)||g===X)) return g; return fgHome(t); })();
    const want=chosen.includes(t);
    if(want && cur!==X){ if(fgHome(t)===X) delete out[t]; else out[t]=X; }
    else if(!want && cur===X){
      if(fgHome(t)===X) return {error:'النوع «'+t+'» أصله بهذه الاستمارة؛ لنقله افتح الاستمارة التي تريدها وفعّله هناك'};
      delete out[t];
    }
  }
  return {map:out};
}
function fgMgrOpen(){
  if(!(UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission('settings')))){ toast('⛔ هذا للمدير أو من لديه صلاحية الإعدادات','error'); return; }
  let ov=G('fgMgrModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='fgMgrModal'; ov.style.zIndex=9050;
  const groups=FG_BASE.concat(FG.groups);
  const rows=groups.map(g=>{
    const ts=bbFormGroupTypes(g.id);
    const btn = g.id==='T' ? '<span style="font-size:12px;color:#6B7280;font-weight:700">ثابتة</span>' : '<button class="btn" style="font-size:14px;padding:5px 10px" onclick="fgEditOpen(\''+g.id+'\')">⚙️ تعديل</button>';
    return '<div style="display:flex;gap:8px;align-items:center;padding:10px;border:1px solid '+(g.id.startsWith('G')?'#FDA4AF':'#EEF2F6')+';border-radius:10px;margin-bottom:6px"><div style="flex:1"><b>'+esc(g.name)+'</b><div style="font-size:12.5px;color:#6B7280;line-height:1.7">'+(ts.length?esc(ts.join('، ')):'لا توجد أنواع')+'</div></div>'+btn+'</div>';
  }).join('');
  ov.innerHTML=`<div class="modal" style="width:min(600px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">📋 الاستمارات</div><div class="modal-body">
    <div style="font-size:13.5px;color:#6B7280;margin-bottom:8px;line-height:1.7">كل استمارة تضم أنواعاً معينة وتظهر باسمها في السحب والتصنيف والفيروسات والفصل والأرشيف. نقل نوع من استمارة لأخرى يسري على القناني الجديدة فقط؛ ما سُجّل سابقاً يبقى باستمارته.</div>
    <button class="btn btn-p" style="margin-bottom:10px" onclick="fgAddOpen()">➕ استمارة جديدة</button>${rows}
  </div><div class="modal-foot"><button class="btn" onclick="G('fgMgrModal').remove()">إغلاق</button></div></div>`;
  document.body.appendChild(ov);
}
function fgTypesBoxHtml(X,checked,cls){
  return srAllTypes().filter(t=>t!=='تريما').map(t=>{
    const cur=bbFormGroup(t), native=fgHome(t)===X;
    const inf = cur===X ? (native?'<span style="color:#6B7280;font-size:12.5px"> — أصلي هنا</span>':'') : '<span style="color:#B45309;font-size:12.5px"> — حالياً بـ «'+esc(bbFormGroupName(cur))+'»</span>';
    return '<label style="display:flex;align-items:center;gap:8px;font-weight:700"><input type="checkbox" class="'+cls+'" value="'+esc(t)+'"'+(checked.includes(t)?' checked':'')+(native&&cur===X?' disabled':'')+' style="width:18px;height:18px;flex:none"> <span>'+esc(t)+inf+'</span></label>';
  }).join('');
}
const fgPicked=cls=>[...document.querySelectorAll('.'+cls+':checked')].map(x=>x.value);
function fgAddOpen(){
  let ov=G('fgEditModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='fgEditModal'; ov.style.zIndex=9100;
  ov.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">➕ استمارة جديدة</div><div class="modal-body"><div class="fgrid">
    <div class="fgrp s2"><label>اسم الاستمارة *</label><input type="text" id="fge-name" maxlength="40" placeholder="مثال: حملات الأقضية"></div>
    <div class="fgrp s2"><label>الأنواع التي تدخل هذه الاستمارة *</label><div id="fge-types" style="display:flex;flex-direction:column;gap:6px;border:1.5px solid #EEF2F6;border-radius:12px;padding:10px;background:#FAFAFA">${fgTypesBoxHtml('__new__',[],'fge-cb')}</div></div>
  </div></div><div class="modal-foot"><button class="btn" onclick="G('fgEditModal').remove()">إلغاء</button><button class="btn btn-p" onclick="fgSaveNew()">💾 حفظ</button></div></div>`;
  document.body.appendChild(ov);
}
async function fgSaveNew(){
  const name=cbtNorm(G('fge-name').value), types=fgPicked('fge-cb');
  const ne=fgNameError(name,null); if(ne){ toast('⛔ '+ne,'error'); return; }
  if(!types.length){ toast('اختر نوعاً واحداً على الأقل','error'); return; }
  if(!IS_ONLINE){ toast('الإضافة تحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  try{
    if(!(await fgSqlReady())){ load(false); toast('⛔ شغّل سكربت forms.sql مرة واحدة في Supabase ثم أعد المحاولة','error',12000); return; }
    let newId=null;
    await fgMutate(c=>{ const id='G'+c.next; newId=id; c.next=c.next+1; c.groups.push({id,name}); types.forEach(t=>{ if(t!=='تريما') c.map[t]=id; }); return c; });
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'collection_forms',record_id:null,new_values:{form_group:newId,name,types}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('✅ أُضيفت الاستمارة «'+name+'». القناني الجديدة بأنواعها تدخلها','success',7000);
  G('fgEditModal')?.remove(); fgMgrOpen(); try{ if(G('seqGrid')) loadSeqGrid(); }catch(e){}
}
function fgEditOpen(id){
  const g=FG_BASE.find(x=>x.id===id)||FG.groups.find(x=>x.id===id); if(!g||id==='T') return;
  let ov=G('fgEditModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='fgEditModal'; ov.style.zIndex=9100;
  const custom=id.startsWith('G');
  ov.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">⚙️ استمارة «${esc(g.name)}»</div><div class="modal-body"><div class="fgrid">
    ${custom?`<div class="fgrp s2"><label>اسم الاستمارة *</label><input type="text" id="fge-name" maxlength="40" value="${esc(g.name)}"></div>`:''}
    <div class="fgrp s2"><label>الأنواع التي بهذه الاستمارة</label><div id="fge-types" style="display:flex;flex-direction:column;gap:6px;border:1.5px solid #EEF2F6;border-radius:12px;padding:10px;background:#FAFAFA">${fgTypesBoxHtml(id,bbFormGroupTypes(id),'fge-cb')}</div></div>
  </div><div style="font-size:12.5px;color:#6B7280;margin-top:8px;line-height:1.7">تفعيل نوع هنا ينقله من استمارته الحالية. إلغاء تفعيل نوع منقول يعيده لاستمارته الأصلية. يسري على القناني الجديدة فقط.</div></div>
  <div class="modal-foot">${custom?`<button class="btn" style="color:#B91C1C;margin-inline-end:auto" onclick="fgDelete('${id}')">🗑️ حذف الاستمارة</button>`:''}<button class="btn" onclick="G('fgEditModal').remove()">إلغاء</button><button class="btn btn-p" onclick="fgSaveEdit('${id}')">💾 حفظ</button></div></div>`;
  document.body.appendChild(ov);
}
async function fgSaveEdit(id){
  const g=FG_BASE.find(x=>x.id===id)||FG.groups.find(x=>x.id===id); if(!g) return;
  const custom=id.startsWith('G');
  const name=custom?cbtNorm(G('fge-name').value):g.name, types=fgPicked('fge-cb');
  if(custom){ const ne=fgNameError(name,id); if(ne){ toast('⛔ '+ne,'error'); return; } }
  const ap=fgApplyTypes(FG.map,id,types); if(ap.error){ toast('⛔ '+ap.error,'error',9000); return; }
  if(custom && !types.length){ toast('يجب أن تبقى نوع واحد على الأقل (أو احذف الاستمارة)','error'); return; }
  if(!IS_ONLINE){ toast('التعديل يحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  try{
    if(!(await fgSqlReady())){ load(false); toast('⛔ شغّل سكربت forms.sql مرة واحدة في Supabase ثم أعد المحاولة','error',12000); return; }
    const before={name:g.name,types:bbFormGroupTypes(id)};
    await fgMutate(c=>{ const r=fgApplyTypes(c.map,id,types); if(r.error) throw new Error(r.error); c.map=r.map; if(custom){ const x=c.groups.find(y=>y.id===id); if(!x) throw new Error('الاستمارة غير موجودة'); x.name=name; } return c; });
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'collection_forms',record_id:null,old_values:{form_group:id,...before},new_values:{form_group:id,name,types}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('✅ تم حفظ الاستمارة «'+name+'»','success',5000);
  G('fgEditModal')?.remove(); fgMgrOpen();
}
async function fgDelete(id){
  const g=FG.groups.find(x=>x.id===id); if(!g) return;
  if(!IS_ONLINE){ toast('الحذف يحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  let n=0;
  try{ const q=await db.from('collection_forms').select('id',{count:'exact',head:true}).eq('form_group',id); if(q.error) throw q.error; if(q._cached) throw new Error('لا يوجد اتصال'); n=q.count||0; }
  catch(e){ load(false); toast('تعذّر الفحص: '+(e.message||e),'error'); return; }
  load(false);
  if(n>0){ toast('⛔ لا يمكن حذف «'+g.name+'»: توجد '+n+' استمارة مسجّلة بها (فيها أسماء). انقل أنواعها لاستمارة أخرى بدل الحذف — الاستمارات القديمة تبقى بأرشيفها.','error',11000); return; }
  if(!(await bbConfirm('حذف الاستمارة «'+g.name+'»؟\nأنواعها ('+bbFormGroupTypes(id).join('، ')+') تعود لاستمارتها الأصلية. لا توجد استمارات مسجّلة بها.'))) return;
  load(true);
  try{ await fgMutate(c=>{ c.groups=c.groups.filter(x=>x.id!==id); Object.keys(c.map).forEach(t=>{ if(c.map[t]===id) delete c.map[t]; }); return c; });
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'collection_forms',record_id:null,old_values:{form_group:id,name:g.name}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('🗑️ حُذفت الاستمارة «'+g.name+'»','success');
  G('fgEditModal')?.remove(); fgMgrOpen();
}

function openEditSeq(id,type,current,end,start){
  G('esq-id').value=id;
  G('esq-start').value=start||'';
  G('esq-type-lbl').textContent=type;
  G('esq-current-lbl').textContent='الرقم الحالي: '+current+' | النهاية: '+end;
  G('esq-current').value=current;
  G('esq-to').value=end;
  G('editSeqModal').classList.add('on');
}

// Delete a sequence (e.g. a duplicate of the same type). Bottles already registered keep their numbers.
async function deleteSeq(){
  const id=G('esq-id').value, type=G('esq-type-lbl').textContent;
  if(!(await bbConfirm('حذف تسلسل «'+type+'»؟\n'+G('esq-current-lbl').textContent+'\n\nالقناني المسجّلة سابقاً ما تتأثر. هل تريد الحذف؟'))) return;
  load(true);
  const{data,error}=await db.from('bottle_sequences').delete().eq('id',id).select();
  load(false);
  if(error){toast('خطأ: '+error.message,'error');return;}
  if(!data||!data.length){toast('لم يُحذف — لا توجد صلاحية للحذف','error');return;}
  await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'bottle_sequences',record_id:id,old_values:data[0]});
  if(data[0].bottle_type===SEQ_CAMP && SEQR.camp[id]){ try{ await srMutate(c=>{ delete c.camp[id]; return c; }); }catch(e){} if(data[0].is_active&&data[0].notes){ try{ await seqTplPut(seqTplCampKey(data[0].notes),null); }catch(e){} } }
  toast('🗑️ تم حذف التسلسل','success');
  G('editSeqModal').classList.remove('on');
  await loadSeqGrid();
  refreshExpiryNotifications();
}

async function saveEditSeq(){
  const id=G('esq-id').value;
  const current=parseInt(G('esq-current').value);
  const to=parseInt(G('esq-to').value);
  if(!current||!to||current>to){toast('تحقق من الأرقام','error');return;}
  const _st=parseInt(G('esq-start').value);
  if(_st && _st>current){toast('«من رقم» لا يمكن أن يكون أكبر من الرقم الحالي','error');return;}
  load(true);
  // If the current number is moved BELOW the original start (refilling with older numbers), the start
  // follows it, otherwise the card's progress percentage would be meaningless.
  { const _m=await bbRangeClash(current,to,{skipSeq:id}); if(_m){ load(false); toast('⛔ '+_m+'. غيّر الأرقام','error',9000); return; } }
  const newStart=parseInt(G('esq-start').value);
  const upd={current_number:current,end_number:to};
  if(newStart) upd.start_number=newStart;   // «من رقم» يُعدَّل صراحةً (البطاقة تعرض من–إلى منه)
  const{error}=await db.from('bottle_sequences').update(upd).eq('id',id);
  let _dropped=0;
  if(!error){ try{ const{data:_sq}=await db.from('bottle_sequences').select('bottle_type').eq('id',id).limit(1); if(_sq&&_sq[0]) _dropped=await seqDropPool(_sq[0].bottle_type); }catch(e){} }
  load(false);
  if(error){toast('خطأ: '+error.message,'error');return;}
  toast('✅ تم تحديث التسلسل — المتبرع التالي يأخذ من التسلسل الجديد'+(_dropped?' (أُهمل '+_dropped+' رقم معاد قديم)':''),'success',5000);
  G('editSeqModal').classList.remove('on');
  await loadSeqGrid();
  refreshExpiryNotifications();
}



// فحص سلامة محلي (بدون نت): تكرار أرقام القناني ضمن النسخة المحلية + العمليات المعلّقة والفاشلة
async function _localIntegrity(){
  const issues=[];
  if(window.bbm){
    const r=await bbm.runQuery('blood_donations',[['select',['id,bottle_number,bottle_type']],['eq',['is_deleted',false]]]);
    const seen=new Map(), dup=new Set();
    ((r&&r.data)||[]).forEach(x=>{ if(x.bottle_number==null) return; const k=x.bottle_number+'|'+(x.bottle_type==='تريما'?'T':'N'); if(seen.has(k)) dup.add(x.bottle_number); else seen.set(k,1); });
    if(dup.size) issues.push({level:'error',msg:'أرقام قناني مكررة محلياً: '+[...dup].slice(0,30).join('، ')+(dup.size>30?' …':'')});
  }
  try{ const q=await getPendingQueue(); if(q.length) issues.push({level:'warn',msg:q.length+' عملية معلّقة لم تُرسل للسيرفر بعد'}); }catch(e){}
  issues.push({level:'warn',msg:'هذا فحص محلي مبسّط (بدون اتصال) — أعد الفحص الكامل عند عودة الإنترنت'});
  return {ok:false,issues};
}
// فحص سلامة النظام: يطلب تقريراً من قاعدة البيانات (تكرار أرقام، عدّاد متأخر، تسلسلات متداخلة، حجوزات متعارضة...)
async function runIntegrityCheck(){
  load(true);
  let rep=null, err=null;
  let _localChk=false;
  try{ const r=await db.rpc('integrity_report'); if(r.error) err=r.error.message; else if(r._cached){ rep=await _localIntegrity(); _localChk=true; } else rep=r.data; }catch(e){ err=e.message; }
  load(false);
  let ov=G('integrityModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='integrityModal';
  const rows = err ? '<div style="color:#B91C1C;font-weight:700">تعذّر الفحص: '+esc(err)+'<br><small>تأكد من تشغيل SQL سلامة النظام</small></div>'
    : (rep.ok ? '<div style="color:#166534;font-weight:800;font-size:18px">✅ لا توجد مشاكل — الأرقام والتسلسلات سليمة</div>'
      : rep.issues.map(i=>'<div style="padding:8px 10px;margin-bottom:6px;border-radius:8px;font-weight:600;background:'+(i.level==='error'?'#FEE2E2;color:#991B1B':'#FEF3C7;color:#92400E')+'">'+(i.level==='error'?'⛔ ':'⚠️ ')+esc(i.msg)+'</div>').join(''));
  ov.innerHTML='<div class="modal" style="width:min(640px,96vw)"><div class="modal-title"><i class="ti ti-shield-check"></i> فحص سلامة النظام</div><div class="modal-body">'+rows+'</div><div class="modal-foot"><button class="btn btn-p" onclick="G(\'integrityModal\').remove()">إغلاق</button></div></div>';
  document.body.appendChild(ov);
}


// ───────── قوالب التجديد التلقائي (المدى الذي يتكرر عند انتهاء التسلسل) ─────────
async function seqTplOpen(){
  if(!(UPROF?.role==='admin' || (typeof hasPermission==='function' && hasPermission('settings')))){ toast('⛔ ما عندك صلاحية','error'); return; }
  const t=await seqTplGet();
  // [مفتاح القالب, العنوان, اختياري؟]: الأربعة الأصلية إلزامية، ونطاقاتك المضافة (عادية/حملات مسمّاة) اختيارية: فارغ = بلا تجديد تلقائي
  const rows=[[SEQ_SHARED_KEY,'بقية الأنواع (أحادي، ثنائي، رباعي، رباعي SAG، مفلتر)',false],['تريما','تريما',false],['ريفيوس','ريفيوس',false],[SEQ_CAMP,'الحملات — النطاق الأصلي (تتجدد لما تنحجز كل أرقامها)',false]];
  SEQR.normal.forEach(r=>rows.push([r.key,'نطاق التبرع «'+r.name+'»',true]));
  try{
    const cr=await db.from('bottle_sequences').select('id,notes,is_active').eq('bottle_type',SEQ_CAMP).eq('is_active',true);
    const seen=new Set();
    (cr.data||[]).filter(x=>SEQR.camp[String(x.id)]&&x.notes&&!seen.has(x.notes)&&seen.add(x.notes)).forEach(x=>rows.push([seqTplCampKey(x.notes),'نطاق الحملات «'+x.notes+'» (يتجدد لما تنحجز كل أرقامه)',true]));
  }catch(e){}
  let ov=G('seqTplModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='seqTplModal';
  ov.innerHTML='<div class="modal" style="width:min(640px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title"><i class="ti ti-refresh"></i> قوالب التجديد التلقائي</div><div class="modal-body">'
    +'<div style="font-size:14.5px;color:#6B7280;margin-bottom:10px;line-height:1.7">عند انتهاء التسلسل الفعّال لأي نطاق، يبدأ تسلسل جديد تلقائياً بهذا المدى. لا تتأثر التسلسلات الحالية. نطاقاتك المضافة اختيارية: اترك «من/إلى» فارغين إن لم تُرد تجديداً تلقائياً.</div>'
    +rows.map((r,i)=>`<div style="padding:10px;border:1px solid ${r[2]?'#FDA4AF':'#E5E7EB'};border-radius:12px;margin-bottom:8px"><div style="font-weight:800;margin-bottom:6px">${esc(r[1])}${r[2]?' <span style="font-size:12px;color:#6B7280;font-weight:700">(اختياري)</span>':''}</div><div style="display:flex;gap:8px"><div class="fgrp" style="flex:1"><label>من</label><input type="number" id="tpl-f${i}" value="${t[r[0]]?t[r[0]].start:''}"></div><div class="fgrp" style="flex:1"><label>إلى</label><input type="number" id="tpl-t${i}" value="${t[r[0]]?t[r[0]].end:''}"></div></div></div>`).join('')
    +'</div><div class="modal-foot"><button class="btn btn-p" onclick="seqTplSave()">💾 حفظ</button><button class="btn" onclick="G(\'seqTplModal\').remove()">إلغاء</button></div></div>';
  document.body.appendChild(ov);
  window._tplKeys=rows.map(r=>r[0]); window._tplOpt=rows.map(r=>r[2]);
}
async function seqTplSave(){
  const keys=window._tplKeys||[], opt=window._tplOpt||[], v={}, drop=[];
  for(let i=0;i<keys.length;i++){
    const fa=G('tpl-f'+i).value.trim(), fb=G('tpl-t'+i).value.trim();
    if(opt[i] && !fa && !fb){ drop.push(keys[i]); continue; }
    const a=parseInt(fa), b=parseInt(fb);
    if(!(a>=1)||!(b>a)){ toast('تحقق من أرقام «'+seqTplLabel(keys[i])+'»: من يجب أن يكون أصغر من إلى','error',6000); return; }
    v[keys[i]]={start:a,end:b};
  }
  const ks=Object.keys(v);
  for(let i=0;i<ks.length;i++) for(let j=i+1;j<ks.length;j++) if(v[ks[i]].start<=v[ks[j]].end && v[ks[j]].start<=v[ks[i]].end){ toast('⛔ مدى «'+seqTplLabel(ks[i])+'» يتداخل مع «'+seqTplLabel(ks[j])+'»','error',7000); return; }
  load(true);
  try{
    // نطاقاتك المضافة: لا يتداخل مدى تجديدها مع تسلسل فعّال لنطاق آخر
    for(const k of ks){ const i=keys.indexOf(k); if(!opt[i]) continue; const m=await seqTplCheck(k,v[k].start,v[k].end); if(m){ load(false); toast('⛔ «'+seqTplLabel(k)+'»: '+m,'error',9000); return; } }
    const r=await db.from('app_settings').select('value').eq('key','seq_templates').maybeSingle();
    if(r.error) throw r.error; if(r._cached) throw new Error('لا يوجد اتصال بالخادم');
    const out=Object.assign({},(r.data&&r.data.value)||{},v); drop.forEach(k=>{ delete out[k]; });
    const w=await db.from('app_settings').upsert({key:'seq_templates',value:out,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'});
    if(w.error) throw w.error; if(w._queued) throw new Error('تعذّر الحفظ الفوري (لا اتصال)');
  }catch(e){ load(false); toast('خطأ: '+(e.message||e)+(/app_settings|relation/i.test(e.message||'')?' — شغّل SQL جدول الإعدادات':''),'error',8000); return; }
  load(false);
  toast('✅ حُفظت قوالب التجديد','success');
  G('seqTplModal').remove(); await loadSeqGrid();
}


// ================================================================
// إعدادات النوع المخصص: تعديل الاسم/الصلاحية/الفصل/التفاصيل/الإيقاف + حذف النوع
// ================================================================
async function cbtCount(table,type){
  const r=await db.from(table).select('id',{count:'exact',head:true}).eq('bottle_type',type);
  if(r.error) throw r.error; if(r._cached) throw new Error('لا يوجد اتصال'); return r.count||0;
}
function cbtEditOpen(name){
  const t=bbCbtGet(name); if(!t) return;
  let ov=G('cbtEditModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='cbtEditModal'; ov.style.zIndex=9100;
  ov.innerHTML=`<div class="modal" style="width:min(560px,96vw);max-height:92vh;overflow-y:auto"><div class="modal-title">⚙️ إعدادات النوع المخصص</div><div class="modal-body">
    <div class="fgrid">
      <div class="fgrp s2"><label>الاسم *</label><input type="text" id="cbt-name" maxlength="40" value="${esc(t.name)}"></div>
      <div class="fgrp"><label>مدة الصلاحية (يوم) *</label><input type="text" inputmode="numeric" id="cbt-days" value="${t.days}" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'')"></div>
      <div class="fgrp"><label>هل يُفصل؟</label><select id="cbt-sep"><option value="">لا يُفصل</option>${CBT_SEP_BASES.map(b=>'<option value="'+esc(b)+'"'+(t.sep===b?' selected':'')+'>يُفصل مثل «'+esc(b)+'»</option>').join('')}</select></div>
      <div class="fgrp s2"><label>تفاصيل</label><input type="text" id="cbt-details" maxlength="300" value="${esc(t.details||'')}"></div>
      <div class="fgrp s2"><label>الحالة</label><select id="cbt-active"><option value="1"${t.active?' selected':''}>نشط — يظهر بقوائم الاستقبال</option><option value="0"${t.active?'':' selected'}>موقوف — يختفي من القوائم (القناني القديمة تبقى)</option></select></div>
    </div>
    <div style="font-size:12.5px;color:#6B7280;margin-top:6px;line-height:1.7">تغيير الصلاحية أو الفصل يسري على القناني الجديدة فقط؛ ما سُجّل سابقاً لا يتغير. تغيير الاسم ينتقل لكل قناني هذا النوع وتسلسلاته تلقائياً.</div>
  </div><div class="modal-foot"><button class="btn" style="color:#B91C1C;margin-inline-end:auto" onclick="cbtDelete('${esc(t.name).replace(/'/g,'')}')">🗑️ حذف النوع</button><button class="btn" onclick="G('cbtEditModal').remove()">إلغاء</button><button class="btn btn-p" onclick="cbtSave('${esc(t.name).replace(/'/g,'')}')">💾 حفظ</button></div></div>`;
  document.body.appendChild(ov);
}
async function cbtSave(oldName){
  const t=bbCbtGet(oldName); if(!t) return;
  const name=cbtNorm(G('cbt-name').value), days=parseInt(normDigits(G('cbt-days').value)), sep=G('cbt-sep').value||null, details=G('cbt-details').value.trim(), active=G('cbt-active').value==='1';
  const ne=cbtNameError(name,oldName); if(ne){ toast('⛔ '+ne,'error'); return; }
  if(!Number.isInteger(days)||days<1||days>3650){ toast('مدة الصلاحية من 1 إلى 3650 يوم','error'); return; }
  if(!IS_ONLINE){ toast('التعديل يحتاج اتصالاً بالإنترنت','error'); return; }
  load(true);
  try{
    if(sep && sep!==t.sep && !(await cbtSqlReady())){ load(false); toast('⛔ لتفعيل «يُفصل» شغّل سكربت custom-types.sql مرة واحدة في Supabase ثم أعد المحاولة','error',12000); return; }
    if(name!==oldName){ const ok=await cbtRename(oldName,name); if(!ok){ load(false); return; } }
    await cbtMutate(list=>{ const x=list.find(y=>y.name===name); if(!x) throw new Error('النوع غير موجود'); x.days=days; x.sep=sep; x.details=details; x.active=active; return list; });
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'bottle_sequences',record_id:null,old_values:{custom_type:oldName,days:t.days,sep:t.sep,details:t.details,active:t.active},new_values:{custom_type:name,days,sep,details,active}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('✅ تم حفظ إعدادات «'+name+'»','success',5000);
  G('cbtEditModal')?.remove();
  await loadSeqGrid(); refreshExpiryNotifications();
}
// تغيير اسم نوع مخصص: ينقل الاسم لكل ما يخصه بالترتيب، وإن فشلت أي خطوة يُعاد ما سبقها.
// القناني وحجوزات الحملات تحمل اسم النوع؛ أما تسلسلات الأرقام فمفتاحها اسم النطاق (لا تتأثر) إلا النوع القديم الذي مفتاح تسلسله اسمه نفسه.
async function cbtRename(oldName,newName){
  if(SEQR.normal.some(r=>r.key.toLowerCase()===newName.toLowerCase()||r.name.toLowerCase()===newName.toLowerCase())){ toast('⛔ الاسم مستعمل باسم نطاق','error'); return false; }
  const legacy = !SEQR.normal.some(r=>r.types.includes(oldName)) && srOwner(oldName)===oldName;   // تسلسله باسمه (نسخة سابقة)
  const steps=[['blood_donations','القناني'],['campaign_slots','حجوزات الحملات']];
  if(legacy) steps.unshift(['bottle_sequences','تسلسلات الأرقام'],['bottle_number_pool','الأرقام المعادة']);
  const done=[];
  const nBottles=await cbtCount('blood_donations',oldName);
  if(!(await bbConfirm('تغيير اسم «'+oldName+'» إلى «'+newName+'»؟\nسيُحدَّث اسم النوع في '+nBottles+' قنينة وفي النطاقات التي يشملها.\nتأكد أنه لا توجد عمليات استقبال معلّقة على أجهزة أخرى بلا نت.'))) return false;
  let cbtDone=false, mapDone=false;
  try{
    for(const [tb,lbl] of steps){
      const r=await db.from(tb).update({bottle_type:newName},{count:'exact'}).eq('bottle_type',oldName);
      if(r.error) throw new Error(lbl+': '+r.error.message);
      if(r._queued) throw new Error(lbl+': تعذّر بدون اتصال');
      done.push(tb);
    }
    await cbtMutate(list=>{ const x=list.find(y=>y.name===oldName); if(!x) throw new Error('النوع غير موجود'); x.name=newName; return list; });
    cbtDone=true;
    if(Object.prototype.hasOwnProperty.call(FG.map,oldName)){ try{ mapDone=true; await fgMutate(c=>{ if(c.map[oldName]){ c.map[newName]=c.map[oldName]; delete c.map[oldName]; } return c; }); }catch(e){ throw new Error('تعذّر تحديث الاستمارة: '+(e.message||e)); } }
    await srMutate(c=>{ c.normal.forEach(r=>{ r.types=r.types.map(t=>t===oldName?newName:t); }); Object.keys(c.camp).forEach(id=>{ c.camp[id].types=c.camp[id].types.map(t=>t===oldName?newName:t); }); return c; });
    if(legacy){ try{ const st=await db.from('app_settings').select('value').eq('key','seq_templates').maybeSingle(); const v=st.data&&st.data.value;
      if(v && v[oldName]){ const nv=Object.assign({},v); nv[newName]=nv[oldName]; delete nv[oldName]; await db.from('app_settings').upsert({key:'seq_templates',value:nv,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'}); } }catch(e){} }
    try{ if(window.bbm&&bbm.resetBN){ bbm.resetBN(oldName); bbm.resetBN(newName); } }catch(e){}
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'bottle_sequences',record_id:null,old_values:{custom_type_name:oldName},new_values:{custom_type_name:newName,bottles:nBottles}}); }catch(e){}
    return true;
  }catch(e){
    if(mapDone){ try{ await fgMutate(c=>{ if(c.map[newName]){ c.map[oldName]=c.map[newName]; delete c.map[newName]; } return c; }); }catch(x){} }
    if(cbtDone){ try{ await cbtMutate(list=>{ const x=list.find(y=>y.name===newName); if(x) x.name=oldName; return list; }); }catch(x){} }
    for(const tb of done.reverse()){ try{ await db.from(tb).update({bottle_type:oldName}).eq('bottle_type',newName); }catch(x){} }
    toast('⛔ فشل تغيير الاسم وأُعيد كل شيء لوضعه: '+(e.message||e),'error',10000);
    return false;
  }
}
// حذف نوع مضاف: يُمنع إن وُجدت قناني به أو كان ضمن أي نطاق (تبرع أو حملات). القناني لا تُحذف أبداً.
async function cbtDelete(name){
  const t=bbCbtGet(name); if(!t) return;
  if(!IS_ONLINE){ toast('الحذف يحتاج اتصالاً بالإنترنت','error'); return; }
  const inRanges=[]; SEQR.normal.forEach(r=>{ if(r.types.includes(name)) inRanges.push(r.name); });
  Object.keys(SEQR.camp).forEach(id=>{ if(SEQR.camp[id].types.includes(name)) inRanges.push('حملات (نطاق '+id.slice(0,4)+'…)'); });
  if(inRanges.length || (Array.isArray(SEQR.have)&&SEQR.have.includes(name))){ toast('⛔ النوع «'+name+'» داخل نطاق'+(inRanges.length?' ('+inRanges.join('، ')+')':'')+'. أزله من النطاق (⚙️ إعدادات النطاق) أولاً ثم احذفه.','error',11000); return; }
  load(true);
  let n=0, sl=0;
  try{ n=await cbtCount('blood_donations',name); sl=await cbtCount('campaign_slots',name); }catch(e){ load(false); toast('تعذّر الفحص: '+(e.message||e),'error'); return; }
  load(false);
  if(n>0||sl>0){ toast('⛔ لا يمكن حذف «'+name+'»: يوجد '+n+' قنينة و'+sl+' حجز حملة بهذا النوع. اجعل حالته «موقوف» بدل الحذف (القناني لا تُحذف أبداً).','error',10000); return; }
  if(!(await bbConfirm('حذف النوع «'+name+'»؟\nلا توجد قناني ولا حجوزات به ولا هو بأي نطاق. لا يمكن التراجع.'))) return;
  load(true);
  try{
    await cbtMutate(list=>list.filter(x=>x.name!==name));
    if(Object.prototype.hasOwnProperty.call(FG.map,name)){ try{ await fgMutate(c=>{ delete c.map[name]; return c; }); }catch(e){} }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'bottle_sequences',record_id:null,old_values:{custom_type:t}}); }catch(e){}
  }catch(e){ load(false); toast('خطأ: '+(e.message||e),'error',8000); return; }
  load(false);
  toast('🗑️ حُذف النوع «'+name+'»','success');
  G('cbtEditModal')?.remove(); await loadSeqGrid(); refreshExpiryNotifications();
}
