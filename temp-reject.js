// ================================================================
// المرفوضون مؤقتاً (من صلاحية الاستقبال): اسم + رقم البطاقة + الهاتف + سبب الرفض + مدة الرفض، مربوطة بسجل المتبرعين.
// تُخزَّن في جدول rejected_donors نفسه (rejection_type='مؤقت') فتظهر أيضاً بشاشة «المصابون والمرفوضون»، ويفحصها الاستقبال
// عند كتابة الاسم/البطاقة/الموبايل أو اختيار متبرع (راجع bbRejFind في index.html + _queryRejectedMatch في reception.js).
// لا حذف: «رفع الرفض» يسجّل تاريخ الرفع وسببه فقط (lifted_at / lift_note) والسجل يبقى.
// يحتاج تشغيل temp-reject.sql مرة واحدة. الإضافة/التعديل/الرفع تحتاج اتصالاً بالإنترنت (الفحص عند الاستقبال يعمل بدونه من النسخة المحلية).
// ================================================================
let _trRows=[], _trDon={}, _trFilter='active', _trQ='', _trDonor=null, _trEditId=null;
const _TR_DURS=[['7','أسبوع (7 أيام)'],['14','أسبوعان (14 يوماً)'],['30','شهر (30 يوماً)'],['90','3 أشهر (90 يوماً)'],['180','6 أشهر (180 يوماً)'],['365','سنة (365 يوماً)'],['x','مدة أخرى (عدد أيام)…']];
const _TR_REASONS=['سكري','ضغط الدم','هيموغلوبين منخفض','وزن قليل','تناول دواء','مرض حديث / حرارة','عملية جراحية','تبرع سابق قريب','حجامة / وشم / ثقب','أخرى'];

