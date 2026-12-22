// ================================================================
// LAB — SHARED LOGIC between the two now-independent units (virology / classification).
// A bottle only leaves 'pending_lab' once BOTH its blood type AND its virus test result are
// known — whichever unit finishes second is the one that completes it. This file holds that
// shared completion logic so both units apply it identically.
// ================================================================

// fieldUpdates carries only the field(s) THIS unit is responsible for (blood_type, or
// serology_result + serology_type) — never both, since each unit only ever knows its own part.
// Local (Baghdad) calendar day the work was actually done — used by the home-screen statistics.
function labToday(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }

// ربط القنينة بمكوّناتها/رفاقها: بالمتبرع + رقم القنينة؛ وقناني الحملات (بلا متبرع) تُربط مكوّناتها بالأم عبر parent_donation_id
// (بدونه كانت نتيجة الفحص/الفصيلة لقنينة حملة مفصولة لا تصل مكوّناتها فتبقى عالقة «بانتظار المختبر»)
function labCanKin(cur){ return !!cur && (cur.donor_id ? !!cur.bottle_number : true); }
function labKin(q,cur,id){ return cur.donor_id ? q.eq('donor_id',cur.donor_id).eq('bottle_number',cur.bottle_number) : q.eq('parent_donation_id',id); }

async function applyLabUpdate(id, fieldUpdates){
  // Stamp the day this unit did its part (kept if the caller already stamped it, e.g. an offline
  // operation queued earlier and replayed now).
  fieldUpdates={...fieldUpdates};
  if('serology_result' in fieldUpdates && !fieldUpdates.serology_date) fieldUpdates.serology_date=labToday();
  if('blood_type' in fieldUpdates && !fieldUpdates.blood_type_date) fieldUpdates.blood_type_date=labToday();
  const{data:cur}=await db.from('blood_donations')
    .select('blood_type,serology_result,serology_type,status,donor_id,bottle_number,component_type,bottle_type,not_separated,pool_numbers,pooled_into,donors(full_name)')
    .eq('id',id).single();

  // قنينة تجاوزت مرحلة الفحص (مصابة / بالمخزن المؤقت / بالرصيد / تالفة): تعديل أو تسجيل الفصيلة فقط —
  // لا تتغير حالتها ولا يُعاد إدخال المتبرع بالمرفوضين (حصل ذلك سابقاً عند اكتمال الفحص).
  if(cur && (['rejected_positive','pending_release','in_stock','damaged'].includes(cur.status) || (cur.status==='separated' && cur.blood_type)) && 'blood_type' in fieldUpdates && !('serology_result' in fieldUpdates)){
    const only={blood_type:fieldUpdates.blood_type, blood_type_date:fieldUpdates.blood_type_date};
    let{error:e1}=await db.from('blood_donations').update(only).eq('id',id);
    if(e1 && /blood_type_date/i.test(e1.message||'')){ delete only.blood_type_date; ({error:e1}=await db.from('blood_donations').update(only).eq('id',id)); }
    if(e1) throw e1;
    // مكوّنات/نواتج نفس السحبة (نفس المتبرع والرقم) ما زالت بنفس الفصيلة القديمة وبحالة مماثلة
    if(labCanKin(cur)){
      let q=labKin(db.from('blood_donations').update({blood_type:fieldUpdates.blood_type}),cur,id)
        .in('status',['rejected_positive','pending_release','in_stock','damaged','pending_lab']).eq('is_deleted',false).neq('id',id);
      q = cur.blood_type ? q.eq('blood_type',cur.blood_type) : q.is('blood_type',null);
      const{error:e2}=await q;
      if(e2) throw new Error('حُفظت الفصيلة لكن تعذّر تطبيقها على المكوّنات المرتبطة: '+e2.message);
    }
    return {complete:!!fieldUpdates.blood_type && !!cur.serology_result, effSer:cur.serology_result??null, effBt:fieldUpdates.blood_type, final:true};
  }
  const effBt = ('blood_type' in fieldUpdates) ? fieldUpdates.blood_type : (cur?.blood_type ?? null);
  const effSer = ('serology_result' in fieldUpdates) ? fieldUpdates.serology_result : (cur?.serology_result ?? null);
  const effSerType = ('serology_type' in fieldUpdates) ? fieldUpdates.serology_type : (cur?.serology_type ?? null);
  const complete = !!effBt && !!effSer;
  // اكتمل الفحص والتصنيف: لا مخزن مؤقت. القنينة تذهب تلقائياً لمكانها الطبيعي (bbReadyStatus):
  //  • دم كامل قابل للفصل لم يُقرَّر فصله ← 'pending_release' = «بانتظار قرار الفصل» (يقرّره مسؤول الفصل: فصل / لم تُفصل / تلف)
  //  • صفيحات ريفيوس غير مدموجة ← 'pending_release' = مخزن صفيحات الريفيوس داخل الفصل بانتظار الدمج
  //  • غير ذلك (أحادي، تريما، مكوّنات، صفيحات غير ريفيوس...) ← 'in_stock' (التجهيز) مباشرة
  // (السيرفر يطبّق نفس القاعدة بمشغّل bb_release_route كشبكة أمان.)
  const newStatus = complete ? (effSer==='Positive' ? 'rejected_positive' : bbReadyStatus(cur||{})) : 'pending_lab';

  const payload = {...fieldUpdates};
  if(complete) payload.status = newStatus;
  // نتيجة موجبة تُعلِّم القنينة مصابة فوراً (حتى قبل التصنيف) فلا تكمل مسارها وتذهب لإتلاف الفيروسات
  const newPos = ('serology_result' in fieldUpdates) && effSer==='Positive';
  if(newPos && !complete && !['damaged','dispatched'].includes(cur?.status||'')) payload.status = 'rejected_positive';

  // قنينة فُصلت سابقاً (الوحدات مستقلة): تُسجَّل النتيجة عليها دون تغيير حالتها «مفصولة»؛ الحالة الجديدة تذهب لمكوّناتها فقط
  const isSepParent = cur?.status==='separated';
  const selfPayload = {...payload}; if(isSepParent) delete selfPayload.status;
  let{error}=await db.from('blood_donations').update(selfPayload).eq('id',id);
  if(error && /serology_date|blood_type_date/i.test(error.message||'')){
    // The date columns haven't been added to the database yet — save the result without them.
    delete payload.serology_date; delete payload.blood_type_date; delete selfPayload.serology_date; delete selfPayload.blood_type_date;
    ({error}=await db.from('blood_donations').update(selfPayload).eq('id',id));
  }
  if(error) throw error;

  // أول نتيجة فحص لهذه القنينة: تُخصم فحص واحد من كل مادة «تلقائية» (HIV, HBcore ...). لا يوقف الفحص إن فشل الخصم.
  if('serology_result' in fieldUpdates && !cur?.serology_result){
    try{ const rr=await db.rpc('lab_reagent_use',{p_n:1}); if(!rr.error && typeof refreshExpiryNotifications==='function') refreshExpiryNotifications(); }catch(e){ console.log('reagent use:',e); }
  }

  // One draw event can produce more than one pending-lab row sharing the same bottle number
  // (e.g. trima's two outputs, or a component separated before testing) — this unit's part of
  // the result applies to every sibling still awaiting it, linked by donor + bottle number.
  if(labCanKin(cur)){
    let sibErr=null;
    if(complete && effSer!=='Positive'){
      // كل رفيق (مكوّن/ناتج) يذهب لمكانه حسب نوعه: صفيحات الريفيوس تنتظر الدمج، والباقي للتجهيز مباشرة
      const{data:sibs,error:se0}=await labKin(db.from('blood_donations').select('id,component_type,bottle_type,not_separated,pool_numbers,pooled_into'),cur,id)
        .eq('status','pending_lab').neq('id',id);
      if(se0) sibErr=se0;
      else{
        const g={}; (sibs||[]).forEach(x=>{ (g[bbReadyStatus(x)]=g[bbReadyStatus(x)]||[]).push(x.id); });
        for(const st of Object.keys(g)){
          const{error:se1}=await db.from('blood_donations').update({...payload,status:st}).in('id',g[st]).eq('status','pending_lab');
          if(se1){ sibErr=se1; break; }
        }
      }
    } else {
      ({error:sibErr}=await labKin(db.from('blood_donations').update(payload),cur,id)
        .eq('status','pending_lab').neq('id',id));
    }
    if(sibErr) throw new Error('حُفظت نتيجة القنينة لكن تعذّر تطبيقها على المكوّنات المرتبطة بنفس الرقم: '+sibErr.message);
    // قنينة مفصولة صُنّفت بعد أن خرجت مكوّناتها من «بانتظار المختبر» (مثلاً أُصيبت قبل التصنيف): تُكمَّل فصيلة مكوّناتها الفارغة فقط (لا تُستبدل فصيلة موجودة)
    if(isSepParent && fieldUpdates.blood_type){
      const{error:btErr}=await labKin(db.from('blood_donations').update({blood_type:fieldUpdates.blood_type}),cur,id)
        .in('status',['rejected_positive','pending_release','in_stock','damaged']).eq('is_deleted',false).is('blood_type',null).neq('id',id);
      if(btErr) throw new Error('حُفظت الفصيلة لكن تعذّر تطبيقها على مكوّنات القنينة: '+btErr.message);
    }
    // فحص موجب لقنينة مفصولة: مكوّناتها التي دخلت المخزن المؤقت/الرصيد تُعلَّم مصابة أيضاً (سلامة الدم)
    if(isSepParent && 'serology_result' in fieldUpdates && effSer==='Positive'){
      const pp={...payload, status:'rejected_positive'};
      const{error:posErr}=await labKin(db.from('blood_donations').update(pp),cur,id)
        .in('status',['pending_lab','pending_release','in_stock']).eq('is_deleted',false).neq('id',id);
      if(posErr) throw new Error('حُفظت النتيجة الموجبة لكن تعذّر تعليم المكوّنات المرتبطة بالإصابة: '+posErr.message);
    }
  }

  if(newPos && cur?.serology_result!=='Positive' && cur?.donors?.full_name){
    const{error:rejErr}=await db.from('rejected_donors').insert({
      full_name:cur.donors.full_name, rejection_reason:'إصابة: '+effSerType,
      rejection_date:bbToday(), rejection_type:'دائم',
      created_by:SES?.user?.id
    });
    if(rejErr){
      // This must NEVER fail silently — a donor who isn't in this list can walk back in and
      // donate again. Surface it loudly so staff add them manually right away (شاشة المصابون
      // والمرفوضون → المرفوضون مؤقتاً → إضافة) instead of assuming the automatic block worked.
      console.error('rejected_donors insert failed:', rejErr);
      toast('⚠️ فشلت إضافة '+cur.donors.full_name+' لقائمة المرفوضين تلقائياً — أضفه يدوياً حالاً من شاشة المصابون والمرفوضون!','error',10000);
    } else {
      await cacheRejectedDonors();
    }
  }

  return {complete, effSer, effBt};
}
