// ================================================================
// FULL BACKUP & RESTORE — exports every table to one downloadable file, and can
// restore from it later (upsert-only: adds/updates rows from the file, never
// deletes anything currently in the database — safe by design for disaster
// recovery without risking existing data).
// ================================================================
const BACKUP_TABLES = [
  'donors','collection_forms','blood_donations','rejected_donors','campaigns','campaign_slots',
  'bottle_sequences','bottle_number_pool','user_profiles','audit_log'
];
// جداول أُضيفت لاحقاً: تُضمَّن بالنسخة فقط إن كانت موجودة بقاعدة البيانات (لا تكسر النسخة لو لم يُشغَّل SQLها بعد)
const BACKUP_OPTIONAL = ['destruction_reports','dispatch_book_records','lab_reagents','lab_reagent_log','store_items','store_lots','store_moves','opening_stock','opening_dispatch','app_settings'];
async function bbBackupTables(){
  const ok=[];
  for(const t of BACKUP_OPTIONAL){ try{ const r=await db.from(t).select('*').limit(1); if(!r.error) ok.push(t); }catch(e){} }
  return [...BACKUP_TABLES,...ok];
}
// Tables are restored in this order so foreign-key references (e.g. a donation
// pointing at a donor) always land after the row they point to.
const BACKUP_RESTORE_ORDER = [
  'user_profiles','app_settings','donors','bottle_sequences','campaigns','destruction_reports','collection_forms',
  'blood_donations','opening_stock','opening_dispatch','campaign_slots','dispatch_book_records','rejected_donors','bottle_number_pool',
  'lab_reagents','lab_reagent_log','store_items','store_lots','store_moves','audit_log'
];

async function exportFullBackup(){
  if(UPROF?.role!=='admin'){ toast('تصدير النسخة الاحتياطية متاح لمدير النظام فقط','error'); return false; }
  if(!(await bbConfirm('سيتم تصدير كل بيانات النظام (المتبرعون، التبرعات، الحملات، المستخدمون، سجل التتبع...) بملف واحد. متابعة؟'))) return false;
  load(true);
  try{
    const backup = { exported_at: new Date().toISOString(), app: 'WasitBloodbank', version: 1, tables: {} };
    for(const t of await bbBackupTables()){
      let all=[], from=0, pageSize=1000, hasMore=true;
      while(hasMore){
        // A stable order is REQUIRED for range-based pagination to be correct — without it,
        // Postgres/PostgREST doesn't guarantee the same row order across separate page
        // requests, which can silently duplicate some rows across two pages and skip others
        // entirely. Ordering by the primary key makes each page's slice deterministic.
        const{data,error}=await db.from(t).select('*').order(t==='app_settings'?'key':'id',{ascending:true}).range(from, from+pageSize-1);
        if(error) throw new Error(t+': '+error.message);
        all=all.concat(data||[]);
        hasMore=(data||[]).length===pageSize;
        from+=pageSize;
      }
      backup.tables[t]=all;
    }
    const blob=new Blob([JSON.stringify(backup)], {type:'application/json'});
    const filename='نسخة_احتياطية_مصرف_الدم_'+new Date().toISOString().split('T')[0]+'.json';
    await shareOrDownloadFile(blob, filename, 'application/json');
    const total=Object.values(backup.tables).reduce((s,rows)=>s+rows.length,0);
    toast('✅ تم تصدير النسخة الاحتياطية بنجاح — '+total+' سجل','success',4500);
    return true;
  }catch(e){
    toast('خطأ أثناء التصدير: '+e.message,'error',5000);
    return false;
  }finally{
    load(false);
  }
}

let _restoreFile=null;
function handleRestoreFileSelect(input){
  _restoreFile = (input.files && input.files[0]) || null;
  const label=G('restoreFileName');
  if(label) label.textContent = _restoreFile ? ('📄 '+_restoreFile.name) : 'لم يتم اختيار ملف';
}

// Upsert-only restore: every row in the backup file is inserted or, if a row with the
// same id already exists, updated to match the backup. Nothing currently in the database
// is ever deleted by this — it only adds or repairs, which is the safe behavior for
// "قاعدة بيانات فقدت جزء من بياناتها" without risking data entered after the backup.
async function importFullBackup(){
  if(UPROF?.role!=='admin'){ toast('استعادة النسخة الاحتياطية متاحة لمدير النظام فقط','error'); return; }
  if(!_restoreFile){ toast('يرجى اختيار ملف النسخة الاحتياطية أولاً','error'); return; }
  if(!(await bbConfirm('⚠️ سيتم إضافة أو تحديث كل السجلات الموجودة بالملف داخل قاعدة البيانات الحالية.\nلن يُحذف أي شيء موجود حالياً. متابعة؟'))) return;
  if(!(await bbConfirm('تأكيد أخير — هذا إجراء يمس كل بيانات النظام. متأكد تريد الاستمرار؟'))) return;
  load(true);
  try{
    const text = await _restoreFile.text();
    let backup;
    try{ backup = JSON.parse(text); }catch(e){ throw new Error('الملف تالف أو ليس نسخة احتياطية صالحة'); }
    if(!backup || !backup.tables) throw new Error('الملف لا يحتوي بيانات جداول صالحة');

    let totalRestored=0, skippedTables=[];
    for(const t of BACKUP_RESTORE_ORDER){
      let rows = backup.tables[t];
      if(!rows || !rows.length) continue;
      // blood_donations has a self-reference (a separated component's parent_donation_id
      // points at another row in this SAME table) — the backup's row order isn't guaranteed
      // to have every parent before its children (ids are random UUIDs, not chronological),
      // so a child could land in an earlier batch than its parent and fail on the foreign
      // key. Sorting by creation time first guarantees parents are always restored first,
      // since a bottle always exists before anything separates it.
      if(t==='blood_donations') rows = [...rows].sort((a,b)=> new Date(a.created_at||0) - new Date(b.created_at||0));
      let tableOk=true;
      for(let i=0;i<rows.length;i+=500){
        const batch=rows.slice(i,i+500);
        const{error}=await db.from(t).upsert(batch,{onConflict:t==='app_settings'?'key':'id'});
        if(error){ skippedTables.push(t+' ('+error.message+')'); tableOk=false; break; }
      }
      if(tableOk) totalRestored+=rows.length;
    }

    try{ await db.rpc('bb_fix_counters'); }catch(e){}
    await db.from('audit_log').insert({
      user_id:SES?.user?.id, user_name:UPROF?.full_name, action:'UPDATE',
      table_name:'FULL_RESTORE', record_id:null,
      new_values:{restored_rows:totalRestored, backup_date:backup.exported_at, skipped:skippedTables}
    });

    if(skippedTables.length){
      toast('⚠️ تمت الاستعادة جزئياً ('+totalRestored+' سجل) — تعذّر: '+skippedTables.join('، '),'warning',7000);
    } else {
      toast('✅ تمت الاستعادة بنجاح — '+totalRestored+' سجل','success',5000);
    }
    _restoreFile=null;
    const label=G('restoreFileName'); if(label) label.textContent='لم يتم اختيار ملف';
    const input=G('restoreFileInput'); if(input) input.value='';
  }catch(e){
    toast('خطأ أثناء الاستعادة: '+e.message,'error',6000);
  }finally{
    load(false);
  }
}