function _trCan(){ return UPROF?.role==='admin' || (typeof hasPermission==='function' && (hasPermission('temprej') || hasPermission('reception'))); }
function _trSt(r){
  if(r.lifted_at) return /^لائق طبياً/.test(r.lift_note||'') ? {k:'lifted',t:'✅ لائق طبياً',c:'#166534',bg:'#F0FDF4'} : {k:'lifted',t:'↩️ رُفع الرفض',c:'#6B7280',bg:'#F3F4F6'};
  const x=bbRejLeft(r);
  if(x && x.left<0) return {k:'expired',t:'✓ انتهت المدة',c:'#166534',bg:'#F0FDF4'};
  return {k:'active',t:'⛔ ساري'+(x?(' — '+(x.left<=0?'آخر يوم':'متبقٍ '+x.left+' يوم')):''),c:'#991B1B',bg:'#FEF2F2'};
}
async function loadTempRej(){
  const root=G('tempRejRoot'); if(!root) return;
  if(!_trCan()){ root.innerHTML='<div class="empty"><p>⛔ هذا القسم لموظفي الاستقبال والمدير</p></div>'; return; }
  root.innerHTML=`<div style="display:flex;gap:8px;flex-wrap:wrap;align-items:center;margin-bottom:10px">
      <input id="tr-q" style="padding:10px 12px;border:1px solid #D1D5DB;border-radius:10px;font-size:15px" placeholder="🔍 ابحث بالاسم أو رقم البطاقة أو الهاتف أو السبب" value="${esc(_trQ)}" oninput="_trQ=this.value;_trRender()" style="flex:1;min-width:200px">
      <button class="btn btn-p" onclick="trOpen()"><i class="ti ti-plus"></i> إضافة مرفوض مؤقتاً</button></div>
    <div class="tabs" id="tr-tabs" style="margin-bottom:10px"></div><div id="tr-list"></div>`;
  G('tr-list').innerHTML='<div class="empty"><p>جاري التحميل...</p></div>';
  try{
    _trRows=await bbFetchAll(()=>db.from('rejected_donors').select('*').eq('is_deleted',false).eq('rejection_type','مؤقت'));
    const ids=[...new Set(_trRows.map(r=>r.donor_id).filter(Boolean))]; _trDon={};
    for(let i=0;i<ids.length;i+=100){ const{data}=await db.from('donors').select('id,donor_number,full_name,birth_year').in('id',ids.slice(i,i+100)); (data||[]).forEach(d=>{ _trDon[d.id]=d; }); }
    _trRender();
  }catch(e){ G('tr-list').innerHTML='<div style="color:#B91C1C;font-weight:700">تعذّر التحميل: '+esc(e.message||String(e))+(/column|does not exist/i.test(e.message||'')?'<br><small>شغّل ملف temp-reject.sql في Supabase أولاً</small>':'')+'</div>'; }
}
function _trRender(){
  const L=G('tr-list'); if(!L) return;
  const cnt={active:0,archive:0,all:_trRows.length}; _trRows.forEach(r=>{ cnt[_trSt(r).k==='active'?'active':'archive']++; });
  G('tr-tabs').innerHTML=[['active','⛔ سارية'],['archive','🗄️ الأرشيف (منتهية / لائق طبياً)'],['all','الكل']].map(([k,l])=>`<div class="tab ${k===_trFilter?'on':''}" onclick="_trFilter='${k}';_trRender()">${l} (${cnt[k]})</div>`).join('');
  const q=normalizeAr((_trQ||'').trim()), qd=(_trQ||'').replace(/\D/g,'');
  let list=_trRows.filter(r=>_trFilter==='all'||(_trFilter==='active')===(_trSt(r).k==='active'));
  if(q) list=list.filter(r=>normalizeAr(r.full_name||'').includes(q)||normalizeAr(r.rejection_reason||'').includes(q)||(qd.length>=3&&(String(r.national_id||'').includes(qd)||String(r.mobile||'').includes(qd))));
  list.sort((a,b)=>String(b.rejection_date||'').localeCompare(String(a.rejection_date||'')));
  if(!list.length){ L.innerHTML='<div class="empty"><i class="ti ti-user-check"></i><p>لا يوجد مرفوضون في هذا العرض</p></div>'; return; }
  L.innerHTML=list.map(r=>{
    const st=_trSt(r), d=_trDon[r.donor_id], x=bbRejLeft(r);
    return `<div class="flow-card" style="align-items:flex-start;border-right:4px solid ${st.c}">
      <div style="flex:1;min-width:0">
        <div style="font-weight:800;font-size:17px">${esc(r.full_name||'—')}</div>
        <div style="font-size:14px;color:#475569;margin-top:2px">${r.national_id?'🪪 '+esc(r.national_id)+'  ':''}${r.mobile?'📞 '+esc(r.mobile):''}${!r.national_id&&!r.mobile?'<span style="color:#9CA3AF">بدون بطاقة/هاتف — المطابقة بالاسم فقط</span>':''}</div>
        <div style="font-size:15px;margin-top:4px"><b>السبب:</b> ${esc(r.rejection_reason||'—')}</div>
        <div style="font-size:14px;color:#475569;margin-top:2px">${esc(bbRejInfo(r))}</div>
        ${r.lifted_at?`<div style="font-size:13.5px;color:#6B7280;margin-top:2px">${/^لائق طبياً/.test(r.lift_note||'')?'':'رُفع'} في ${bbDmy(String(r.lifted_at).slice(0,10))}${r.lift_note?' — '+esc(r.lift_note):''}</div>`:''}
        <div style="margin-top:6px;display:flex;gap:6px;flex-wrap:wrap"><span class="pill" style="background:${st.bg};color:${st.c};font-weight:700">${st.t}</span>
          ${d?`<span class="pill py">🔗 مرتبط بالمتبرع رقم ${esc(String(d.donor_number||'—'))}</span>`:'<span class="pill" style="background:#F3F4F6;color:#6B7280">غير مرتبط بسجل المتبرعين</span>'}</div>
      </div>
      <div class="fc-act" style="flex-direction:column;gap:6px">
        <button class="btn" onclick="trOpen('${r.id}')"><i class="ti ti-pencil"></i> تعديل</button>
        ${st.k==='lifted'?`<button class="btn" onclick="trUnlift('${r.id}')"><i class="ti ti-arrow-back-up"></i> إعادة تفعيل</button>`
          :st.k==='active'?`<button class="btn" style="color:#166534;border-color:#BBF7D0" onclick="trLift('${r.id}')"><i class="ti ti-user-check"></i> لائق طبياً / رفع</button>`:''}
        <button class="btn" style="color:#B91C1C;border-color:#FECACA" onclick="trDelete('${r.id}')"><i class="ti ti-trash"></i> حذف نهائي</button>
      </div></div>`;
  }).join('');
}

