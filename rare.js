// ================================================================
// RARE BLOOD TYPES
// ================================================================
async function loadRareGrid(){
  const RARE = ['A-','B-','O-','AB-','A+','AB+'];

  // 1. Load inventory stats (in_stock bottles with rare blood types) — this stays bounded to
  // CURRENT stock regardless of how large the historical donor/donation tables ever get.
  let inv=[]; try{ inv=await bbFetchAll(()=>db.from('blood_donations').select('id,blood_type').in('blood_type', RARE).eq('status','in_stock').eq('is_deleted',false)); }catch(e){ toast('تعذر تحميل رصيد الفصائل النادرة: '+e.message,'error'); }

  const invCounts = {};
  RARE.forEach(t=>invCounts[t]=0);
  (inv||[]).forEach(d=>{ if(invCounts[d.blood_type]!==undefined) invCounts[d.blood_type]++; });

  G('rareStats').innerHTML = RARE.map(t=>{
    const n = invCounts[t];
    const cls = n===0?'danger':n<3?'warn':'ok';
    const colors = {ok:'#16A34A',warn:'#D97706',danger:'#DC2626'};
    return `<div class="rs-card" onclick="document.getElementById('rareBGFilter').value='${t}';filterRare()" style="border-color:${n>0?'#EEF2F6':'#FECDD3'}">
      <div class="rs-type" style="color:${colors[cls]}">${t}</div>
      <div class="rs-count" style="color:${colors[cls]};font-weight:600">${n} قنينة</div>
    </div>`;
  }).join('');

  // 2. The donor list itself is NOT pre-loaded here at all — with thousands of donors this
  // would mean pulling most of the table into memory on every visit to this screen, whether
  // anyone actually searches or not. filterRare() below queries on demand instead, scoped to
  // whatever the person actually typed/selected, with a hard limit either way.
  filterRare();
}

const RARE_TYPES = ['A-','B-','O-','AB-','A+','AB+'];

// Shared by filterRare(), exportRarePDF() and exportRareExcel() — the one place that actually
// queries the database, on demand, instead of ever holding the whole donor list in memory.
// Reads straight from donors_with_last_donation (a view that computes each donor's most recent
// donation date server-side — see the SQL that ships with this change), so "آخر تبرع" never
// requires pulling the donations table to the device either.
let _rareTotal=0;
async function _rareFilteredData(forExport,offset){
  const q  = (G('rareSearch')?.value||'').trim();
  const bg = G('rareBGFilter')?.value||'';
  const df = G('rareDateFrom')?.value||'';
  const dt = G('rareDateTo')?.value||'';
  if(!q && !bg && !df && !dt) return [];

  let query = db.from('donors_with_last_donation').select('id,full_name,mobile,address,blood_type,last_donation_date',forExport?undefined:{count:'exact'});
  query = bg ? query.eq('blood_type', bg) : query.in('blood_type', RARE_TYPES);
  if(q){
    const clean = q.replace(/ة/g,'ه');
    query = query.or(`full_name.ilike.*${clean}*,mobile.ilike.*${clean}*,address.ilike.*${clean}*`);
  }
  if(df) query = query.gte('last_donation_date', df);
  if(dt) query = query.lte('last_donation_date', dt);
  // The 200 cap is a SCREEN-display limit only (keeps the interactive list fast/scrollable).
  // An export is a deliberate, one-off action, not a page that reloads constantly — cutting it
  // off at the same 200 would silently drop real donors from a PDF/Excel someone relies on, so
  // exports fetch every matching row instead (paginated in 1000-row pages, no upper bound).
  query = query.order('blood_type').order('full_name');

  let data=[];
  if(forExport){
    let from=0, hasMore=true;
    while(hasMore){
      const{data:page,error}=await query.range(from, from+999);
      if(error){ toast('خطأ: '+error.message,'error'); return []; }
      data=data.concat(page||[]);
      hasMore=(page||[]).length===1000;
      from+=1000;
    }
  } else {
    const o=offset||0;
    const{data:d,error,count} = await query.range(o,o+199);
    if(error){ toast('خطأ: '+error.message,'error'); return []; }
    data=d||[]; _rareTotal=count==null?data.length:count;
  }

  // All donors stay in the staff-facing list — each is just tagged with whether they're
  // currently eligible to donate again (DON_GAP.blood days normally — default 90, set in Settings; 14 days if their last donation
  // ended in a damaged bottle), so staff can see everyone but tell the two apart at a glance.
  // (Damaged-bottle status isn't in this view, so this list defaults every past donation to
  // the normal blood-interval rule — close enough for a contact list; the exact rule is still enforced
  // by checkDonationInterval() at the reception desk itself, which IS status-aware.)
  const today=new Date(); today.setHours(0,0,0,0);
  return data.map(d=>{
    let eligible=true, eligibleDate=null;
    if(d.last_donation_date){
      const last=new Date(d.last_donation_date); last.setHours(0,0,0,0);
      const diffDays=Math.floor((today-last)/86400000);
      const _gapB=(typeof DON_GAP!=='undefined'&&DON_GAP.blood)||90;
      eligible = diffDays>=_gapB;
      if(!eligible){
        const ed=new Date(last); ed.setDate(ed.getDate()+_gapB);
        eligibleDate=_bbYmd(ed);
      }
    }
    return {...d, last_donation: d.last_donation_date, eligible, eligible_date: eligibleDate};
  });
}

