// ================================================================
// AUTOMATIC BACKUP — Windows desktop app only (window.nativeBackup, see main.js).
// Every 3 days per ACCOUNT (stamp in user_profiles.last_backup_at) it silently writes 4 files into the
// folder chosen on THIS computer: full JSON backup + ONE multi-sheet Excel (donors, rejected, rare, draw, separation, virology, classification, temp store, campaigns).
// Files are never deleted. Notices go to the bell of the account that ran the backup.
// ================================================================
const BBA_TABLES = [
  'donors','collection_forms','blood_donations','rejected_donors','campaigns','campaign_slots',
  'bottle_sequences','bottle_number_pool','user_profiles','audit_log'
];
const BBA_OPT = ['destruction_reports','dispatch_book_records','lab_reagents','lab_reagent_log','store_items','store_lots','store_moves','opening_stock','opening_dispatch','app_settings'];
const BBA_ORDER = {app_settings:'key'};
const BBA_RARE = ['A-','B-','O-','AB-','A+','AB+'];
const BBA_DAYS = 5; // v345: كل 5 أيام (كان 3 ساعات — النسخة تسحب القاعدة كاملة فاستهلكت حصة Supabase). «تنزيل نسخة الآن» اليدوي يبقى متاحاً
let _bbaRunning = false, _bbaStarted = false;