// ── إضافة / تعديل ───────────────────────────────────────────────────────────────────────
function _trOv(){
  let o=G('trOv'); if(o) o.remove();
  o=document.createElement('div'); o.className='overlay on'; o.id='trOv'; o.style.zIndex=9700;
  o.innerHTML='<div class="modal" style="width:min(560px,97vw);max-height:94vh;display:flex;flex-direction:column"><div class="modal-title" id="trT"></div><div class="modal-body" id="trB" style="overflow:auto"></div><div class="modal-foot" id="trF"></div></div>';
  document.body.appendChild(o); return o;
}
function trClose(){ _trDonSeq++; clearTimeout(_trDonTimer); const o=G('trOv'); if(o) o.remove(); }
function trOpen(id){
  if(!IS_ONLINE){ toast('الإضافة والتعديل تحتاج اتصالاً بالإنترنت','error'); return; }
  const r=id?_trRows.find(x=>String(x.id)===String(id)):null; _trEditId=r?r.id:null; _trDonor=r&&r.donor_id?(_trDon[r.donor_id]||{id:r.donor_id}):null;
  _trOv(); G('trT').innerHTML='<i class="ti ti-clock-pause"></i> '+(r?'تعديل مرفوض مؤقتاً':'إضافة مرفوض مؤقتاً');
  const days=r&&Number(r.rejection_days)>0?String(r.rejection_days):'30', preset=_TR_DURS.some(d=>d[0]===days)?days:'x';
  const rs=r?r.rejection_reason||'':'';
  G('trB').innerHTML=`
    <div class="fgrp"><label>ربط بسجل المتبرعين (اختياري — بحث بالاسم أو البطاقة أو الهاتف)</label>
      <div class="ac-wrap"><input type="text" id="tr-lq" placeholder="ابحث عن متبرع مسجّل…" oninput="trDonSearch(this.value)" autocomplete="off"><div class="ac-list" id="tr-ll"></div></div>
      <div id="tr-linked" style="margin-top:6px"></div></div>
    <div class="fgrp"><label>اسم المتبرع *</label><input type="text" id="tr-name" value="${esc(r?.full_name||'')}" autocomplete="off"></div>
    <div class="fgrp"><label>رقم البطاقة الوطنية</label><input type="text" id="tr-nid" value="${esc(r?.national_id||'')}" inputmode="numeric" maxlength="20" placeholder="12 رقماً" autocomplete="off"></div>
    <div class="fgrp"><label>رقم الهاتف</label><input type="tel" id="tr-mob" value="${esc(r?.mobile||'')}" inputmode="numeric" maxlength="11" placeholder="07XXXXXXXXX" autocomplete="off"></div>
    <div class="fgrp"><label>سبب الرفض *</label><input type="text" id="tr-reason" list="tr-reasons" value="${esc(rs)}" placeholder="اختر أو اكتب السبب" autocomplete="off"><datalist id="tr-reasons">${_TR_REASONS.map(x=>`<option value="${esc(x)}">`).join('')}</datalist></div>
    <div class="fgrp"><label>مدة الرفض *</label><select id="tr-dur" onchange="G('tr-days-w').style.display=this.value==='x'?'block':'none'">${_TR_DURS.map(([v,l])=>`<option value="${v}"${v===preset?' selected':''}>${l}</option>`).join('')}</select>
      <div id="tr-days-w" style="display:${preset==='x'?'block':'none'};margin-top:6px"><input type="number" id="tr-days" min="1" max="3650" value="${preset==='x'?esc(days):''}" placeholder="عدد الأيام"></div></div>
    <div class="fgrp"><label>تاريخ بداية الرفض</label><input type="date" id="tr-date" value="${esc(String(r?.rejection_date||_bbYmd(new Date())).slice(0,10))}"></div>
    <div class="fgrp"><label>ملاحظة</label><input type="text" id="tr-note" value="${esc(r?.notes||'')}" autocomplete="off"></div>
    ${r&&r.lifted_at?'<div style="font-size:13.5px;color:#B45309;margin-bottom:6px">هذا الرفض مُنهى (لائق/مرفوع) — التعديل لا يُعيد تفعيله؛ استعمل «إعادة تفعيل» من الأرشيف.</div>':''}
    <div style="font-size:12.5px;color:#6B7280">يُمنع تسجيل التبرع لهذا الشخص حتى آخر يوم من المدة، ثم يُسمح تلقائياً. التنبيه يظهر بالاسم أو رقم البطاقة أو الهاتف.</div>`;
  G('trF').innerHTML='<button class="btn btn-p" id="trSave" onclick="trSave()"><i class="ti ti-device-floppy"></i> حفظ</button><button class="btn" onclick="trClose()">إلغاء</button>';
  _trLinkedShow();
}
function _trLinkedShow(){
  const b=G('tr-linked'); if(!b) return;
  b.innerHTML=_trDonor?`<span class="pill py">🔗 مرتبط بالمتبرع رقم ${esc(String(_trDonor.donor_number||'—'))} — ${esc(_trDonor.full_name||'')}</span> <button class="btn" style="padding:2px 8px" onclick="_trDonor=null;_trLinkedShow()">فك الربط</button>`:'';
}
let _trDonTimer=null, _trDonSeq=0, _trDonRes=[];
function _trDonHide(){ const L=G('tr-ll'); if(L){ L.classList.remove('show'); L.innerHTML=''; } }
function trDonSearch(v){
  clearTimeout(_trDonTimer); v=(v||'').trim(); const my=++_trDonSeq;
  if(v.length<3){ _trDonHide(); return; }
  _trDonTimer=setTimeout(async()=>{
    try{
      const d=v.replace(/\D/g,''), safe=v.replace(/[^0-9A-Za-z؀-ۿ ]/g,'').trim().split(/\s+/)[0]||'';
      const c=[]; if(safe.length>=3) c.push('full_name.ilike.*'+safe+'*'); if(d.length>=8){ c.push('national_id.eq.'+d); c.push('mobile.eq.'+d); }
      if(!c.length) return;
      const{data,error}=await db.from('donors').select('id,donor_number,full_name,birth_year,mobile,national_id').or(c.join(',')).limit(8); if(error) throw error;
      const L=G('tr-ll'); const q=G('tr-lq');
      // نتيجة متأخرة: النافذة أُغلقت أو الحقل فُرّغ أو بحث أحدث بدأ ← لا نعرض شيئاً
      if(!L || !q || my!==_trDonSeq || q.value.trim().length<3) return;
      _trDonRes=data||[];
      L.innerHTML=_trDonRes.map((x,i)=>`<div class="ac-item" data-i="${i}"><b>${esc(x.full_name)}</b> <span style="color:#6B7280;font-size:13px">رقم ${esc(String(x.donor_number||'—'))} — ${x.birth_year||''} ${x.mobile?'— '+esc(x.mobile):''}</span></div>`).join('')||'<div class="ac-item" style="color:#9CA3AF;cursor:default">لا نتائج</div>';
      L.classList.add('show');
    }catch(e){ console.log('donor search:',e); }
  },300);
}
function trDonPick(d){
  clearTimeout(_trDonTimer); _trDonSeq++;
  _trDonor=d; _trLinkedShow(); _trDonHide(); const q=G('tr-lq'); if(q) q.value='';
  if(!G('tr-name').value.trim()) G('tr-name').value=d.full_name||'';
  if(!G('tr-nid').value.trim() && d.national_id) G('tr-nid').value=d.national_id;
  if(!G('tr-mob').value.trim() && d.mobile) G('tr-mob').value=d.mobile;
}
// اختيار من القائمة (mousedown حتى لا يسبقه فقدان التركيز) + إغلاقها بالنقر خارجها أو Escape أو مغادرة الحقل
document.addEventListener('mousedown',e=>{
  const L=G('tr-ll'); if(!L || !L.classList.contains('show')) return;
  const it=e.target.closest&&e.target.closest('#tr-ll .ac-item');
  if(it){ e.preventDefault(); const x=_trDonRes[+it.dataset.i]; if(x) trDonPick(x); else _trDonHide(); return; }
  if(!(e.target.closest&&e.target.closest('#tr-lq'))) _trDonHide();
},true);
document.addEventListener('keydown',e=>{ if(e.key==='Escape' && G('tr-ll') && G('tr-ll').classList.contains('show')){ _trDonHide(); e.stopPropagation(); } },true);
document.addEventListener('focusout',e=>{ if(e.target&&e.target.id==='tr-lq') setTimeout(()=>{ if(document.activeElement!==G('tr-lq')) _trDonHide(); },200); });
async function trSave(){
  if(!IS_ONLINE){ toast('الحفظ يحتاج اتصالاً بالإنترنت','error'); return; }
  const name=G('tr-name').value.trim().replace(/\s+/g,' '), reason=G('tr-reason').value.trim(), note=G('tr-note').value.trim()||null;
  let nid=G('tr-nid').value.trim(), mob=G('tr-mob').value.trim();
  const dur=G('tr-dur').value, days=dur==='x'?parseInt(G('tr-days').value):parseInt(dur), date=G('tr-date').value;
  if(name.length<3){ toast('اكتب اسم المتبرع','error'); return; }
  if(!reason){ toast('اكتب سبب الرفض','error'); return; }
  if(!(days>=1 && days<=3650)){ toast('مدة الرفض: عدد أيام بين 1 و 3650','error'); return; }
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){ toast('تاريخ بداية الرفض غير صحيح','error'); return; }
  if(mob){ mob=normIraqiMobile(mob); if(!/^07\d{9}$/.test(mob)){ toast('رقم الهاتف 11 رقماً ويبدأ بـ 07','error'); return; } }
  if(nid){ if(/^\d+$/.test(nid)){ if(nid.length!==12){ toast('رقم البطاقة الوطنية 12 رقماً ('+nid.length+' من 12)','error'); return; } } else if(nid.length<3){ toast('رقم الهوية قصير','error'); return; } }
  const b=G('trSave'); if(b) b.disabled=true;
  load(true);
  try{
    // ربط تلقائي بسجل المتبرعين: بالبطاقة أو الموبايل فقط وبشرط تطابق واحد (الاسم وحده ملتبس فلا يُربَط تلقائياً)
    let donor=_trDonor;
    if(!donor){
      for(const [col,val] of [['national_id',nid],['mobile',mob]]){
        if(!val||donor) continue;
        const{data}=await db.from('donors').select('id,donor_number,full_name').eq(col,val).limit(2);
        if(data&&data.length===1) donor=data[0];
      }
    }
    // منع التكرار: شخص مرفوض سارٍ بنفس البطاقة/الهاتف/سجل المتبرع → عدّل السجل الموجود
    const others=_trRows.filter(r=>String(r.id)!==String(_trEditId||''));
    const dup=bbRejFind(others,{name:'',nid,mob,donorId:donor?donor.id:null});
    if(dup){ toast('⛔ هذا الشخص مرفوض مؤقتاً أصلاً ('+dup.full_name+') — عدّل السجل الموجود بدل إضافة جديد','error',8000); return; }
    const sim=bbRejFind(others,{name,nid:'',mob:'',donorId:null});
    if(sim && !(await bbConfirm('يوجد مرفوض ساري باسم مشابه: «'+sim.full_name+'». هل هذا شخص آخر وتريد المتابعة؟'))) return;
    const row={full_name:name,national_id:nid||null,mobile:mob||null,rejection_reason:reason,rejection_date:date,rejection_type:'مؤقت',rejection_days:days,donor_id:donor?donor.id:null,notes:note};
    let err, rid=_trEditId;
    if(_trEditId){
      const r=await db.from('rejected_donors').update(row).eq('id',_trEditId).select('id'); err=r.error;
      if(!err && (!r.data||r.data.length!==1)) err={message:'لم يُحفظ التعديل (قد لا تملك الصلاحية على هذا السجل)'};
    } else {
      const r=await db.from('rejected_donors').insert({...row,created_by:SES?.user?.id}).select('id'); err=r.error; rid=r.data&&r.data[0]&&r.data[0].id;
    }
    if(err){ throw new Error(/column|does not exist|schema cache/i.test(err.message||'')?'شغّل ملف temp-reject.sql في Supabase أولاً ('+err.message+')':err.message); }
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:_trEditId?'UPDATE':'INSERT',table_name:'rejected_donors',record_id:rid,new_values:{...row,linked:!!donor}}); }catch(e){}
    if(typeof cacheRejectedDonors==='function'){ try{ await cacheRejectedDonors(); }catch(e){} }
    trClose(); toast('✅ '+(_trEditId?'عُدّل':'سُجّل')+' الرفض المؤقت — '+days+' يوماً'+(donor?' (مرتبط بسجل المتبرعين)':''),'success',5000);
    await loadTempRej();
  }catch(e){ toast('خطأ: '+(e.message||e),'error',8000); const b2=G('trSave'); if(b2) b2.disabled=false; }
  finally{ load(false); }
}

