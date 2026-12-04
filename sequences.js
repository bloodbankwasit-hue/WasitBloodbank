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
    for(const s of cs){ const nxt=cs.filter(x=>String(x.created_at)>String(s.created_at)).map(x=>x.created_at).sort()[0]||null;
      campRes[s.id]=await campReservedCount(s.start_number,s.end_number,s.notes==='تجديد تلقائي'?s.created_at:null,nxt); } }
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
    return `<div class="seq-card ${s.is_active?'active':''}">
      <button class="seq-edit" onclick="openEditSeq('${s.id}','${s.bottle_type}',${s.current_number},${s.end_number},${s.start_number})">تعديل</button>
      <div class="seq-type">${s.bottle_type}</div>
      <div class="seq-num">${isCamp ? (campRes[s.id]||0) : s.current_number}</div>
      ${isCamp?'<div style="font-size:13.5px;color:#6B7280;font-weight:700">محجوز لحملات</div>':''}
      <div class="seq-range">${s.start_number} ← ${s.end_number}</div>
      <div class="seq-remain ${cls}">${isCamp?'غير محجوز':'متبقي'}: ${remain} قنينة (${pct}%${isCamp?' محجوز':''})</div>
      ${_pn?'<div style="margin-top:4px;font-size:13.5px;font-weight:700;color:#0F766E">♻️ + '+_pn+' رقم معاد بالمخزن (يُستخدم أولاً) — المتاح فعلياً: '+(remain+_pn)+'</div>':''}
      ${(!retired&&seqKey(s.bottle_type)===s.bottle_type&&_tpl[s.bottle_type])?'<div style="margin-top:6px;font-size:13px;font-weight:700;color:#1D4ED8">🔄 عند الانتهاء: '+(isCamp?'يتجدد تلقائياً ':'يتجدد تلقائياً')+' من '+_tpl[s.bottle_type].start+' إلى '+_tpl[s.bottle_type].end+'</div>':''}
      ${retired?'<div style="margin-top:6px;font-size:13.5px;font-weight:700;color:#6B7280">متوقف — النوع صار ضمن «'+SEQ_SHARED_KEY+'» (يمكن حذفه)</div>':''}
      ${ignored?'<div style="margin-top:6px;font-size:13.5px;font-weight:700;color:#B45309">⚠ غير مستخدم — يوجد تسلسل أحدث لنفس النوع (احذفه من «تعديل»)</div>':''}
    </div>`;
  }).join('');
}

function openAddSeqModal(){
  ['sq-from','sq-to','sq-notes'].forEach(id=>{const e=G(id);if(e)e.value='';});
  G('sq-type').value=SEQ_SHARED_KEY;
  G('addSeqModal').classList.add('on');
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

async function saveNewSeq(){
  const type=G('sq-type').value;
  const from=parseInt(G('sq-from').value);
  const to=parseInt(G('sq-to').value);
  const notes=G('sq-notes').value.trim();
  if(!type||!from||!to||from>=to){toast('تحقق من البيانات','error');return;}
  load(true);
  { const _m=await bbRangeClash(from,to); if(_m){ load(false); toast('⛔ '+_m+'. غيّر الأرقام','error',9000); return; } }
  const{error}=await db.from('bottle_sequences').insert({
    bottle_type:type,start_number:from,end_number:to,current_number:from,
    is_active:true,notes:notes||null
  });
  if(!error){ await seqDropPool(type); await seqTplSetFirst(seqKey(type),from,to); }
  load(false);
  if(error){toast('خطأ: '+error.message,'error');return;}
  toast('✅ تم إضافة تسلسل '+type,'success');
  G('addSeqModal').classList.remove('on');
  await loadSeqGrid();
  refreshExpiryNotifications();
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
  const rows=[[SEQ_SHARED_KEY,'بقية الأنواع (أحادي، ثنائي، رباعي، رباعي SAG، مفلتر)'],['تريما','تريما'],['ريفيوس','ريفيوس'],['الحملات','الحملات (تتجدد لما تنحجز كل أرقامها)']];
  let ov=G('seqTplModal'); if(ov) ov.remove();
  ov=document.createElement('div'); ov.className='overlay on'; ov.id='seqTplModal';
  ov.innerHTML='<div class="modal" style="width:min(640px,96vw)"><div class="modal-title"><i class="ti ti-refresh"></i> قوالب التجديد التلقائي</div><div class="modal-body">'
    +'<div style="font-size:14.5px;color:#6B7280;margin-bottom:10px">عند انتهاء التسلسل الفعّال لأي نوع، يبدأ تسلسل جديد تلقائياً بهذا المدى. لا تتأثر التسلسلات الحالية.</div>'
    +rows.map((r,i)=>`<div style="padding:10px;border:1px solid #E5E7EB;border-radius:12px;margin-bottom:8px"><div style="font-weight:800;margin-bottom:6px">${esc(r[1])}</div><div style="display:flex;gap:8px"><div class="fgrp" style="flex:1"><label>من</label><input type="number" id="tpl-f${i}" value="${t[r[0]]?t[r[0]].start:''}"></div><div class="fgrp" style="flex:1"><label>إلى</label><input type="number" id="tpl-t${i}" value="${t[r[0]]?t[r[0]].end:''}"></div></div></div>`).join('')
    +'</div><div class="modal-foot"><button class="btn btn-p" onclick="seqTplSave()">💾 حفظ</button><button class="btn" onclick="G(\'seqTplModal\').remove()">إلغاء</button></div></div>';
  document.body.appendChild(ov);
  window._tplKeys=rows.map(r=>r[0]);
}
async function seqTplSave(){
  const keys=window._tplKeys||[], v={};
  for(let i=0;i<keys.length;i++){
    const a=parseInt(G('tpl-f'+i).value), b=parseInt(G('tpl-t'+i).value);
    if(!a||!b||a>=b){ toast('تحقق من أرقام «'+keys[i]+'»: من يجب أن يكون أصغر من إلى','error',6000); return; }
    v[keys[i]]={start:a,end:b};
  }
  for(let i=0;i<keys.length;i++) for(let j=i+1;j<keys.length;j++) if(v[keys[i]].start<=v[keys[j]].end && v[keys[j]].start<=v[keys[i]].end){ toast('⛔ مدى «'+keys[i]+'» يتداخل مع «'+keys[j]+'»','error',7000); return; }
  load(true);
  const{error}=await db.from('app_settings').upsert({key:'seq_templates',value:v,updated_by:SES?.user?.id,updated_at:new Date().toISOString()},{onConflict:'key'});
  load(false);
  if(error){ toast('خطأ: '+error.message+(/app_settings|relation/i.test(error.message||'')?' — شغّل SQL جدول الإعدادات':''),'error',8000); return; }
  toast('✅ حُفظت قوالب التجديد','success');
  G('seqTplModal').remove(); await loadSeqGrid();
}