let _rareRows=[], _rareTok=0, _rareTimer=null;
function rareDebounce(){ clearTimeout(_rareTimer); _rareTimer=setTimeout(filterRare,400); }
async function rareMore(){
  const b=G('rareMoreBtn'); if(b){ b.disabled=true; b.textContent='جاري التحميل…'; }
  const more=await _rareFilteredData(false,_rareRows.length);
  if(more.length) _rareRows=_rareRows.concat(more);
  filterRare(true);
}
async function filterRare(keep){
  const tok=++_rareTok;
  let filtered;
  if(keep===true){ filtered=_rareRows; }
  else{ filtered=await _rareFilteredData(false,0); if(tok!==_rareTok) return; _rareRows=filtered; }
  const q  = (G('rareSearch')?.value||'').trim();
  const bg = G('rareBGFilter')?.value||'';
  const df = G('rareDateFrom')?.value||'', dt = G('rareDateTo')?.value||'';

  const badge=G('rareCountBadge');
  if(badge) badge.textContent=(keep===true||_rareTotal)?_rareTotal:filtered.length;

  // Highlight active card
  const RARE=['A-','B-','O-','AB-','A+','AB+'];
  document.querySelectorAll('.rs-card').forEach((el,i)=>
    el.classList.toggle('active', bg===RARE[i]));

  // Show list only when user has searched or filtered — before that, no query even runs.
  const hasQuery = q || bg || df || dt;
  if(!hasQuery){
    G('rareList').innerHTML=`<div class="empty" style="padding:24px 0">
      <p style="font-size:17px;color:#94A3B8">ابحث بالاسم أو الهاتف أو اختر فصيلة لعرض النتائج</p>
    </div>`;
    return;
  }

  if(!filtered.length){
    G('rareList').innerHTML='<div class="empty"><p>لا توجد نتائج</p></div>';
    return;
  }

  const bar=`<div id="rareBulkBar" style="display:none;position:sticky;top:0;z-index:5;background:#1a1a1a;color:#fff;padding:10px 14px;border-radius:12px;margin-bottom:10px;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap">
    <span id="rareBulkCount">0 محدد</span>
    <div style="display:flex;gap:6px;flex-wrap:wrap">
      <button class="btn" style="background:#16A34A;color:#fff;border:none;font-size:15px" onclick="openWaQueue('notice')">📱 إعلام بالتسجيل — للمحدد</button>
      <button class="btn" style="background:#0369A1;color:#fff;border:none;font-size:15px" onclick="openWaQueue('invite')">📱 دعوة للتبرع — للمحدد</button>
      <button class="btn" style="background:#374151;color:#fff;border:none;font-size:15px" onclick="document.querySelectorAll('.rare-chk').forEach(c=>c.checked=false);updateRareBulkBar()">إلغاء التحديد</button>
    </div>
  </div>
  ${selAllRow('rare-chk','updateRareBulkBar')}`;

  const _chk=new Set([...document.querySelectorAll('.rare-chk:checked')].map(c=>c.value));
  G('rareList').innerHTML = bar + filtered.map(d=>`
    <div class="rare-row">
      <input type="checkbox" class="rare-chk" value="${esc(d.full_name||'')}" data-name="${esc(d.full_name||'—')}" data-mobile="${esc(normIraqiMobile(d.mobile)||'')}" onchange="updateRareBulkBar()" style="width:18px;height:18px;flex-shrink:0;align-self:flex-start;margin-top:4px">
      <div class="rare-av" style="width:44px;height:44px;font-size:16px">${d.blood_type||'?'}</div>
      <div class="rare-info">
        <div style="display:flex;align-items:center;gap:8px;flex-wrap:wrap">
          <div class="rare-name" style="font-size:18px">${esc(d.full_name||'—')}</div>
          ${d.eligible
            ? `<span style="background:#DCFCE7;color:#166534;font-size:13.5px;font-weight:700;padding:2px 8px;border-radius:20px">✅ يمكنه التبرع الآن</span>`
            : `<span style="background:#FEF3C7;color:#92400E;font-size:13.5px;font-weight:700;padding:2px 8px;border-radius:20px">⏳ يؤهَّل بتاريخ ${fd(d.eligible_date)}</span>`}
        </div>
        <div class="rare-mob" style="font-size:17px;margin-top:3px">${esc(normIraqiMobile(d.mobile)||'—')}</div>
        <div class="rare-addr" style="font-size:15px;margin-top:2px">${esc(d.address||'—')}</div>
        <div class="rare-date" style="font-size:15px;margin-top:2px;color:#757575">آخر تبرع: ${d.last_donation?fd(d.last_donation):'—'}</div>
        ${d.mobile?`<div style="display:flex;gap:6px;margin-top:8px">
          <a href="${waLink(d.mobile, WA_TEMPLATES.notice)}" target="_blank" style="background:#16A34A;color:#fff;border-radius:8px;padding:6px 10px;text-decoration:none;font-size:14px;font-weight:700">📱 إعلام بالتسجيل</a>
          <a href="${waLink(d.mobile, WA_TEMPLATES.invite)}" target="_blank" style="background:#0369A1;color:#fff;border-radius:8px;padding:6px 10px;text-decoration:none;font-size:14px;font-weight:700">📱 دعوة للتبرع</a>
        </div>`:''}
      </div>
    </div>`).join('')
    + `<div style="text-align:center;padding:12px;color:#6B7280;font-size:15px">عرض ${filtered.length} من ${_rareTotal}${filtered.length<_rareTotal?`<br><button class="btn" id="rareMoreBtn" style="margin-top:8px" onclick="rareMore()"><i class="ti ti-chevron-down"></i> عرض المزيد (${Math.min(200,_rareTotal-filtered.length)})</button>`:''}</div>`;
  document.querySelectorAll('.rare-chk').forEach(c=>{ if(_chk.has(c.value)) c.checked=true; });
  updateRareBulkBar();
}