// ── رفع الرفض / إعادة التفعيل (لا حذف) ─────────────────────────────────────────────────
function trLift(id){
  if(!IS_ONLINE){ toast('يحتاج اتصالاً بالإنترنت','error'); return; }
  const r=_trRows.find(x=>String(x.id)===String(id)); if(!r) return;
  _trOv(); G('trT').innerHTML='<i class="ti ti-user-check"></i> إنهاء الرفض';
  G('trB').innerHTML=`<div style="font-weight:800;font-size:18px;margin-bottom:6px">${esc(r.full_name)}</div><div style="font-size:14px;color:#6B7280;margin-bottom:10px">يُسمح له بالتبرع بشكل طبيعي فوراً. ينتقل السجل إلى الأرشيف بتاريخ الإنهاء.</div>
    <label style="display:flex;gap:8px;align-items:center;padding:10px;border:1.5px solid #BBF7D0;border-radius:10px;margin-bottom:8px;cursor:pointer;background:#F0FDF4"><input type="radio" name="tr-lk" value="fit" checked style="width:18px;height:18px"> <b>✅ لائق طبياً</b></label>
    <label style="display:flex;gap:8px;align-items:center;padding:10px;border:1.5px solid #E5E7EB;border-radius:10px;margin-bottom:8px;cursor:pointer"><input type="radio" name="tr-lk" value="other" style="width:18px;height:18px"> رفع الرفض لسبب آخر</label>
    <div class="fgrp"><label>ملاحظة (إلزامية عند «سبب آخر»)</label><input type="text" id="tr-lnote" placeholder="مثال: تقرير طبي / فحص بتاريخ ..." autocomplete="off"></div>`;
  G('trF').innerHTML=`<button class="btn btn-p" id="trSave" onclick="trLiftGo('${r.id}')">تأكيد</button><button class="btn" onclick="trClose()">إلغاء</button>`;
}
async function trLiftGo(id){
  const fit=(document.querySelector('input[name="tr-lk"]:checked')||{}).value!=='other', n0=(G('tr-lnote')?.value||'').trim();
  if(!fit && !n0){ toast('اكتب سبب رفع الرفض','error'); return; }
  const note=fit?('لائق طبياً'+(n0?' — '+n0:'')):n0;
  load(true);
  try{
    const r=await db.from('rejected_donors').update({lifted_at:new Date().toISOString(),lift_note:note}).eq('id',id).select('id');
    if(r.error) throw new Error(/column|does not exist|schema cache/i.test(r.error.message||'')?'شغّل ملف temp-reject.sql في Supabase أولاً':r.error.message);
    if(!r.data||r.data.length!==1) throw new Error('لم يُحفظ (قد لا تملك الصلاحية على هذا السجل)');
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'rejected_donors',record_id:id,new_values:{lifted:true,note}}); }catch(e){}
    if(typeof cacheRejectedDonors==='function'){ try{ await cacheRejectedDonors(); }catch(e){} }
    trClose(); toast('✅ '+(fit?'لائق طبياً':'رُفع الرفض')+' — يُسمح بتبرعه الآن','success',4500); await loadTempRej();
  }catch(e){ toast('خطأ: '+(e.message||e),'error',8000); }
  finally{ load(false); }
}
async function trUnlift(id){
  if(!(await bbConfirm('إعادة تفعيل الرفض لهذا الشخص (يعود ساري المفعول إن لم تنتهِ مدته)؟'))) return;
  load(true);
  try{
    const r=await db.from('rejected_donors').update({lifted_at:null,lift_note:null}).eq('id',id).select('id');
    if(r.error) throw r.error; if(!r.data||r.data.length!==1) throw new Error('لم يُحفظ');
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'UPDATE',table_name:'rejected_donors',record_id:id,new_values:{lifted:false}}); }catch(e){}
    if(typeof cacheRejectedDonors==='function'){ try{ await cacheRejectedDonors(); }catch(e){} }
    toast('✅ أُعيد تفعيل الرفض','success',4000); await loadTempRej();
  }catch(e){ toast('خطأ: '+(e.message||e),'error',8000); }
  finally{ load(false); }
}

