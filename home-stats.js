// ================================================================
// الرئيسية الخاصة بكل قسم — كل حساب يشوف إحصائيات الأقسام اللي عنده صلاحية عليها فقط
// (الحساب بأكثر من قسم يشوفها كلها، والأدمن يشوف كل شي). الفترة: يومي/أسبوعي/شهري/نصف سنوي/سنوي.
// كل وحدة تُحسب على تاريخ عملها الفعلي: الفحص (serology_date) والتصنيف (blood_type_date).
// ================================================================
window.HS_VER='297';
let _hsKind='day', _hsAnchor=null, _hsToken=0, _hsAuto=false, _hsAutoDay=null;   // _hsAuto: المرساة هي «الفترة الحالية» التلقائية (لم يتنقّل المستخدم) فتتجدد مع تغيّر اليوم
const _HS_KINDS=[['day','يومي'],['week','أسبوعي'],['month','شهري'],['half','نصف سنوي'],['year','سنوي']];

function _hsYmd(d){ return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
function _hsParse(s){ const [y,m,d]=String(s).split('-').map(Number); return new Date(y,(m||1)-1,d||1); }
// Pure: [from,to] (YMD strings) of the period containing anchor. Week = Saturday → Friday.
function hsRange(kind, anchor){
  const a=_hsParse(anchor), y=a.getFullYear(), m=a.getMonth(), d=a.getDate();
  let f,t;
  if(kind==='day'){ f=new Date(y,m,d); t=f; }
  else if(kind==='week'){ const back=(a.getDay()+1)%7; f=new Date(y,m,d-back); t=new Date(y,m,d-back+6); }
  else if(kind==='month'){ f=new Date(y,m,1); t=new Date(y,m+1,0); }
  else if(kind==='half'){ const h=m<6?0:6; f=new Date(y,h,1); t=new Date(y,h+6,0); }
  else { f=new Date(y,0,1); t=new Date(y,11,31); }
  return {from:_hsYmd(f), to:_hsYmd(t)};
}
function hsShift(kind, anchor, dir){
  const a=_hsParse(anchor), y=a.getFullYear(), m=a.getMonth(), d=a.getDate();
  if(kind==='day') return _hsYmd(new Date(y,m,d+dir));
  if(kind==='week') return _hsYmd(new Date(y,m,d+7*dir));
  if(kind==='month') return _hsYmd(new Date(y,m+dir,1));
  if(kind==='half') return _hsYmd(new Date(y,m+6*dir,1));
  return _hsYmd(new Date(y+dir,m,1));
}
// Pure: count rows by a key → [[key,n],...] sorted desc.
function hsCount(rows, keyFn){
  const o={}, l={}; rows.forEach(r=>{ const k=keyFn(r); if(k==null||k==='') return; o[k]=(o[k]||0)+1; (l[k]=l[k]||[]).push(r); });
  return Object.entries(o).sort((a,b)=>b[1]-a[1]).map(([k,n])=>[k,n,l[k]]);
}
// Pure: one row per physical draw (a Trima draw or a separated bottle can have several rows
// sharing donor + bottle number).
function hsDistinctDraws(rows){
  const seen=new Set(), out=[];
  rows.forEach(r=>{ const k=(r.donor_id||'')+'|'+(r.bottle_number||'')+'|'+(r.draw_date||''); if(r.donor_id&&r.bottle_number){ if(seen.has(k)) return; seen.add(k); } out.push(r); });
  return out;
}

async function _hsFetchAll(build){
  let all=[], from=0; const size=1000;
  while(true){
    const{data,error}=await build().order('id',{ascending:true}).range(from,from+size-1);
    if(error) throw error;
    all=all.concat(data||[]);
    if(!data||data.length<size) break;
    from+=size;
  }
  return all;
}
const _hsLazy=build=>async()=>_hsFetchAll(build);   // قائمة تُجلب عند الضغط فقط (للأرقام الحالية مثل «بانتظار الآن»)
async function _hsCount(q){ const{count,error}=await q; if(error) throw error; return count||0; }
const _hsBD=()=>db.from('blood_donations');
// Withdrawn / medically-rejected donations are soft-deleted rows, which the table's read policy hides —
// so they are counted by a database function (donation_exit_counts). Missing function → 0.
async function _hsExitCount(r, reason, trima){
  try{
    const{data,error}=await db.rpc('donation_exit_counts',{p_from:r.from,p_to:r.to});
    if(error) throw error;
    return (data||[]).filter(x=>x.exit_reason===reason && ((x.bottle_type==='تريما')===trima)).reduce((s,x)=>s+Number(x.n||0),0);
  }catch(e){ console.log('exit counts unavailable:',e.message||e); return 0; }
}

// Each block: perm key, title, icon, loader → {tiles:[[label,value,tone?]], groups:[[title,pairs]], names?:[...]}
const HS_BLOCKS=[
 {perm:'reception', icon:'➕', title:'الاستقبال', load: async (r)=>{
   const rows=await _hsFetchAll(()=>_hsBD().select('id,donation_type,blood_type,bottle_type,collection_form_id,parent_donation_id,donors(full_name,gender)')
     .gte('donation_date',r.from).lte('donation_date',r.to).eq('component_type','دم كامل').eq('is_deleted',false));
   const rej=await _hsFetchAll(()=>db.from('rejected_donors').select('id,full_name,rejection_reason,rejection_type,rejection_date,rejection_days,is_deleted').gte('rejection_date',r.from).lte('rejection_date',r.to)).then(a=>a.filter(x=>x.is_deleted!==true));
   const tmp=Object.assign(rej.filter(x=>x.rejection_type==='مؤقت'),{rej:true});
   return {tiles:[['المتبرعون',rows.length,undefined,rows],['المرفوضون',rej.length,'warn',Object.assign(rej.slice(),{rej:true})],['مرفوضون مؤقتاً',tmp.length,'warn',tmp]],
     groups:[['نوع التبرع',hsCount(rows,x=>x.donation_type)],['الجنس',hsCount(rows,x=>x.donors?.gender)],['نوع الرفض',hsCount(rej,x=>x.rejection_type).map(p=>[p[0],p[1],Object.assign(p[2],{rej:true})])]],
     src:rows};
 }},
 {perm:'draw', icon:'💉', title:'السحب', load: async (r)=>{
   const ok=await _hsFetchAll(()=>_hsBD().select('id,bottle_type,donation_type,collection_form_id,parent_donation_id').gte('draw_date',r.from).lte('draw_date',r.to)
     .eq('component_type','دم كامل').eq('is_deleted',false).neq('bottle_type','تريما').not('status','in','(damaged,pending_draw)'));
   const dmg=await _hsFetchAll(()=>_hsBD().select('id,bottle_type,damage_reason').gte('draw_date',r.from).lte('draw_date',r.to).eq('status','damaged').neq('bottle_type','تريما')
     .in('damage_reason',['وزن قليل','وزن عالي']));   // التالف أثناء السحب فقط (سببه وزن قليل/عالي) — لا تالف الأقسام الأخرى (انتهاء صلاحية، فصل، مخزن…)
   const med=await _hsExitCount(r,'medical_reject',false), wdr=await _hsExitCount(r,'withdrawn',false);
   const wait=await _hsCount(_hsBD().select('id',{count:'exact',head:true}).eq('status','pending_draw').eq('is_deleted',false).neq('bottle_type','تريما'));
   const isV=x=>x.donation_type==='طوعي', isC=x=>x.donation_type==='تعويضي';
   const vol=ok.filter(isV), cmp=ok.filter(isC);
   const pairs=['رباعي','رباعي SAG','مفلتر','أحادي','ريفيوس'].concat(bbCbtNames()).map(t=>{ const a=ok.filter(x=>x.bottle_type===t); return [t==='رباعي SAG'?'رباعي ساك':t==='مفلتر'?'الفلتر':t, a.filter(isV).length, a.filter(isC).length, a.filter(isV), a.filter(isC)]; });
   pairs.push(['العدد الكلي',vol.length,cmp.length,vol,cmp]);
   return {pairsFirst:true, top:[[['السحب الكلي',ok.length,undefined,ok],['الطوعي',vol.length,undefined,vol],['العوض (التعويضي)',cmp.length,undefined,cmp]].concat(ok.length>vol.length+cmp.length?[['بلا نوع تبرع',ok.length-vol.length-cmp.length,'warn',ok.filter(x=>!isV(x)&&!isC(x))]]:[])], pairs,
     tiles:[['التالف الكلي',dmg.length,'bad',dmg],['انسحبوا (لم يتم السحب)',wdr,'warn'],['رفض طبي',med,'warn'],['بانتظار الآن',wait,undefined,_hsLazy(()=>_hsBD().select('id').eq('status','pending_draw').eq('is_deleted',false).neq('bottle_type','تريما'))]],
     groups:[['حسب نوع القنينة',hsCount(ok,x=>x.bottle_type)],['سبب التلف',hsCount(dmg,x=>x.damage_reason)],['التالف حسب النوع',['مفلتر','رباعي','رباعي SAG','أحادي','ريفيوس'].concat(bbCbtNames()).map(t=>{ const a=dmg.filter(x=>x.bottle_type===t); return [t==='مفلتر'?'تالف الفلتر':t==='رباعي SAG'?'تالف الرباعي ساك':'تالف '+t, a.length, a]; })]], src:ok};
 }},
 {perm:'trima', icon:'🩸', title:'التريما', load: async (r)=>{
   const comps=await _hsFetchAll(()=>_hsBD().select('id,donor_id,bottle_number,draw_date,component_type,collection_form_id,parent_donation_id').eq('bottle_type','تريما')
     .gte('draw_date',r.from).lte('draw_date',r.to).in('component_type',['دم مضغوط','صفائح دموية']).eq('is_deleted',false));
   const dmg=await _hsFetchAll(()=>_hsBD().select('id,damage_reason').gte('draw_date',r.from).lte('draw_date',r.to).eq('status','damaged').eq('bottle_type','تريما'));
   const draws=hsDistinctDraws(comps), plt=comps.filter(x=>x.component_type==='صفائح دموية'), pc=comps.filter(x=>x.component_type==='دم مضغوط');
   // المطلوب فقط: السحب الكلي، المكوّنات الناتجة (الصفائح)، الدم الناتج (المضغوط)، التالف
   return {tiles:[['السحب الكلي',draws.length,undefined,draws],['المكوّنات الناتجة (صفائح دموية)',plt.length,undefined,plt],['الدم الناتج (دم مضغوط)',pc.length,undefined,pc],['التالف',dmg.length,'bad',dmg]], groups:[]};
 }},
 {perm:'virology', icon:'🧪', title:'وحدة الفيروسات', load: async (r)=>{
   const rows=hsDistinctDraws(await _hsFetchAll(()=>_hsBD().select('id,donor_id,bottle_number,draw_date,serology_result,serology_type,collection_form_id,parent_donation_id')
     .gte('serology_date',r.from).lte('serology_date',r.to).not('serology_result','is',null).eq('is_deleted',false)));
   const waitRows=hsDistinctDraws(await _hsFetchAll(()=>_hsBD().select('id,donor_id,bottle_number,draw_date').eq('status','pending_lab').is('serology_result',null).eq('is_deleted',false))), wait=waitRows.length;
   let reag=[]; try{ const rg=await db.from('lab_reagents').select('name,qty,low_threshold').eq('is_active',true).order('name'); if(!rg.error) reag=rg.data||[]; }catch(e){}
   const pos=rows.filter(x=>x.serology_result==='Positive');
   return {tiles:[['تم فحصها',rows.length,undefined,rows],['سالبة (غير مصابة)',rows.length-pos.length,undefined,rows.filter(x=>x.serology_result!=='Positive')],['موجبة (مصابة)',pos.length,'bad',pos],['نسبة الإصابة %',rows.length?(Math.round(pos.length*1000/rows.length)/10):0,'warn'],['بانتظار الآن',wait,undefined,waitRows]],
     groups:[['نوع الإصابة',hsCount(pos,x=>x.serology_type)],['مواد الفحص المتبقية (فحوصات)',reag.map(x=>[x.name+(x.qty<=0?' ⛔':x.qty<=x.low_threshold?' ⚠️':''),x.qty])]], src:rows};
 }},
 {perm:'classification', icon:'🅰️', title:'وحدة التصنيف', load: async (r)=>{
   const rows=hsDistinctDraws(await _hsFetchAll(()=>_hsBD().select('id,donor_id,bottle_number,draw_date,blood_type,collection_form_id,parent_donation_id')
     .gte('blood_type_date',r.from).lte('blood_type_date',r.to).not('blood_type','is',null).eq('is_deleted',false)));
   const waitRows=hsDistinctDraws(await _hsFetchAll(()=>_hsBD().select('id,donor_id,bottle_number,draw_date').eq('status','pending_lab').is('blood_type',null).eq('is_deleted',false))), wait=waitRows.length;
   const rare=rows.filter(x=>x.blood_type==='O-'||x.blood_type==='AB-');
   return {tiles:[['تم تصنيفها',rows.length,undefined,rows],['فصائل نادرة',rare.length,'rare',rare],['بانتظار الآن',wait,undefined,waitRows]], groups:[['حسب الفصيلة',hsCount(rows,x=>x.blood_type)],['الفصائل النادرة',hsCount(rare,x=>x.blood_type)]], src:rows};
 }},
 {perm:'separation', icon:'🧬', title:'الفصل', load: async (r)=>{
   const t0=new Date(_hsParse(r.from)).toISOString(), t1=new Date(_hsParse(hsShift('day',r.to,1))).toISOString();
   const rows=await _hsFetchAll(()=>_hsBD().select('id,component_type,collection_form_id,parent_donation_id').not('parent_donation_id','is',null).neq('bottle_type','تريما')
     .gte('created_at',t0).lt('created_at',t1).eq('is_deleted',false));
   // صفيحات الريفيوس غير المدموجة لها مخزنها المؤقت داخل الفصل — لا تُحسب بالمخزن المؤقت العام
   const NOT_RPLT='component_type.is.null,component_type.neq.صفائح دموية,bottle_type.neq.ريفيوس,pool_numbers.not.is.null';   // كل شيء عدا صفيحات الريفيوس غير المدموجة
   const wait=await _hsCount(_hsBD().select('id',{count:'exact',head:true}).eq('status','pending_release').eq('is_deleted',false).or(NOT_RPLT));
   const rplt=await _hsCount(_hsBD().select('id',{count:'exact',head:true}).in('status',['pending_lab','pending_release']).eq('component_type','صفائح دموية').eq('bottle_type','ريفيوس').is('pool_numbers',null).eq('is_deleted',false));
   const sdmg=await _hsFetchAll(()=>_hsBD().select('id,damage_reason,component_type,parent_donation_id').not('parent_donation_id','is',null).neq('bottle_type','تريما').eq('status','damaged').gte('damaged_date',r.from).lte('damaged_date',r.to));
   return {tiles:[['مكوّنات ناتجة',rows.length,undefined,rows],['تالف في الفصل',sdmg.length,'bad',sdmg],['بانتظار قرار الفصل الآن',wait,undefined,_hsLazy(()=>_hsBD().select('id').eq('status','pending_release').eq('is_deleted',false).or(NOT_RPLT))],['مخزن صفيحات الريفيوس المؤقت',rplt]], groups:[['حسب المكوّن',hsCount(rows,x=>x.component_type)]], src:rows};
 }},
 {perm:'supply', icon:'📦', title:'التجهيز', load: async (r)=>{
   const rows=await _hsFetchAll(()=>_hsBD().select('id,component_type,hospital_name,collection_form_id,parent_donation_id').gte('dispatch_date',r.from).lte('dispatch_date',r.to));
   let ext=[]; try{ ext=await _hsFetchAll(()=>db.from('opening_dispatch').select('id,kind,component_type,blood_type,qty,hospital_name').gte('dispatch_date',r.from).lte('dispatch_date',r.to)); }catch(e){}
   const eN=k=>ext.filter(x=>x.kind===k).reduce((n,x)=>n+(+x.qty||0),0), extOut=eN('hospital')+eN('hand');
   const expand=(k,f)=>ext.filter(x=>x.kind===k).flatMap(x=>Array.from({length:+x.qty||0},()=>f(x)));
   const tiles=[];
   let br=[]; try{ br=await _hsFetchAll(()=>db.from('dispatch_book_records').select('id,comp,hospital').gte('record_date',r.from).lte('record_date',r.to).eq('is_deleted',false)); }catch(e){}
   // المجموع الكلي = الصرف العادي + الرصيد الخارجي (مستشفى + باي هاند) + التأييد بكتاب
   const total=rows.length+extOut+br.length;
   const cn=c=>rows.filter(x=>(x.component_type||'دم كامل')===c).length + ext.filter(x=>x.kind!=='destroy'&&x.component_type===c).reduce((n,x)=>n+(+x.qty||0),0) + br.filter(x=>x.comp===c).length;
   const nF=cn('دم مفلتر'), nP=cn('دم مضغوط'), nW=cn('دم كامل'), oth=total-nF-nP-nW;
   // جدول التجهيز كما يريده: المجموع الكلي | Filter | Packed cell | Whole blood (+ تأييد بكتاب ومكوّنات أخرى إن وُجدت)
   const head=['المجموع الكلي','Filter','Packed cell','Whole blood','تأييد بكتاب'], vals=[total,nF,nP,nW,br.length];
   if(oth>0){ head.push('مكوّنات أخرى'); vals.push(oth); }
   const top=[], table={head,rows:[vals]};
   const comp=hsCount(rows,x=>x.component_type||'دم كامل'), hosp=hsCount(rows,x=>x.hospital_name).slice(0,8);
   const eh=ext.filter(x=>x.kind!=='destroy');
   return {top,table,tiles:[],
     groups:[['حسب المكوّن',comp],['حسب الجهة',hosp]].concat(ext.length?[['الرصيد الخارجي حسب المكوّن',hsCount(eh.flatMap(x=>Array.from({length:+x.qty||0},()=>x)),x=>x.component_type)],['الرصيد الخارجي حسب الجهة',hsCount(eh.flatMap(x=>Array.from({length:+x.qty||0},()=>x)),x=>x.hospital_name||'باي هاند').slice(0,8)]]:[]), src:rows};
 }},
 {perm:'damaged_store', icon:'🗑️', title:'مخزن القناني التالفة', load: async (r)=>{
   const got=await _hsFetchAll(()=>_hsBD().select('id,damage_reason,collection_form_id,parent_donation_id').gte('damaged_date',r.from).lte('damaged_date',r.to).eq('status','damaged'));
   const reps=await _hsFetchAll(()=>db.from('destruction_reports').select('id,bottle_count').gte('report_date',r.from).lte('report_date',r.to));
   const wait=await _hsCount(_hsBD().select('id',{count:'exact',head:true}).eq('status','damaged').eq('is_deleted',false).is('destruction_report_id',null));
   let dx=0; try{ const e=await _hsFetchAll(()=>db.from('opening_dispatch').select('qty').eq('kind','destroy').gte('dispatch_date',r.from).lte('dispatch_date',r.to)); dx=e.reduce((n,x)=>n+(+x.qty||0),0); }catch(e){}
   return {tiles:[['وصلت تالفة',got.length,'bad',got],['أُتلفت',reps.reduce((s,x)=>s+(x.bottle_count||0),0)],...(dx?[['أُتلف من الرصيد الخارجي',dx,'bad']]:[]),['بانتظار الإتلاف الآن',wait,'warn',_hsLazy(()=>_hsBD().select('id').eq('status','damaged').eq('is_deleted',false).is('destruction_report_id',null))]],
     groups:[['سبب التلف',hsCount(got,x=>x.damage_reason)]], src:got};
 }}
 ,{perm:'campaigns', icon:'🚐', title:'الحملات', custom:true, load: async (r)=>{
   // الحملات التي تاريخها ضمن الفترة (حملات الفروع ملغاة). القناني من campaign_slots: drawn = مسحوبة، damaged = تالفة.
   const all=await _hsFetchAll(()=>db.from('campaigns').select('*').gte('campaign_date',r.from).lte('campaign_date',r.to));
   const camps=all.filter(c=>c.campaign_kind!=='branch').sort((a,b)=>String(a.campaign_date).localeCompare(String(b.campaign_date)));
   const ids=camps.map(c=>c.id), slots=[];
   for(let i=0;i<ids.length;i+=40){ const part=ids.slice(i,i+40); slots.push(...await _hsFetchAll(()=>db.from('campaign_slots').select('id,campaign_id,bottle_type,bottle_number,status').in('campaign_id',part))); }
   return _hsCampRes(camps,slots);
 }}
];

// السحب والاستقبال: نفس الإحصائيات الموحّدة لكلا القسمين (من عنده أحدهما أو كلاهما يرى نفسها)
(function(){
  const D=HS_BLOCKS.find(b=>b.perm==='draw'), R=HS_BLOCKS.find(b=>b.perm==='reception'), ld=D.load, lr=R.load;
  const merged=async r=>{ const [d,rc]=await Promise.all([ld(r),lr(r)]);
    // المطلوب فقط: السحب الكلي/الطوعي/العوض، جدول الأنواع، التالف الكلي وحسب النوع، المرفوضون مؤقتاً
    const dmg=d.tiles.find(t=>t[0]==='التالف الكلي'), tmp=rc.tiles.find(t=>t[0]==='مرفوضون مؤقتاً');
    return {pairsFirst:true, top:[d.top[0].slice(0,3)], pairs:d.pairs, tiles:[dmg,tmp],
      groups:d.groups.filter(g=>g[0]==='التالف حسب النوع')}; };
  D.load=merged; R.load=merged; D.title=R.title='السحب والاستقبال'; D.icon=R.icon='💉';
})();
function hsVisibleBlocks(){
  const admin=UPROF?.role==='admin';
  const l=HS_BLOCKS.filter(b=> admin || hasPermission(b.perm));
  return l.some(b=>b.perm==='draw') ? l.filter(b=>b.perm!=='reception') : l;   // نفس الإحصائيات: لا تُكرَّر
}


// ====== إحصائيات الحملات (v371) ======
const _HS_CAMP_TYPES=[['مفلتر','فلتر'],['ريفيوس','ريفيوس'],['أحادي','أحادي']];
const _HS_SLOT_ST={drawn:'مسحوبة',damaged:'تالفة',reserved:'بانتظار',returned:'مرجّعة'};
function _hsCampRes(camps,slots){
  window._hsCampNames=window._hsCampNames||{}; camps.forEach(c=>{ window._hsCampNames[c.id]=c.name; });
  const by=new Map(camps.map(c=>[c.id,[]])); slots.forEach(s=>{ const a=by.get(s.campaign_id); if(a) a.push(s); });
  const cname=new Map(camps.map(c=>[c.id,c.name]));
  const sl=(arr)=>{ const o=arr.map(s=>({id:s.id,num:s.bottle_number,type:s.bottle_type,st:s.status,camp:cname.get(s.campaign_id)||''})); o.slots=true; return o; };
  const cl=(arr)=>{ const o=arr.map(c=>({id:c.id,name:c.name,date:c.campaign_date,loc:c.location,d:(by.get(c.id)||[]).filter(s=>s.status==='drawn').length,x:(by.get(c.id)||[]).filter(s=>s.status==='damaged').length})); o.camps=true; return o; };
  const per=camps.map(c=>{ const a=by.get(c.id)||[], d=a.filter(s=>s.status==='drawn'), x=a.filter(s=>s.status==='damaged');
    const nums=a.map(s=>Number(s.bottle_number)).filter(n=>isFinite(n));
    return {c,a,d,x,from:nums.length?Math.min(...nums):null,to:nums.length?Math.max(...nums):null}; });
  const D=per.flatMap(p=>p.d), X=per.flatMap(p=>p.x);
  const known=new Set(_HS_CAMP_TYPES.map(t=>t[0])), hasOth=D.some(s=>!known.has(s.bottle_type));
  const byT=(arr,t)=>arr.filter(s=>t===null?!known.has(s.bottle_type):s.bottle_type===t);
  const fmtC=p=>(p.c.name||'—')+' — '+fd(p.c.campaign_date);
  const s1={title:'ملخص الحملات',headers:['عدد الحملات','عدد القناني المسحوبة','عدد القناني التالفة'],rows:[[camps.length,D.length,X.length]],lists:[[cl(camps),sl(D),sl(X)]]};
  const s2={title:'تفاصيل الحملات',headers:['#','الحملة','عدد القناني المسحوبة','التسلسل من','التسلسل إلى'],
    rows:per.map((p,i)=>[i+1,fmtC(p),p.d.length,p.from==null?'—':p.from,p.to==null?'—':p.to]).concat(per.length?[['','المجموع',D.length,'','']]:[]),
    lists:per.map(p=>[undefined,cl([p.c]),sl(p.d),undefined,undefined]).concat(per.length?[[undefined,undefined,sl(D),undefined,undefined]]:[]), campIds:per.map(p=>p.c.id)};
  const tcols=_HS_CAMP_TYPES.map(t=>t[1]).concat(hasOth?['أخرى']:[]), tkeys=_HS_CAMP_TYPES.map(t=>t[0]).concat(hasOth?[null]:[]);
  const s3={title:'المسحوبة حسب نوع القنينة',headers:['الحملة'].concat(tcols),
    rows:per.map(p=>[fmtC(p)].concat(tkeys.map(k=>byT(p.d,k).length))).concat(per.length?[['المجموع'].concat(tkeys.map(k=>byT(D,k).length))]:[]),
    lists:per.map(p=>[cl([p.c])].concat(tkeys.map(k=>sl(byT(p.d,k))))).concat(per.length?[[undefined].concat(tkeys.map(k=>sl(byT(D,k))))]:[]), campIds:per.map(p=>p.c.id)};
  return {custom:true, customSections:[s1,s2,s3], tiles:[], groups:[]};
}
function _hsCustomHtml(b,res,lk){
  const [s1,s2,s3]=res.customSections, E=esc;
  const tile=(label,v,list,tone)=>{ const q=lk(list,b.title+' — '+label); return `<div class="hs-tile"${q}><div class="hs-v" style="color:${_hsTone(tone)}">${fnum(v)}</div><div class="hs-l">${label}${q?' ›':''}</div></div>`; };
  const L=s1.lists[0], R=s1.rows[0];
  const th=h=>`<th style="padding:7px 3px;font-size:13px;background:#BE123C;color:#fff;white-space:normal;line-height:1.3">${E(h)}</th>`;
  const cell=(c,list,title,extra)=>{ const q=lk(list,title).replace(' style="cursor:pointer"',''); return `<td${q} style="padding:6px 3px;text-align:center;font-size:15px;${q?'cursor:pointer;color:#BE123C;font-weight:800;':''}${extra||''}">${E(typeof c==='number'?fnum(c):(c==null?'':String(c)))}${q?' ›':''}</td>`; };
  const nm=txt=>{ const p=String(txt).split(' — '); return E(p[0])+(p[1]?'<br><span style="font-size:12px;color:#6B7280;font-weight:600">'+E(p[1])+'</span>':''); };
  const nameCell=(txt,id,tot)=> tot?`<td style="padding:6px 3px;text-align:center;font-weight:800">${E(txt)}</td>`:`<td onclick="hsCampGo('${id}')" style="white-space:normal;padding:6px 3px;text-align:center;cursor:pointer;color:#BE123C;font-weight:800;font-size:14px" title="اضغط لفتح تفاصيل الحملة">${nm(txt)} ›</td>`;
  const tw='style="width:100%;min-width:0;border-collapse:collapse;background:#fff;border:1.5px solid #BE123C;border-radius:10px;overflow:hidden"';
  const t2=`<div style="overflow-x:auto"><table ${tw}><thead><tr>${s2.headers.map(th).join('')}</tr></thead><tbody>${s2.rows.map((rw,ri)=>{ const tot=ri>=s2.campIds.length; return `<tr style="border-top:1px solid #FECDD3;${tot?'background:#FFF1F2;':''}">`+rw.map((c,ci)=>ci===1?nameCell(c,s2.campIds[ri],tot):cell(c,s2.lists[ri][ci],b.title+' — '+(tot?'المجموع':rw[1])+': '+s2.headers[ci])).join('')+'</tr>'; }).join('')}</tbody></table></div>`;
  const t3=`<div style="overflow-x:auto"><table ${tw}><thead><tr>${s3.headers.map(th).join('')}</tr></thead><tbody>${s3.rows.map((rw,ri)=>{ const tot=ri>=s3.campIds.length; return `<tr style="border-top:1px solid #FECDD3;${tot?'background:#FFF1F2;':''}">`+rw.map((c,ci)=>ci===0?nameCell(c,s3.campIds[ri],tot):cell(c,s3.lists[ri][ci],b.title+' — '+(tot?'المجموع':rw[0])+': '+s3.headers[ci])).join('')+'</tr>'; }).join('')}</tbody></table></div>`;
  const det=s2.campIds.length?`<details style="margin-top:10px"><summary style="cursor:pointer;font-weight:800;font-size:16px;color:#9D174D;padding:8px 0">التفاصيل ›</summary><div class="hs-sec" style="border-top:none;margin-top:4px">الحملات والتسلسل</div>${t2}<div class="hs-sec">المسحوبة حسب نوع القنينة</div>${t3}</details>`:'';
  return `<div class="hs-sec">الأرقام الإجمالية</div><div class="hs-tiles" style="grid-template-columns:1fr">${tile('عدد الحملات',R[0],L[0])}</div><div class="hs-tiles" style="grid-template-columns:1fr 1fr">${tile('عدد القناني المسحوبة',R[1],L[1])}${tile('عدد القناني التالفة',R[2],L[2],'bad')}</div>`+det;
}
function _hsListSlots(list){
  if(!list.length) return '<div class="empty"><p>لا توجد سجلات</p></div>';
  const rows=list.slice().sort((a,b)=>(Number(a.num)||0)-(Number(b.num)||0));
  return '<div style="color:#6B7280;margin-bottom:8px">العدد: <b>'+fnum(rows.length)+'</b></div><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr style="background:#F3F4F6"><th style="padding:6px">رقم القنينة</th><th>النوع</th><th>الحالة</th><th>الحملة</th></tr></thead><tbody>'
    +rows.map(r=>'<tr style="border-top:1px solid #F1F5F9"><td style="padding:6px;font-weight:800;color:#BE123C;text-align:center">'+esc(r.num==null?'—':r.num)+'</td><td style="text-align:center">'+esc(r.type||'')+'</td><td style="text-align:center;color:'+(r.st==='damaged'?'#B91C1C':'#166534')+'">'+esc(_HS_SLOT_ST[r.st]||r.st||'')+'</td><td style="text-align:center">'+esc(r.camp||'')+'</td></tr>').join('')+'</tbody></table></div>';
}
function _hsListCamps(list){
  if(!list.length) return '<div class="empty"><p>لا توجد حملات</p></div>';
  return '<div style="color:#6B7280;margin-bottom:8px">عدد الحملات: <b>'+fnum(list.length)+'</b> — اضغط على أي حملة لفتح تفاصيلها</div>'
    +list.map(c=>`<div onclick="hsCampGo('${c.id}')" style="cursor:pointer;border:1px solid #EEF2F6;border-radius:12px;padding:10px;margin-bottom:8px"><div style="font-weight:800;font-size:16px;color:#BE123C">${esc(c.name||'—')} ›</div><div style="font-size:14px;color:#6B7280">${esc(typeof fd==='function'?fd(c.date):c.date)}${c.loc?' | '+esc(c.loc):''} | مسحوبة: <b>${fnum(c.d)}</b> — تالفة: <b>${fnum(c.x)}</b></div></div>`).join('');
}
async function hsCampGo(id){
  try{
    const o=G('hsListOv'); if(o) o.remove();
    const m=G('secStatsModal'); if(m) m.classList.remove('on');
    const v=G('voModal'); if(v) v.classList.remove('on');
    await nav('campaigns');
    await openCampaignTracking(id,(window._hsCampNames||{})[id]||'');
  }catch(e){ toast('تعذر فتح الحملة: '+(e.message||e),'error'); }
}

function _hsTone(t){ return t==='bad'?'#B91C1C':t==='warn'?'#B45309':t==='rare'?'#7C3AED':'#BE123C'; }
function _hsBlockHtml(b,res,err,full){
  if(err) return `<div style="color:#B91C1C;font-size:14px">تعذّر التحميل: ${esc(err)}</div>`;
  const lk=(list,title)=>{ const has=typeof list==='function'||(Array.isArray(list)&&list.length); if(!has) return ''; (window._hsLists=window._hsLists||[]).push({list,title}); return ` onclick="hsOpenList(${window._hsLists.length-1})" style="cursor:pointer" title="اضغط لعرض القائمة"`; };
  if(res.custom) return _hsCustomHtml(b,res,lk);
  const tl=a=>a.map(([l,v,t,list])=>{ const q=lk(list,b.title+' — '+l); return `<div class="hs-tile"${q}><div class="hs-v" style="color:${_hsTone(t)}">${fnum(v)}</div><div class="hs-l">${l}${q?' ›':''}</div></div>`; }).join('');
  const tblHtml=res.table?`<table style="width:100%;border-collapse:collapse;margin-bottom:10px;background:#fff;border-radius:12px;overflow:hidden;border:1.5px solid #BE123C"><thead><tr style="background:#BE123C;color:#fff">${res.table.head.map(h=>`<th style="padding:8px 6px;font-size:14px">${esc(h)}</th>`).join('')}</tr></thead><tbody>${res.table.rows.map(rw=>'<tr>'+rw.map((c,i)=>`<td style="padding:12px 6px;text-align:center;font-size:24px;font-weight:800;color:#BE123C;${i?'border-right:1px solid #FECDD3':''}">${fnum(c)}</td>`).join('')+'</tr>').join('')}</tbody></table>`:'';
  const _topT=(res.top||[]).map(row=>`<div class="hs-tiles" style="margin-bottom:8px">${tl(row)}</div>`).join('');
  const _pairs=(res.pairs?`<div class="hs-gc" style="margin-bottom:8px"><div class="hs-gct">السحب حسب نوع القنينة</div><table style="width:100%;border-collapse:collapse;font-size:16px"><thead><tr style="background:#F3F4F6"><th style="padding:7px;text-align:right">النوع</th><th>الطوعي</th><th>التعويضي</th><th>المجموع</th></tr></thead><tbody>${res.pairs.map(([k,v,c,lv,lc],ix)=>{ const last=ix===res.pairs.length-1, a1=lk(lv,b.title+' — '+k+' (طوعي)'), a2=lk(lc,b.title+' — '+k+' (تعويضي)'), a3=lk((lv||[]).concat(lc||[]),b.title+' — '+k+' (الكل)'); const td=(a,n,col)=>`<td${a} style="text-align:center;font-weight:800;font-size:18px;color:${col};${a?'cursor:pointer;':''}">${fnum(n)}${a?' ›':''}</td>`; return `<tr style="border-top:1px solid #F1F5F9;${last?'background:#FFF1F2;':''}"><td style="padding:8px;font-weight:800">${esc(k)}</td>${td(a1,v,'#BE123C')}${td(a2,c,'#BE123C')}${td(a3,(+v||0)+(+c||0),'#111')}</tr>`; }).join('')}</tbody></table></div>`:'');
  const topHtml=tblHtml+(res.pairsFirst?_pairs+_topT:_topT+_pairs);
  // ١) الأرقام الإجمالية
  const tiles=res.tiles.map(([l,v,t,list])=>{ const a=lk(list,b.title+' — '+l); return `<div class="hs-tile"${a}><div class="hs-v" style="color:${_hsTone(t)}">${fnum(v)}</div><div class="hs-l">${l}${a?' ›':''}</div></div>`; }).join('');
  // ٢) الأرقام التفصيلية: كل مجموعة بطاقة صفوف (البند — العدد — النسبة)
  const groups=res.groups.filter(g=>g[1].length).map(([t,p])=>{
    const tot=p.reduce((n,x)=>n+(+x[1]||0),0), pct=!/مواد/.test(t)&&tot>0;
    return `<div class="hs-gc"><div class="hs-gct">${t}</div>${p.map(([k,v,list])=>{ const a=lk(list,b.title+' — '+t+': '+k), w=pct?Math.round((+v||0)*100/tot):0;
      return `<div class="hs-gr"${a}><span class="hs-gk">${esc(k)}${a?' ›':''}</span><span class="hs-gv">${fnum(v)}</span>${pct?`<span class="hs-gp">${w}%</span><i class="hs-gb" style="width:${w}%"></i>`:''}</div>`; }).join('')}</div>`; }).join('');
  let names='';
  if(res.src&&res.src.length){ const i=window._hsSrc.push(res.src)-1; names=`<button class="btn hs-namesbtn" onclick="hsOpenForms(${i},'${b.title}')"><i class="ti ti-clipboard-list"></i> الاستمارات والأسماء (${fnum(res.src.length)})</button>`; }
  // ٣) التفاصيل: سجلات الفترة نفسها تحت الأرقام (تُحمَّل في نافذة الإحصائيات)
  let det='';
  if(full && res.src && res.src.length){ det=`<div class="hs-sec">التفاصيل — سجلات الفترة (${fnum(res.src.length)})</div><div id="ss-detail" class="hs-det"><div class="empty"><p>جاري التحميل...</p></div></div>`; }
  return `<div class="hs-sec">الأرقام الإجمالية</div>${topHtml}${res.tiles.length?`<div class="hs-tiles">${tiles}</div>`:''}`
    +(groups?`<div class="hs-sec">الأرقام التفصيلية</div><div class="hs-gcs">${groups}</div>`:'')+names+det;
}

// أقسام جداول جاهزة للتقرير (شاشة/PDF/Excel) من نتيجة أي كتلة
function hsSections(res){
  if(res.customSections) return res.customSections;
  const out=[];
  if(res.table) out.push({title:'الملخص',headers:res.table.head,rows:res.table.rows.map(r=>r.map(x=>x))});
  const allT=(res.top||[]).flat().concat(res.tiles||[]);
  const sum=allT.length?{title:res.table?'حالات أخرى':'الملخص',headers:allT.map(t=>t[0]),rows:[allT.map(t=>t[1])],lists:[allT.map(t=>t[3])]}:null;
  const prs=res.pairs?{title:'حسب نوع القنينة — طوعي / تعويضي',headers:['النوع','طوعي','تعويضي','المجموع'],rows:res.pairs.map(p=>[p[0],p[1],p[2],p[1]+p[2]]),lists:res.pairs.map(p=>[undefined,p[3],p[4],(p[3]||[]).concat(p[4]||[])])}:null;
  (res.pairsFirst?[prs,sum]:[sum,prs]).forEach(x=>{ if(x) out.push(x); });
  (res.groups||[]).filter(g=>g[1].length).forEach(([t,p])=>{ const tot=p.reduce((n,x)=>n+(+x[1]||0),0), pct=!/مواد/.test(t)&&tot>0;
    out.push({title:t,headers:pct?['البند','العدد','النسبة'] :['البند','العدد'],rows:p.map(([k,v])=>pct?[k,v,Math.round((+v||0)*100/tot)+'%']:[k,v]),lists:p.map(x=>[undefined,x[2],undefined])}); });
  return out;
}
function hsSetKind(k){ _hsKind=k; _hsAnchor=_hsYmd(new Date()); _hsAuto=true; _hsAutoDay=_hsAnchor; loadRoleHome(); }
function hsMove(dir){ _hsAnchor=hsShift(_hsKind,_hsAnchor,dir); _hsAuto=false; loadRoleHome(); }

// طبقات الإحصائيات: الصفحة تعرض عناوين الكتل فقط. لا يُحمَّل شيء حتى يضغط المستخدم على كتلة (وإن كانت كتلة واحدة فقط فتُفتح تلقائياً).
// تغيير الفترة (يومي/شهري…) يعيد تحميل الكتل المفتوحة فقط. النتيجة تُحفظ 60 ثانية وتُلغى عند أي كتابة.
window._hsOpen=window._hsOpen||new Set(); window._hsBlk=window._hsBlk||{}; window._hsEpoch=window._hsEpoch||'';
function _hsKey(){ return _hsKind+'|'+_hsAnchor+'|'+((window.__perf&&window.__perf.w)||0); }
async function hsLoadBlock(i){
  const blocks=hsVisibleBlocks(), b=blocks[i]; if(!b) return;
  const slot=G('hsb-'+i); if(!slot) return;
  const r=hsRange(_hsKind,_hsAnchor), key=_hsKey(), pk=_hsKind+'|'+_hsAnchor, c=window._hsBlk[b.title];
  if(c && c.k===key && Date.now()-c.t<60000){ slot.innerHTML=c.html; return; }
  slot.innerHTML='<div class="empty"><i class="ti ti-loader"></i><p>جاري التحميل...</p></div>';
  let html;
  try{ html=_hsBlockHtml(b,await b.load(r)); }catch(e){ html=_hsBlockHtml(b,null,e.message||String(e)); window._hsBlk[b.title]=null; if(G('hsb-'+i)) G('hsb-'+i).innerHTML=html; return; }
  window._hsBlk[b.title]={k:key,t:Date.now(),html};
  const now=G('hsb-'+i); if(now && (_hsKind+'|'+_hsAnchor)===pk) now.innerHTML=html;
}
function hsToggle(i){
  const b=hsVisibleBlocks()[i]; if(!b) return;
  const slot=G('hsb-'+i), arrow=G('hsa-'+i);
  if(window._hsOpen.has(b.title)){ window._hsOpen.delete(b.title); if(slot) slot.style.display='none'; if(arrow) arrow.textContent='‹'; return; }
  // قسم واحد فقط مفتوح: فتح قسم يغلق بقية الأقسام
  hsVisibleBlocks().forEach((o,k)=>{ if(k!==i && window._hsOpen.has(o.title)){ window._hsOpen.delete(o.title); const sl=G('hsb-'+k), ar=G('hsa-'+k); if(sl) sl.style.display='none'; if(ar) ar.textContent='‹'; } });
  window._hsOpen.add(b.title); if(slot) slot.style.display=''; if(arrow) arrow.textContent='⌄';
  hsLoadBlock(i);
}
async function loadRoleHome(){
  const box=G('roleHome'); if(!box) return;
  const blocks=hsVisibleBlocks();
  if(!blocks.length){ box.innerHTML=''; return; }
  { const _t=_hsYmd(new Date());
    // التطبيق قد يبقى مفتوحاً من الأمس: ما لم يتنقّل المستخدم يدوياً، تتحدث الفترة الحالية لليوم الجديد
    if(_hsAuto && _hsAutoDay && _hsAutoDay!==_t){ _hsAnchor=_t; _hsAutoDay=_t; }
    if(!_hsAnchor){ _hsAnchor=_t; _hsAuto=true; _hsAutoDay=_t; } }
  const r=hsRange(_hsKind,_hsAnchor), key=_hsKey();
  if(window._hsEpoch!==key){ window._hsEpoch=key; window._hsSrc=[]; window._hsLists=[]; window._hsBlk={}; }
  if(blocks.length===1) window._hsOpen.add(blocks[0].title);
  else { const op=blocks.filter(b=>window._hsOpen.has(b.title)); op.slice(1).forEach(b=>window._hsOpen.delete(b.title)); }
  const bar=`<div class="hs-bar">
    <div class="tabs">${_HS_KINDS.map(([k,l])=>`<div class="tab ${k===_hsKind?'on':''}" onclick="hsSetKind('${k}')">${l}</div>`).join('')}</div>
    <div class="hs-nav"><button class="btn" onclick="hsMove(-1)">›</button>
      <span class="hs-range">${r.from===r.to?fd(r.from):fd(r.from)+' ← '+fd(r.to)}</span>
      <button class="btn" onclick="hsMove(1)">‹</button></div></div>`;
  const cards=blocks.map((b,i)=>{ const open=window._hsOpen.has(b.title);
    return `<div class="hs-card"><div class="hs-h" onclick="hsToggle(${i})" style="cursor:pointer;display:flex;justify-content:space-between;align-items:center;margin-bottom:${open?8:0}px"><span>${b.icon} ${b.title}</span><span id="hsa-${i}" style="color:#9CA3AF">${open?'⌄':'‹'}</span></div><div id="hsb-${i}" style="${open?'':'display:none'}"></div></div>`; }).join('');
  box.innerHTML=bar+'<div id="hsBody">'+cards+'</div>';
  blocks.forEach((b,i)=>{ if(window._hsOpen.has(b.title)) hsLoadBlock(i); });
}


// ================================================================
// «الاستمارات والأسماء»: من أي بطاقة بالرئيسية تفتح استمارات الفترة ← الاستمارة ← الأسماء ← بيانات الاسم
// ================================================================
window._hsSrc=window._hsSrc||[];
const _HS_GN=new Proxy({A:'قديمة'},{ get:(o,k)=>{ if(typeof k!=='string') return o[k]; if(k==='A') return o.A; return (typeof bbFormGroupName==='function'?bbFormGroupName(k):'')||o[k]; } });
function _hsOv(){
  let o=G('hsFormsOv'); if(o) o.remove();
  o=document.createElement('div'); o.className='overlay on'; o.id='hsFormsOv'; o.style.zIndex=7695;
  o.innerHTML='<div class="modal" style="width:min(640px,96vw);max-height:92vh;display:flex;flex-direction:column"><div class="modal-title" id="hsFormsT"></div><div class="modal-body" id="hsFormsB" style="overflow:auto;flex:1"></div><div class="modal-foot"><button class="btn" id="hsFormsBack" style="display:none"><i class="ti ti-arrow-right"></i> رجوع</button><button class="btn" onclick="G(\'hsFormsOv\').remove()">إغلاق</button></div></div>';
  document.body.appendChild(o); return o;
}
async function hsOpenForms(i,title){
  const src=(window._hsSrc||[])[i]||[]; if(!src.length) return;
  _hsOv(); G('hsFormsT').innerHTML='<i class="ti ti-clipboard-list"></i> '+esc(title)+' — الاستمارات';
  G('hsFormsB').innerHTML='<div class="empty"><p>جاري التحميل...</p></div>';
  try{
    // كل سجل → استمارته (المكوّنات الناتجة من فصل تتبع استمارة القنينة الأصلية)
    const formOf=new Map(); const needParent=[];
    src.forEach(r=>{ if(r.collection_form_id) formOf.set(r.id,r.collection_form_id); else if(r.parent_donation_id) needParent.push(r); });
    const pids=[...new Set(needParent.map(r=>r.parent_donation_id))], pf=new Map();
    for(let k=0;k<pids.length;k+=150){
      const{data}=await _hsBD().select('id,collection_form_id').in('id',pids.slice(k,k+150));
      (data||[]).forEach(x=>{ if(x.collection_form_id) pf.set(x.id,x.collection_form_id); });
    }
    needParent.forEach(r=>{ if(pf.has(r.parent_donation_id)) formOf.set(r.id,pf.get(r.parent_donation_id)); });
    const cnt={}; let none=0;
    src.forEach(r=>{ const f=formOf.get(r.id); if(f) cnt[f]=(cnt[f]||0)+1; else none++; });
    const ids=Object.keys(cnt);
    const{data:forms,error}=await db.rpc('forms_recent',{p_groups:(typeof bbFormGroupIds==='function'?bbFormGroupIds():['T','R','B']).concat(['A']),p_limit:5000}); if(error) throw error;
    const byId=new Map((forms||[]).map(f=>[f.id,f]));
    const list=ids.map(id=>byId.get(id)).filter(Boolean).sort((a,b)=>b.form_no-a.form_no);
    window._hsPeriodIds=new Set(src.map(r=>r.id));
    window._hsPeriodForms=formOf;
    G('hsFormsB').innerHTML=(list.length?list.map(f=>`<div class="fv-card" style="cursor:pointer;display:flex;align-items:center;gap:10px;border:1px solid #EEF2F6;border-radius:12px;padding:10px;margin-bottom:8px" onclick="hsOpenForm('${f.id}',${f.form_no},'${f.form_group}')">
        <div style="font-size:22px;font-weight:800;color:#BE123C;min-width:56px">#${f.form_no}</div>
        <div style="flex:1"><b>استمارة ${_HS_GN[f.form_group]||''}</b><div style="font-size:13.5px;color:#757575">${typeof bbDmy==='function'?bbDmy(f.last_name_at):''}</div></div>
        <span class="pill py">${fnum(cnt[f.id])} بهذه الفترة</span></div>`).join(''):'<div class="empty"><p>لا توجد استمارات لهذه الفترة</p></div>')
      +(none?`<div style="margin-top:6px;color:#6B7280;font-size:14px">${fnum(none)} سجل بدون استمارة (سجلات قديمة أو حملات)</div>`:'');
    G('hsFormsBack').style.display='none';
    // بنقرة واحدة: استمارة واحدة تُفتح مباشرة بأسمائها، وعدد قليل من الاستمارات تُعرض كلها مع أسمائها؛ العدد الكبير يبقى قائمة تُفتح منها الاستمارة
    if(list.length && list.length<=6){
      window._hsListHtml=''; window._hsListTitle='';
      const{data:mem,error:me}=await db.rpc('form_members',{p_forms:list.map(f=>f.id)}); if(me) throw me;
      const by={}; (mem||[]).filter(m=>m.exit_reason!=='withdrawn').forEach(m=>{ (by[m.form_id]=by[m.form_id]||[]).push(m); });
      if(list.length===1){ G('hsFormsT').innerHTML='<i class="ti ti-clipboard-list"></i> استمارة #'+list[0].form_no+' — '+(_HS_GN[list[0].form_group]||''); G('hsFormsB').innerHTML=_hsMembersHtml(by[list[0].id]||[]); return; }
      G('hsFormsB').innerHTML=list.map(f=>`<div style="font-weight:800;margin:6px 0 8px;color:#BE123C">استمارة #${f.form_no} — ${_HS_GN[f.form_group]||''} <span style="color:#757575;font-weight:600;font-size:13.5px">${typeof bbDmy==='function'?bbDmy(f.last_name_at):''}</span></div>`+_hsMembersHtml(by[f.id]||[])).join('')
        +(none?`<div style="margin-top:6px;color:#6B7280;font-size:14px">${fnum(none)} سجل بدون استمارة (سجلات قديمة أو حملات)</div>`:'');
      return;
    }
    window._hsListHtml=G('hsFormsB').innerHTML; window._hsListTitle=G('hsFormsT').innerHTML;
  }catch(e){ G('hsFormsB').innerHTML='<div style="color:#B91C1C">تعذّر التحميل: '+esc(e.message||String(e))+'</div>'; }
}
function _hsMembersHtml(ms){
  const inP=window._hsPeriodIds||new Set();
  return ms.length?ms.map(m=>`<div onclick="hsOpenName('${m.id}')" style="cursor:pointer;display:flex;align-items:center;gap:10px;border:1px solid #EEF2F6;border-radius:12px;padding:10px;margin-bottom:8px;${inP.has(m.id)?'background:#FFF7F8':''}">
        <div style="font-size:20px;font-weight:800;color:#BE123C;min-width:62px">${esc(String(m.bottle_number||'—'))}</div>
        <div style="flex:1"><b>${esc(m.full_name||'—')}</b><div style="font-size:13.5px;color:#757575">${esc(m.bottle_type||'')} ${m.blood_type?'— <bdi dir="ltr">'+esc(m.blood_type)+'</bdi>':''} ${m.exit_reason==='medical_reject'?'— ⛔ رفض طبي':''}</div></div>
        <i class="ti ti-chevron-left" style="color:#9CA3AF"></i></div>`).join(''):'<div class="empty"><p>لا توجد أسماء بهذه الاستمارة</p></div>';
}
async function hsOpenForm(formId,no,grp){
  G('hsFormsT').innerHTML='<i class="ti ti-clipboard-list"></i> استمارة #'+no+' — '+(_HS_GN[grp]||'');
  G('hsFormsB').innerHTML='<div class="empty"><p>جاري التحميل...</p></div>';
  G('hsFormsBack').style.display=''; G('hsFormsBack').onclick=()=>{ G('hsFormsT').innerHTML=window._hsListTitle||''; G('hsFormsB').innerHTML=window._hsListHtml||''; G('hsFormsBack').style.display='none'; };
  try{
    const{data,error}=await db.rpc('form_members',{p_forms:[formId]}); if(error) throw error;
    const ms=(data||[]).filter(m=>m.exit_reason!=='withdrawn');
    const inP=window._hsPeriodIds||new Set();
    G('hsFormsB').innerHTML=_hsMembersHtml(ms);
  }catch(e){ G('hsFormsB').innerHTML='<div style="color:#B91C1C">تعذّر التحميل: '+esc(e.message||String(e))+'</div>'; }
}
async function hsOpenName(id){
  try{ await loadSectionScript('donors'); await editDonorRow(id); }catch(e){ toast('تعذر فتح الاسم: '+(e.message||e),'error'); }
}

// ── الأرقام حيّة: الضغط على أي رقم أو بند يفتح قائمة القناني (أو الأسماء) التي تكوّنه ──────────────
async function hsOpenList(i){
  const it=(window._hsLists||[])[i]; if(!it) return;
  let o=G('hsListOv'); if(o) o.remove();
  o=document.createElement('div'); o.className='overlay on'; o.id='hsListOv'; o.style.zIndex=9500;
  o.innerHTML='<div class="modal" style="width:min(760px,97vw);max-height:92vh;display:flex;flex-direction:column"><div class="modal-title">'+esc(it.title)+'</div><div class="modal-body" id="hsListB" style="overflow:auto;flex:1;min-width:0"><div class="empty"><p>جاري التحميل...</p></div></div><div class="modal-foot"><button class="btn" onclick="G(\'hsListOv\').remove()"><i class="ti ti-x"></i> إغلاق</button></div></div>';
  document.body.appendChild(o);
  try{
    const list=typeof it.list==='function' ? await it.list() : it.list;
    await hsListFill(list,G('hsListB'));
  }catch(e){ const B=G('hsListB'); if(B) B.innerHTML='<div style="color:#B91C1C">تعذّر التحميل: '+esc(e.message||String(e))+'</div>'; }
}
async function hsListFill(list,B){
  if(!B) return;
  try{
    if(list.rej){ B.innerHTML=_hsListRej(list); return; }
    if(list.slots){ B.innerHTML=_hsListSlots(list); return; }
    if(list.camps){ B.innerHTML=_hsListCamps(list); return; }
    if(!list.length){ B.innerHTML='<div class="empty"><p>لا توجد سجلات</p></div>'; return; }
    const ids=[...new Set(list.map(r=>r.id))], out=[];
    for(let k=0;k<ids.length;k+=150){
      const{data,error}=await _hsBD().select('id,bottle_number,bottle_type,blood_type,component_type,status,draw_date,expiry_date,serology_result,serology_type,damage_reason,hospital_name,dispatch_date,donors(full_name)').in('id',ids.slice(k,k+150));
      if(error) throw error; out.push(...(data||[]));
    }
    out.sort((a,b)=>(Number(a.bottle_number)||0)-(Number(b.bottle_number)||0));
    const st=typeof AUDIT_STATUS_LABELS!=='undefined'?AUDIT_STATUS_LABELS:{};
    const note=r=>[r.serology_result==='Positive'?('🦠 '+(r.serology_type||'')):'', r.damage_reason||'', r.hospital_name?('→ '+r.hospital_name):'', st[r.status]||r.status||''].filter(Boolean).join(' • ');
    B.innerHTML='<div style="color:#6B7280;margin-bottom:8px">العدد: <b>'+fnum(out.length)+'</b></div><div style="overflow-x:auto"><table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr style="background:#F3F4F6"><th style="padding:6px">رقم القنينة</th><th>الاسم</th><th>النوع</th><th>الفصيلة</th><th>ملاحظة</th></tr></thead><tbody>'
      +out.map(r=>'<tr style="border-top:1px solid #F1F5F9"><td style="padding:6px;font-weight:800;color:#BE123C;text-align:center">'+esc(r.bottle_number||'—')+'</td><td>'+esc(r.donors?.full_name||'—')+'</td><td style="text-align:center">'+esc(r.bottle_type||'')+(r.component_type&&r.component_type!=='دم كامل'?' · '+esc(r.component_type):'')+'</td><td style="text-align:center">'+esc(r.blood_type||'—')+'</td><td style="font-size:13.5px;color:#475569">'+esc(note(r))+'</td></tr>').join('')
      +'</tbody></table></div>';
  }catch(e){ B.innerHTML='<div style="color:#B91C1C">تعذّر التحميل: '+esc(e.message||String(e))+'</div>'; }
}
function _hsListRej(list){
  return '<div style="color:#6B7280;margin-bottom:8px">العدد: <b>'+fnum(list.length)+'</b></div><table style="width:100%;border-collapse:collapse;font-size:15px"><thead><tr style="background:#F3F4F6"><th style="padding:6px">الاسم</th><th>السبب</th><th>النوع</th><th>التاريخ</th></tr></thead><tbody>'
    +list.map(r=>'<tr style="border-top:1px solid #F1F5F9"><td style="padding:6px;font-weight:700">'+esc(r.full_name||'—')+'</td><td>'+esc(r.rejection_reason||'')+'</td><td style="text-align:center">'+esc(r.rejection_type||'')+'</td><td style="text-align:center">'+esc(typeof fd==='function'?fd(r.rejection_date):r.rejection_date)+'</td></tr>').join('')+'</tbody></table>';
}
// عودة التطبيق للواجهة بعد منتصف الليل: يتجدد «اليوم» تلقائياً (إن لم يتنقّل المستخدم)
try{ document.addEventListener('visibilitychange',()=>{ if(!document.hidden && _hsAuto && _hsAutoDay && _hsAutoDay!==_hsYmd(new Date()) && G('roleHome')) loadRoleHome(); }); }catch(e){}