function updateRareBulkBar(){
  syncSelAll('rare-chk');
  const n=document.querySelectorAll('.rare-chk:checked').length;
  const bar=G('rareBulkBar'); if(!bar) return;
  bar.style.display=n?'flex':'none';
  if(n) G('rareBulkCount').textContent=n+' محدد';
}

// WhatsApp has no paid-free "send to everyone at once" option (that needs WhatsApp Business
// API, a separate paid service) — this is the best achievable alternative: a queue that steps
// through the selected donors one by one, each just one tap away from a pre-filled chat, with
// progress tracked so nothing gets missed or repeated.
let _waQueue=[], _waQueueIdx=0, _waQueueTemplate='notice';
function openWaQueue(templateKey){
  const checked=[...document.querySelectorAll('.rare-chk:checked')]
    .map(c=>({name:c.dataset.name, mobile:c.dataset.mobile}))
    .filter(d=>d.mobile);
  if(!checked.length){ toast('يرجى تحديد متبرع واحد على الأقل (وله رقم هاتف)','error'); return; }
  _waQueue=checked; _waQueueIdx=0; _waQueueTemplate=templateKey;
  G('waQueueTotal').textContent=_waQueue.length;
  renderWaQueueStep();
  G('waQueueModal').classList.add('on');
}
function renderWaQueueStep(){
  if(_waQueueIdx>=_waQueue.length){
    G('waQueueBody').innerHTML='<div class="empty"><i class="ti ti-check"></i><p>✅ خلصت القائمة كلها</p></div>';
    G('waQueueOpenBtn').style.display='none';
    return;
  }
  const cur=_waQueue[_waQueueIdx];
  G('waQueuePos').textContent=(_waQueueIdx+1);
  G('waQueueBody').innerHTML=`
    <div style="text-align:center;padding:10px 0">
      <div style="font-size:20px;font-weight:800;color:#1a1a1a">${esc(cur.name)}</div>
      <div style="font-size:17px;color:#757575;margin-top:4px">${esc(cur.mobile)}</div>
    </div>`;
  G('waQueueOpenBtn').style.display='flex';
  G('waQueueOpenBtn').href=waLink(cur.mobile, WA_TEMPLATES[_waQueueTemplate]);
}
function waQueueNext(){
  _waQueueIdx++;
  renderWaQueueStep();
}
function waQueueSkip(){ waQueueNext(); }