// ── حذف نهائي (حذف حقيقي بلا رجعة — لسجلات «مرفوض مؤقتاً» فقط) ─────────────────────────────
async function trDelete(id){
  if(!IS_ONLINE){ toast('الحذف يحتاج اتصالاً بالإنترنت','error'); return; }
  const r=_trRows.find(x=>String(x.id)===String(id)); if(!r) return;
  if(!(await bbConfirm('حذف «'+r.full_name+'» نهائياً من المرفوضين مؤقتاً؟\nهذا حذف حقيقي ولا يمكن التراجع عنه، وسيُسمح له بالتبرع فوراً. (نسخة السجل تبقى بسجل التتبع).'))) return;
  load(true);
  try{
    let ok=false;
    const rp=await db.rpc('temp_reject_delete',{p_id:String(id)});
    if(!rp.error){ if(!rp.data||!rp.data.ok) throw new Error('السجل غير موجود أو ليس رفضاً مؤقتاً'); ok=true; }
    else if(/temp_reject_delete|PGRST202|could not find/i.test((rp.error.code||'')+' '+(rp.error.message||''))){
      // دالة الحذف لم تُنشأ بعد: محاولة حذف مباشر، وإن منعته سياسة الصلاحيات نطلب تشغيل SQL
      const d=await db.from('rejected_donors').delete().eq('id',id).eq('rejection_type','مؤقت').select('id');
      if(d.error || !d.data || d.data.length!==1) throw new Error('شغّل ملف temp-reject.sql (دالة temp_reject_delete) في Supabase أولاً');
      ok=true;
      try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'rejected_donors',record_id:id,old_values:r}); }catch(e){}
    } else throw rp.error;
    if(ok){
      if(typeof cacheRejectedDonors==='function'){ try{ await cacheRejectedDonors(); }catch(e){} }
      toast('🗑️ حُذف نهائياً','success',4000); await loadTempRej();
    }
  }catch(e){ toast('خطأ: '+(e.message||e),'error',9000); }
  finally{ load(false); }
}
