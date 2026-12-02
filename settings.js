// ================================================================
// SETTINGS (misc)
// ================================================================
function showAbout(){
  toast('نظام مصرف الدم — واسط | الإصدار 2.0.0 | Powered by Supabase + GitHub Pages','info',6000);
}

const WIPE_SCOPES = {
  donations:{t:'القناني (كل المراحل)',d:'حذف نهائي لكل القناني بكل مراحلها (سحب، مختبر، مخزن، تجهيز، تالف) حسب تاريخ التبرع، مع مكوناتها، والاستمارات التي تفرغ. المتبرعون لا يُمَسّون. التسلسلات ترجع تلقائياً لأصغر رقم فارغ.'},
  forms:{t:'الاستمارات',d:'حذف نهائي للاستمارات حسب تاريخ آخر اسم. القناني تبقى لكن تنفك عنها. عدّاد أرقام الاستمارات يرجع تلقائياً.'},
  dispatch:{t:'التجهيز',d:'حذف نهائي: تجهيز الرصيد الخارجي + «تجهيز بكتاب» + القناني المجهّزة (حسب التاريخ). التسلسلات ترجع تلقائياً.'},
  opening:{t:'الرصيد الخارجي',d:'حذف نهائي لكل أعداد الرصيد الخارجي. لا يخضع للتاريخ.'},
  rare:{t:'تبرعات الفصائل النادرة',d:'حذف نهائي لتبرعات الفصائل النادرة (A- B- O- AB- A+ AB+) حسب التاريخ. المتبرعون يبقون.'},
  rejected:{t:'المصابون والمرفوضون',d:'حذف نهائي لسجل المرفوضين/المصابين حسب تاريخ الرفض. انتبه: لا يمكن استرجاعها.'},
  audit:{t:'سجل التتبع',d:'حذف نهائي لسجل العمليات حسب التاريخ.'},
  bytype:{t:'🔄 تصفير حسب نوع القنينة',d:'حذف نهائي لقناني النوع (الأنواع) المختارة بكل مراحلها مع مكوّناتها، وتفريغ استماراتها، ثم يرجع التسلسل لأول رقم فارغ فيبدأ التسجيل الجديد من أول التسلسل. المتبرعون لا يُمَسّون. لا يخضع للتاريخ.'},
  fresh:{t:'⭐ بداية جديدة (كل القناني + الاستمارات + التجهيز)',d:'حذف نهائي لكل القناني بكل المراحل وكل الاستمارات وسجلات التجهيز الخارجي وكتب التجهيز ومخزن الأرقام المعادة. المتبرعون والفصائل النادرة والمصابون والمرفوضون يبقون. التسلسلات ترجع لأول رقم.'}
};
function dangerZone(){
  if(UPROF?.role!=='admin'){toast('هذا الإجراء متاح للمدير فقط','error'); return;}
  let m=document.getElementById('wipeModal'); if(m) m.remove();
  m=document.createElement('div'); m.id='wipeModal';
  m.style.cssText='position:fixed;inset:0;z-index:99980;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:14px';
  m.innerHTML='<div style="background:#fff;border-radius:14px;padding:20px;max-width:520px;width:100%;max-height:92vh;overflow:auto;box-shadow:0 10px 40px rgba(0,0,0,.35);direction:rtl">'
   +'<div style="font-size:18px;font-weight:800;color:#BE123C;margin-bottom:4px">⚠️ حذف / تصفير بيانات</div>'
   +'<div style="font-size:13.5px;color:#6B7280;margin-bottom:12px">حذف نهائي لا رجعة فيه. النسخة الاحتياطية اختيارية (فعّلها من المربع أدناه). اترك التاريخ فارغاً لحذف القسم كاملاً.</div>'
   +'<label style="font-weight:700;font-size:14px">القسم</label><select id="wp-scope" style="width:100%;padding:9px;margin:4px 0 6px" onchange="wipeScopeChange()">'+Object.entries(WIPE_SCOPES).map(([k,v])=>'<option value="'+k+'">'+v.t+'</option>').join('')+'</select>'
   +'<div id="wp-desc" style="font-size:13px;color:#374151;margin-bottom:10px"></div>'
   +'<div id="wp-types" style="display:none;margin-bottom:10px;padding:10px;border:1px solid #E5E7EB;border-radius:10px"><div style="font-weight:700;font-size:13.5px;margin-bottom:6px">اختر الأنواع</div>'+['أحادي','ثنائي','رباعي','رباعي SAG','مفلتر','ريفيوس','تريما'].map(t=>'<label style="display:inline-flex;align-items:center;gap:5px;margin:0 0 6px 12px;font-size:14px"><input type="checkbox" class="wp-type" value="'+t+'" onchange="wipeTypeChange(this)" style="width:17px;height:17px"> '+t+'</label>').join('')+'<label style="display:flex;align-items:center;gap:6px;margin-top:6px;font-size:13.5px;font-weight:600"><input type="checkbox" id="wp-keep" checked onchange="wipeClearPrev()" style="width:17px;height:17px"> إبقاء المصابين وقناني الفصائل النادرة (لا تُحذف)</label></div>'
   +'<div id="wp-dates" style="display:flex;gap:8px;margin-bottom:10px"><div style="flex:1"><label style="font-size:13px">من تاريخ</label><input type="date" id="wp-from" style="width:100%;padding:8px" onchange="wipeClearPrev()"></div><div style="flex:1"><label style="font-size:13px">إلى تاريخ</label><input type="date" id="wp-to" style="width:100%;padding:8px" onchange="wipeClearPrev()"></div></div>'
   +'<div id="wp-prev" style="padding:10px;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:10px;font-weight:700;min-height:20px">اضغط «معاينة العدد» أولاً</div>'
   +'<div id="wp-conf" style="display:none;margin-bottom:10px"><label style="font-size:13px">اكتب كلمة <b>حذف</b> للتأكيد</label><input type="text" id="wp-word" style="width:100%;padding:9px;margin-top:4px" autocomplete="off"></div>'
   +'<label style="display:flex;align-items:center;gap:8px;margin-bottom:10px;font-size:14px;font-weight:600"><input type="checkbox" id="wp-bak" style="width:20px;height:20px"> تحميل نسخة احتياطية قبل الحذف (اختياري)</label>'
   +'<div style="display:flex;gap:8px"><button class="btn" onclick="wipePreview()" style="flex:1;justify-content:center">معاينة العدد</button><button class="btn btn-p" id="wp-go" onclick="wipeRun()" style="flex:1;justify-content:center;background:#BE123C" disabled>حذف</button><button class="btn" onclick="document.getElementById(\'wipeModal\').remove()" style="flex:1;justify-content:center">إلغاء</button></div></div>';
  document.body.appendChild(m); wipeScopeChange();
}
const WIPE_SHARED=['أحادي','ثنائي','رباعي','رباعي SAG','مفلتر'];
// الأنواع الخمسة تشترك بتسلسل واحد: تُحدَّد وتُلغى معاً مع تنبيه الموظف
function wipeTypeChange(el){
  if(WIPE_SHARED.includes(el.value)){
    document.querySelectorAll('.wp-type').forEach(c=>{ if(WIPE_SHARED.includes(c.value)) c.checked=el.checked; });
    if(el.checked) toast('⚠️ أحادي وثنائي ورباعي ورباعي SAG ومفلتر تشترك بتسلسل واحد، فتُصفَّر كلها معاً','warning',7000);
  }
  wipeClearPrev();
}
function wipeScopeChange(){ const k=document.getElementById('wp-scope').value; document.getElementById('wp-desc').textContent=WIPE_SCOPES[k].d; document.getElementById('wp-dates').style.display=(k==='opening'||k==='fresh'||k==='bytype')?'none':'flex'; document.getElementById('wp-types').style.display=k==='bytype'?'block':'none'; wipeClearPrev(); }
function wipeClearPrev(){ document.getElementById('wp-prev').textContent='اضغط «معاينة العدد» أولاً'; document.getElementById('wp-conf').style.display='none'; document.getElementById('wp-go').disabled=true; window._wipeN=null; }
function _wipeCall(extra){ const a=_wipeArgs(); if(a.p_scope==='bytype'){ if(!a.p_types.length) return Promise.resolve({error:new Error('اختر نوعاً واحداً على الأقل')}); return db.rpc('admin_purge_types',{p_types:a.p_types,p_keep:a.p_keep,p_dry:extra.p_dry}); } return db.rpc('admin_purge',Object.assign({},a,extra)); }
function _wipeArgs(){ const k=document.getElementById('wp-scope').value; if(k==='bytype') return {p_scope:k,p_types:[...document.querySelectorAll('.wp-type:checked')].map(x=>x.value),p_keep:!!document.getElementById('wp-keep')?.checked}; const nd=(k==='opening'||k==='fresh'); return {p_scope:k,p_from:(nd?null:document.getElementById('wp-from').value)||null,p_to:(nd?null:document.getElementById('wp-to').value)||null}; }
function _wipeSeqHtml(seq){ const ch=(seq||[]).filter(s=>s.from!==s.to); return ch.length?'<div style="font-size:13px;font-weight:600;color:#374151;margin-top:6px">التسلسلات بعد الحذف: '+ch.map(s=>esc(s.type)+' ← '+s.to+' (كان '+s.from+')').join(' — ')+'</div>':''; }
async function wipePreview(){
  if(!IS_ONLINE){ toast('يحتاج اتصالاً بالإنترنت','warning'); return; }
  load(true);
  try{
    const r=await _wipeCall({p_dry:true});
    if(r.error) throw r.error;
    const d=r.data||{}; window._wipeN=d.n||0;
    document.getElementById('wp-prev').innerHTML='سيُحذف نهائياً: <span style="color:#BE123C">'+esc(d.info||String(d.n||0))+'</span>'+_wipeSeqHtml(d.seq);
    document.getElementById('wp-conf').style.display=window._wipeN>0?'block':'none';
    document.getElementById('wp-go').disabled=!(window._wipeN>0);
    if(window._wipeN>0){ const w=document.getElementById('wp-word'); try{ w.value=''; document.getElementById('wp-conf').scrollIntoView({block:'center',behavior:'smooth'}); setTimeout(()=>w.focus(),350); }catch(e){} toast('لإتمام الحذف: اكتب كلمة «حذف» في الخانة ثم اضغط «حذف»','info',6000); }
    else document.getElementById('wp-prev').innerHTML+='<div style="font-weight:600;color:#6B7280;margin-top:6px">لا توجد بيانات بهذا الاختيار — لا شيء للحذف.</div>';
  }catch(e){ toast(/Could not find the function|schema cache|does not exist/i.test(e.message||'')?'شغّل ملف admin_purge.sql (وadmin_purge_types.sql) في Supabase أولاً':'خطأ: '+(e.message||e),'error',7000); }
  finally{ load(false); }
}
function _wipeResult(ok,title,body){
  const ov=document.createElement('div'); ov.style.cssText='position:fixed;inset:0;z-index:99995;background:rgba(0,0,0,.5);display:flex;align-items:center;justify-content:center;padding:16px';
  ov.innerHTML='<div style="background:#fff;border-radius:14px;padding:20px;max-width:440px;width:100%;direction:rtl;text-align:center;box-shadow:0 10px 40px rgba(0,0,0,.35)"><div style="font-size:20px;font-weight:800;color:'+(ok?'#166534':'#B91C1C')+'">'+(ok?'✅ ':'⛔ ')+esc(title)+'</div><div style="margin:12px 0;font-size:15px;line-height:1.8;white-space:pre-wrap;word-break:break-word">'+body+'</div><button class="btn btn-p" style="width:100%;justify-content:center" onclick="this.closest(\'div[style*=fixed]\').remove()">حسناً</button></div>';
  document.body.appendChild(ov);
}
async function wipeRun(){
  if(UPROF?.role!=='admin') return;
  if((document.getElementById('wp-word').value||'').trim()!=='حذف'){ toast('اكتب كلمة «حذف» في خانة التأكيد (تحت نتيجة المعاينة) ثم اضغط حذف','error',5000); try{ const c=document.getElementById('wp-conf'); c.style.display='block'; c.scrollIntoView({block:'center',behavior:'smooth'}); document.getElementById('wp-word').focus(); }catch(e){} return; }
  const a=_wipeArgs();
  // نسخة احتياطية إلزامية قبل الحذف (بدون شاشة تحميل فوقها): إن فشلت لا يُحذف شيء
  try{ if(document.getElementById('wp-bak')?.checked){ if(typeof exportFullBackup!=='function') await loadSectionScript('backup'); if(!(await exportFullBackup())) throw new Error('أُلغيت أو فشلت'); } }
  catch(e){ load(false); _wipeResult(false,'لم يُحذف شيء','فشلت النسخة الاحتياطية قبل الحذف:\n'+esc(e.message||String(e))); return; }
  load(true);
  try{
    // بعد نافذة المشاركة قد يفقد آيفون اتصاله لحظة فيعطي «Load failed»: نعيد المحاولة ونتحقق قبل الإعادة حتى لا يتكرر شيء
    let r=null, lastErr=null, d=null;
    for(let i=0;i<4&&!d;i++){
      try{
        if(i>0){ await new Promise(s=>setTimeout(s,2500*i)); const chk=await _wipeCall({p_dry:true}); if(chk.error) throw chk.error; if(!(chk.data&&chk.data.n>0)){ d={n:0,info:'لم يبقَ شيء للحذف (يبدو أن العملية السابقة اكتملت قبل انقطاع الاتصال)',seq:chk.data?.seq||[]}; break; } }
        r=await _wipeCall({p_dry:false});
        if(r.error) throw r.error;
        d=r.data||{};
      }catch(e){ lastErr=e; if(!/load failed|failed to fetch|network|fetch/i.test(String(e&&e.message||e))) throw e; }
    }
    if(!d) throw lastErr||new Error('فشل الاتصال');
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'DELETE',table_name:'admin_purge',record_id:null,new_values:{scope:WIPE_SCOPES[a.p_scope].t,from:a.p_from,to:a.p_to,info:d.info,seq:d.seq}}); }catch(e){}
    document.getElementById('wipeModal')?.remove();
    load(false);
    _wipeResult(true,'تم الحذف النهائي','«'+esc(WIPE_SCOPES[a.p_scope].t)+'»\n'+esc(d.info||'')+_wipeSeqHtml(d.seq));
    try{ if(window.bbm&&bbm.resetBN){ ['تسلسل (أحادي، ثنائي، رباعي، رباعي SAG، مفلتر)','ريفيوس','تريما','الحملات'].forEach(t=>{ try{ bbm.resetBN(t); }catch(_){} }); } }catch(_){}
  }catch(e){ load(false); _wipeResult(false,'فشل الحذف',esc(e.message||String(e))+'\nلم يتغيّر شيء إن ظهر هذا الخطأ من قاعدة البيانات.'); }
  finally{ load(false); }
}