async function exportRarePDF(){
  const bg = G('rareBGFilter')?.value||'';
  const filtered = await _rareFilteredData(true);

  if(!filtered.length){ toast('لا توجد بيانات للتصدير','error'); return; }
  toast('⏳ جاري تجهيز القائمة...','warning',3000);

  try{
    const {jsPDF}=window.jspdf;
    const doc=new jsPDF({orientation:'portrait',unit:'pt',format:'a4',compress:true});
    const W=595,H=842,sc=2;
    const cv=document.createElement('canvas');
    cv.width=W*sc; cv.height=H*sc;
    const ctx=cv.getContext('2d');
    ctx.scale(sc,sc);
    ctx.fillStyle='#fff'; ctx.fillRect(0,0,W,H);

    // Header
    ctx.fillStyle='#BE123C'; ctx.fillRect(0,0,W,45);
    ctx.fillStyle='#fff'; ctx.font='bold 14px Arial'; ctx.textAlign='center';
    ctx.fillText('قائمة أصحاب الفصائل النادرة — مصرف الدم الرئيسي واسط',W/2,28);
    ctx.font='10px Arial';
    const bgLabel = bg ? `فصيلة: ${bg}` : 'جميع الفصائل';
    ctx.fillText(`${bgLabel} | المجموع: ${filtered.length} متبرع`,W/2,40);

    // Table header
    let y=60;
    ctx.fillStyle='#F1F5F9'; ctx.fillRect(10,y,W-20,20);
    ctx.fillStyle='#1E293B'; ctx.font='bold 9px Arial'; ctx.textAlign='right';
    [[W-15,'الاسم'],[W-185,'الفصيلة'],[W-240,'رقم الهاتف'],[W-330,'آخر تبرع'],[W-410,'العنوان']].forEach(([x,t])=>ctx.fillText(t,x,y+14));
    y+=22;

    filtered.forEach((d,i)=>{
      if(y>H-30){
        doc.addImage(cv.toDataURL('image/jpeg',0.85),'JPEG',0,0,595,842);
        doc.addPage();
        ctx.fillStyle='#fff'; ctx.fillRect(0,0,W,H);
        y=20;
      }
      ctx.fillStyle=i%2===0?'#fff':'#F8FAFC';
      ctx.fillRect(10,y,W-20,18);
      ctx.fillStyle='#1E293B'; ctx.font='9px Arial'; ctx.textAlign='right';
      ctx.fillText((d.full_name||'—').substring(0,30),W-15,y+13);
      ctx.fillStyle='#BE123C'; ctx.font='bold 9px Arial';
      ctx.fillText(d.blood_type||'—',W-185,y+13);
      ctx.fillStyle='#1E293B'; ctx.font='9px Arial';
      ctx.fillText(d.mobile||'—',W-240,y+13);
      ctx.fillText(d.last_donation?fd(d.last_donation):'—',W-330,y+13);
      ctx.fillText((d.address||'—').substring(0,18),W-410,y+13);
      y+=18;
    });

    doc.addImage(cv.toDataURL('image/jpeg',0.85),'JPEG',0,0,595,842);
    const blob=doc.output('blob');
    const fname=`فصائل_نادرة_${bg||'الكل'}_${bbToday()}.pdf`;
    await shareOrDownloadFile(blob,fname,'application/pdf');
    toast('✅ تم تصدير القائمة','success');
  }catch(e){
    console.error(e);
    toast('خطأ: '+e.message,'error');
  }
}

// Genuine Excel-openable export (no external library needed): an HTML table saved with an
// .xls extension — Excel recognizes and opens this natively, with correct Arabic/RTL text
// (UTF-8 BOM) and real columns (unlike a flat CSV, this keeps header styling too).
async function exportRareExcel(){
  const filtered = await _rareFilteredData(true);
  if(!filtered.length){ toast('لا توجد بيانات للتصدير','error'); return; }

  const rows = filtered.map(d=>`<tr>
    <td>${esc(d.full_name||'—')}</td>
    <td>${esc(d.blood_type||'—')}</td>
    <td>${esc(normIraqiMobile(d.mobile)||'—')}</td>
    <td>${esc(d.address||'—')}</td>
    <td>${d.last_donation?fd(d.last_donation):'—'}</td>
    <td>${d.eligible?'يمكنه التبرع الآن':'بانتظار الأهلية'}</td>
  </tr>`).join('');

  const html = `<html dir="rtl"><head><meta charset="UTF-8"></head><body>
    <table border="1">
      <tr style="background:#BE123C;color:#fff;font-weight:bold">
        <th>الاسم</th><th>الفصيلة</th><th>الهاتف</th><th>العنوان</th><th>آخر تبرع</th><th>الحالة</th>
      </tr>
      ${rows}
    </table>
  </body></html>`;

  const blob = new Blob(['\uFEFF'+html], {type:'application/vnd.ms-excel;charset=utf-8'});
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = `الفصائل_النادرة_${bbToday()}.xls`;
  a.click();
  toast('✅ تم تصدير '+filtered.length+' سجل لإكسل','success',3500);
}