// ---------- minimal .xlsx writer (stored zip, no dependencies) ----------
const _bbaCrcT = (()=>{ const t=new Uint32Array(256); for(let n=0;n<256;n++){ let c=n; for(let k=0;k<8;k++) c=c&1?0xEDB88320^(c>>>1):c>>>1; t[n]=c>>>0; } return t; })();
function _bbaCrc(u8){ let c=0xFFFFFFFF; for(let i=0;i<u8.length;i++) c=_bbaCrcT[(c^u8[i])&255]^(c>>>8); return (c^0xFFFFFFFF)>>>0; }
function _bbaZip(files){
  const enc=new TextEncoder(), parts=[], cen=[]; let off=0;
  const u16=n=>[n&255,(n>>>8)&255], u32=n=>[n&255,(n>>>8)&255,(n>>>16)&255,(n>>>24)&255];
  for(const f of files){
    const name=enc.encode(f.name), data=enc.encode(f.data), crc=_bbaCrc(data);
    const lh=new Uint8Array([0x50,0x4b,3,4, ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(crc), ...u32(data.length), ...u32(data.length), ...u16(name.length), ...u16(0)]);
    parts.push(lh,name,data);
    cen.push({name,crc,len:data.length,off});
    off+=lh.length+name.length+data.length;
  }
  const cdStart=off;
  for(const c of cen){
    const h=new Uint8Array([0x50,0x4b,1,2, ...u16(20), ...u16(20), ...u16(0x0800), ...u16(0), ...u16(0), ...u16(0x21), ...u32(c.crc), ...u32(c.len), ...u32(c.len), ...u16(c.name.length), ...u16(0), ...u16(0), ...u16(0), ...u16(0), ...u32(0), ...u32(c.off)]);
    parts.push(h,c.name); off+=h.length+c.name.length;
  }
  const end=new Uint8Array([0x50,0x4b,5,6, ...u16(0), ...u16(0), ...u16(cen.length), ...u16(cen.length), ...u32(off-cdStart), ...u32(cdStart), ...u16(0)]);
  parts.push(end);
  let total=0; parts.forEach(p=>total+=p.length);
  const out=new Uint8Array(total); let o=0; parts.forEach(p=>{ out.set(p,o); o+=p.length; });
  return out;
}
function _bbaX(v){ return String(v==null?'':v).replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g,'').replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;'); }
function _bbaCol(i){ let s=''; i++; while(i>0){ const m=(i-1)%26; s=String.fromCharCode(65+m)+s; i=Math.floor((i-1)/26); } return s; }
// ملف Excel واحد بعدة شيتات: sheets = [{name, headers, rows}]
function bbaMakeXlsxMulti(sheets){
  const cell=(v,c,r,st)=>'<c r="'+_bbaCol(c)+r+'" t="inlineStr"'+(st?' s="1"':'')+'><is><t xml:space="preserve">'+_bbaX(v)+'</t></is></c>';
  const NS='xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"';
  const files=[], used=new Set();
  const sheetXml=sh=>{
    let sd='<row r="1">'+sh.headers.map((h,c)=>cell(h,c,1,true)).join('')+'</row>';
    sh.rows.forEach((row,i)=>{ sd+='<row r="'+(i+2)+'">'+row.map((v,c)=>cell(v,c,i+2,false)).join('')+'</row>'; });
    const cols='<cols>'+sh.headers.map((h,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+(/العنوان|الاسم|السبب|ملاحظات|الحملة|الموقع/.test(h)?30:16)+'" customWidth="1"/>').join('')+'</cols>';
    return '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet '+NS+'><sheetViews><sheetView rightToLeft="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>'+cols+'<sheetData>'+sd+'</sheetData></worksheet>';
  };
  let wbSheets='', rels='', ovr='';
  sheets.forEach((sh,i)=>{
    let nm=String(sh.name).replace(/[\\\/?*\[\]:]/g,' ').slice(0,31); while(used.has(nm)) nm=nm.slice(0,29)+'_'+i; used.add(nm);
    wbSheets+='<sheet name="'+_bbaX(nm)+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>';
    rels+='<Relationship Id="rId'+(i+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet'+(i+1)+'.xml"/>';
    ovr+='<Override PartName="/xl/worksheets/sheet'+(i+1)+'.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>';
    files.push({name:'xl/worksheets/sheet'+(i+1)+'.xml',data:sheetXml(sh)});
  });
  const n=sheets.length;
  return _bbaZip([
    {name:'[Content_Types].xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>'+ovr+'<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name:'_rels/.rels',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name:'xl/workbook.xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook '+NS+' xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets>'+wbSheets+'</sheets></workbook>'},
    {name:'xl/_rels/workbook.xml.rels',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+rels+'<Relationship Id="rId'+(n+1)+'" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
    {name:'xl/styles.xml',data:'<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'},
    ...files
  ]);
}

// ---------- data helpers ----------
async function _bbaFetchPages(table, build, onPage){
  const size=1000; let from=0;
  while(true){
    let q=build(db.from(table));
    q=q.order(BBA_ORDER[table]||'id',{ascending:true}).range(from,from+size-1);
    const{data,error}=await q;
    if(error) throw new Error(table+': '+error.message);
    const rows=data||[];
    if(rows.length) await onPage(rows);
    if(rows.length<size) break;
    from+=size;
  }
}
async function _bbaFetchAll(table, build){ const all=[]; await _bbaFetchPages(table,build,r=>{ for(const x of r) all.push(x); }); return all; }
const _bbaDay = ()=>new Date().toLocaleDateString('en-CA');
function _bbaDate(v){ if(!v) return ''; const s=String(v); return /^\d{4}-\d{2}-\d{2}/.test(s)?s.slice(0,10):s; }

// writes to a file through the desktop bridge
async function _bbaOpenSink(name){
  const b=await window.nativeBackup.begin(name);
  if(!b||!b.ok) throw new Error('تعذر إنشاء الملف: '+((b&&b.error)||''));
  const enc=new TextEncoder(); let buf=[], size=0;
  const flush=async()=>{
    if(!size) return;
    const u=new Uint8Array(size); let o=0; buf.forEach(p=>{ u.set(p,o); o+=p.length; }); buf=[]; size=0;
    const r=await window.nativeBackup.append(b.id,u);
    if(!r||!r.ok) throw new Error('تعذر الكتابة: '+((r&&r.error)||''));
  };
  return {
    async write(x){ const u=typeof x==='string'?enc.encode(x):x; buf.push(u); size+=u.length; if(size>1048576) await flush(); },
    async end(){ await flush(); const r=await window.nativeBackup.end(b.id); if(!r||!r.ok) throw new Error('تعذر إنهاء الملف: '+((r&&r.error)||'')); return r; },
    async abort(){ try{ await window.nativeBackup.abort(b.id); }catch(e){} }
  };
}

async function _bbaJson(day){
  const sink=await _bbaOpenSink('النسخة الاحتياطية '+day+'.json');
  try{
    await sink.write('{"exported_at":'+JSON.stringify(new Date().toISOString())+',"app":"WasitBloodbank","version":1,"tables":{');
    let ti=0;
    const _optT=[]; for(const t of BBA_OPT){ try{ const r=await db.from(t).select('*').limit(1); if(!r.error) _optT.push(t); }catch(e){} }
    for(const t of [...BBA_TABLES,..._optT]){
      await sink.write((ti++?',':'')+JSON.stringify(t)+':[');
      let first=true;
      await _bbaFetchPages(t,q=>q.select('*'),async rows=>{
        let s=''; for(const r of rows){ s+=(first?'':',')+JSON.stringify(r); first=false; }
        await sink.write(s);
      });
      await sink.write(']');
    }
    await sink.write('}}');
    return await sink.end();
  }catch(e){ await sink.abort(); throw e; }
}
async function _bbaWorkbook(day){
  const lbl=k=>(typeof AUDIT_STATUS_LABELS!=='undefined'&&AUDIT_STATUS_LABELS[k])||k||'';
  const donors=await _bbaFetchAll('donors',q=>q.select('*').eq('is_deleted',false));
  let last={}; try{ const v=await _bbaFetchAll('donors_with_last_donation',q=>q.select('*')); v.forEach(x=>{ if(x.id) last[x.id]=x.last_donation_date; }); }catch(e){}
  const nm={}; donors.forEach(d=>{ nm[d.id]=d.full_name; });
  const rej=await _bbaFetchAll('rejected_donors',q=>q.select('*').eq('is_deleted',false));
  const rare=await _bbaFetchAll('donors_with_last_donation',q=>q.select('*').in('blood_type',BBA_RARE));
  const bd=await _bbaFetchAll('blood_donations',q=>q.select('*').eq('is_deleted',false));
  let camps=[], slots=[]; try{ camps=await _bbaFetchAll('campaigns',q=>q.select('*')); slots=await _bbaFetchAll('campaign_slots',q=>q.select('*')); }catch(e){}
  const D=_bbaDate, N=r=>nm[r.donor_id]||'';
  const whole=bd.filter(r=>!r.parent_donation_id && (r.component_type||'دم كامل')==='دم كامل');
  const drawn=whole.filter(r=>r.status!=='pending_draw');
  const sheets=[
    {name:'المتبرعين',headers:['رقم المتبرع','الاسم','سنة التولد','الجنس','اسم الأم','نوع الهوية','رقم الهوية','الموبايل','العنوان','المهنة','الفصيلة','تاريخ آخر تبرع','تاريخ التسجيل','ملاحظات'],
     rows:donors.map(r=>[r.donor_number,r.full_name,r.birth_year,r.gender,r.mother_name,r.id_type||(r.national_id?'البطاقة الوطنية':''),r.national_id,r.mobile,r.address,r.occupation,r.blood_type,D(last[r.id]),D(r.created_at),r.notes])},
    {name:'المرفوضين',headers:['الاسم','العمر','نوع الرفض','سبب الرفض','تاريخ الرفض','ملاحظات'],
     rows:rej.map(r=>[r.full_name,r.age,r.rejection_type,r.rejection_reason,D(r.rejection_date),r.notes])},
    {name:'الفصائل النادرة',headers:['رقم المتبرع','الاسم','الفصيلة','سنة التولد','الجنس','اسم الأم','رقم الهوية','الموبايل','العنوان','المهنة','تاريخ آخر تبرع'],
     rows:rare.map(r=>[r.donor_number,r.full_name,r.blood_type,r.birth_year,r.gender,r.mother_name,r.national_id,r.mobile,r.address,r.occupation,D(r.last_donation_date)])},
    {name:'السحب',headers:['رقم القنينة','الاسم','نوع القنينة','نوع التبرع','تاريخ السحب','الحملة','الحالة'],
     rows:drawn.map(r=>[r.bottle_number,N(r),r.bottle_type,r.donation_type,D(r.draw_date),r.campaign_name,lbl(r.status)])},
    {name:'الفصل',headers:['رقم القنينة','الاسم','نوع القنينة','المكوّن','الفصيلة','تاريخ السحب','تاريخ النفاد','الحالة'],
     rows:bd.filter(r=>r.parent_donation_id).map(r=>[r.bottle_number,N(r),r.bottle_type,r.component_type,r.blood_type,D(r.draw_date),D(r.expiry_date),lbl(r.status)])},
    {name:'الفيروسات',headers:['رقم القنينة','الاسم','نوع القنينة','تاريخ السحب','النتيجة','نوع الإصابة','الحالة'],
     rows:drawn.map(r=>[r.bottle_number,N(r),r.bottle_type,D(r.draw_date),r.serology_result==='Positive'?'موجب':r.serology_result==='Negative'?'سالب':'لم تُفحص',r.serology_type,lbl(r.status)])},
    {name:'التصنيف',headers:['رقم القنينة','الاسم','نوع القنينة','الفصيلة','تاريخ السحب'],
     rows:drawn.map(r=>[r.bottle_number,N(r),r.bottle_type,r.blood_type,D(r.draw_date)])},
    {name:'بانتظار الفصل أو الدمج',headers:['رقم القنينة','الاسم','نوع القنينة','المكوّن','الفصيلة','تاريخ السحب','تاريخ النفاد'],
     rows:bd.filter(r=>r.status==='pending_release').map(r=>[r.bottle_number,N(r),r.bottle_type,r.component_type||'دم كامل',r.blood_type,D(r.draw_date),D(r.expiry_date)])}
  ];
  const cm={}; camps.forEach(c=>{ cm[c.id]=c; });
  const bById={}; bd.forEach(r=>{ bById[r.id]=r; });
  sheets.push({name:'الحملات',headers:['الحملة','تاريخ الحملة','الموقع','رقم القنينة','نوع القنينة','حالة الخانة','حالة القنينة'],
    rows:slots.map(x=>{ const c=cm[x.campaign_id]||{}, b=bById[x.donation_id]||{}; return [c.name,D(c.campaign_date),c.location,x.bottle_number,x.bottle_type,x.status,lbl(b.status)]; })});
  const sink=await _bbaOpenSink('كل البيانات '+day+'.xlsx');
  try{ await sink.write(bbaMakeXlsxMulti(sheets)); const r=await sink.end(); return {r, counts:sheets.map(x=>x.name+' '+x.rows.length).join(' | ')}; }
  catch(e){ await sink.abort(); throw e; }
}

// ---------- scheduling ----------
function _bbaLocalKey(uid){ return 'bb_backup_last_'+uid; }
async function _bbaLastStamp(uid){
  let t=0;
  try{ const{data}=await db.from('user_profiles').select('last_backup_at').eq('id',uid).single(); if(data&&data.last_backup_at) t=Math.max(t,new Date(data.last_backup_at).getTime()); }catch(e){}
  try{ t=Math.max(t,Number(localStorage.getItem(_bbaLocalKey(uid))||0)); }catch(e){}
  return t;
}
async function _bbaStamp(uid){
  try{ localStorage.setItem(_bbaLocalKey(uid),String(Date.now())); }catch(e){}
  try{
    const r=await db.rpc('mark_backup_done');
    if(r.error) await db.from('user_profiles').update({last_backup_at:new Date().toISOString()}).eq('id',uid);
    if(UPROF) UPROF.last_backup_at=new Date().toISOString();
  }catch(e){}
}

async function bbaRun(manual){
  if(_bbaRunning) return {ok:false,busy:true};
  const uid=SES?.user?.id; if(!uid||!window.nativeBackup) return {ok:false};
  _bbaRunning=true;
  const day=_bbaDay();
  try{
    toast('💾 بدأ النسخ الاحتياطي في الخلفية — يمكنك مواصلة العمل','info',3500);
    const j=await _bbaJson(day);
    bbNoticeAdd('ok','تم حفظ: النسخة الاحتياطية '+day,j.path,uid);
    const w=await _bbaWorkbook(day);
    bbNoticeAdd('ok','تم حفظ: كل البيانات '+day+' (ملف Excel واحد بعدة شيتات)',w.r.path+' — '+w.counts,uid);
    await _bbaStamp(uid);
    return {ok:true};
  }catch(e){
    bbNoticeAdd('err','فشل النسخ الاحتياطي',String(e&&e.message||e),uid);
    return {ok:false,error:e};
  }finally{ _bbaRunning=false; try{ if(G('backupAutoModal')?.classList.contains('on')) openBackupAutoModal(); }catch(e){} }
}

async function bbaCheck(){
  try{
    if(_bbaRunning||!canAutoBackup()||!IS_ONLINE) return;
    const st=await window.nativeBackup.get();
    if(!st||!st.folder||!st.exists) return;
    const uid=SES?.user?.id; if(!uid) return;
    const last=await _bbaLastStamp(uid);
    if(last && Date.now()-last < BBA_DAYS*86400000) return;
    await bbaRun(false);
  }catch(e){}
}
function bbAutoStart(){
  setTimeout(bbaCheck,20000);   // عند كل دخول/فتح حساب
  if(_bbaStarted) return; _bbaStarted=true;
  setInterval(bbaCheck,30*60*1000);
}

// ---------- settings window ----------
async function openBackupAutoModal(){
  const body=G('backupAutoBody'); if(!body) return;
  G('backupAutoModal').classList.add('on');
  let st={}; try{ st=await window.nativeBackup.get(); }catch(e){}
  const uid=SES?.user?.id; let last=0; try{ last=await _bbaLastStamp(uid); }catch(e){}
  const lastTxt=last?bbDmyTime(last):'لم يتم بعد';
  const on=st&&st.folder&&st.exists;
  if(!on && !window._bbaAsked){ window._bbaAsked=true; setTimeout(()=>{ try{ bbaChooseFolder(); }catch(e){} },300); }
  body.innerHTML=
    '<div style="font-size:13px;line-height:1.9">'+
    '<div style="padding:10px;border-radius:8px;background:'+(on?'#ECFDF5':'#FEF3C7')+';margin-bottom:10px">'+
      (on?'✅ مفعّل على هذه الحاسبة':'⚠️ غير مفعّل على هذه الحاسبة')+
      (st&&st.folder?'<div dir="ltr" style="font-size:12px;color:#475569;text-align:left;word-break:break-all">'+esc(st.folder)+(st.exists?'':' (المجلد غير موجود!)')+'</div>':'')+
    '</div>'+
    '<div>آخر نسخة لهذا الحساب: <b>'+esc(lastTxt)+'</b></div>'+
    (_bbaRunning?'<div style="color:#B45309;margin-top:6px">⏳ جارٍ النسخ الآن في الخلفية...</div>':'')+
    '<div style="display:flex;gap:8px;flex-wrap:wrap;margin-top:12px">'+
      '<button class="btn btn-primary" onclick="bbaChooseFolder()">'+(on?'تغيير المجلد':'تفعيل واختيار المجلد')+'</button>'+
      (on?'<button class="btn" onclick="bbaManual()">تنزيل نسخة الآن</button><button class="btn" onclick="bbaDisable()">إيقاف على هذه الحاسبة</button>':'')+
    '</div>'+
    '<div style="font-size:12px;color:#64748b;margin-top:12px">كل يوم (عند تشغيل التطبيق) يُحفظ تلقائياً: النسخة الاحتياطية الكاملة + ملف Excel واحد بشيتات: المتبرعين، المرفوضين، الفصائل النادرة، السحب، الفصل، الفيروسات، التصنيف، بانتظار الفصل أو الدمج، الحملات. لا يُحذف أي ملف قديم. تحتوي الملفات بيانات شخصية — احمِ المجلد.</div></div>';
}
async function bbaChooseFolder(){
  const r=await window.nativeBackup.choose();
  if(!r||!r.ok){ openBackupAutoModal(); return; }
  toast('تم اختيار المجلد — جارٍ أخذ نسخة الآن','success',3000);
  openBackupAutoModal();
  bbaRun(true);
}
async function bbaManual(){
  const r=await bbaRun(true);
  if(r&&r.busy) toast('النسخ جارٍ بالفعل','info');
}
async function bbaDisable(){
  if(!(await bbConfirm('إيقاف النسخ التلقائي على هذه الحاسبة؟ (الملفات المحفوظة لا تُحذف)'))) return;
  await window.nativeBackup.clear(); openBackupAutoModal();
}
