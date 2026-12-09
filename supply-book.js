// ================================================================
// تجهيز بكتاب (قيد فقط) — زر مستقل بشاشة التجهيز.
// يطلب: اسم المريض + المستشفى + عدد القناني، ثم يفتح سطراً لكل قنينة يُختار له نوع التعويض (عوض / بثمن / مجاني (الإدارة) / أخرى).
// لا قناني ولا سحب من الرصيد: كل قنينة = سجل واحد في dispatch_book_records (comp = نوع التعويض) يظهر بالأرشيف والإحصائيات منفصلاً عن التجهيز الطبيعي.
// ================================================================
const SB_TYPES=['عوض','بثمن','مجاني (الإدارة)','أخرى'];
const SB_GROUPS=['A+','A-','B+','B-','AB+','AB-','O+','O-'];
let _sbRows=[], _sbBusy=false;
const sbEsc=s=>(typeof esc==='function'?esc(s):String(s==null?'':s));

function sbEnsure(){
  if(G('supplyBookModal')) return;
  const hosp=[...(G('rc-hosp')?.options||[])].filter(o=>o.value && o.value!=='أخرى').map(o=>o.value);
  const m=document.createElement('div'); m.className='overlay'; m.id='supplyBookModal';
  m.innerHTML=`<style>
    #supplyBookModal input,#supplyBookModal select{font-size:20px;min-height:52px;padding:8px 12px;box-sizing:border-box;width:100%}
    #supplyBookModal .sb-row{display:flex;align-items:center;gap:10px;padding:8px 10px;border:1px solid #E5E7EB;border-radius:10px;margin-bottom:7px;background:#fff}
    #supplyBookModal .sb-row.ok{border-color:#86EFAC;background:#F0FDF4}
    #supplyBookModal .sb-n{font-weight:800;color:#6B7280;width:34px;text-align:center}
    #supplyBookModal .sb-pick{flex:1;justify-content:center;font-size:18px;min-height:52px}
  </style>
  <div class="modal" style="width:min(900px,98vw);max-height:94vh">
    <div class="modal-title"><i class="ti ti-file-text"></i> تجهيز بكتاب — قيد فقط</div>
    <div class="modal-body">
      <div class="fgrid" style="grid-template-columns:repeat(2,minmax(0,1fr))">
        <div class="fgrp"><label>اسم المريض *</label><input type="text" id="sb-pat" placeholder="اسم المريض"></div>
        <div class="fgrp"><label>الفصيلة *</label><select id="sb-grp"><option value="">— اختر —</option>${SB_GROUPS.map(g=>`<option value="${g}">${g}</option>`).join('')}</select></div>
        <div class="fgrp"><label>المستشفى *</label>
          <select id="sb-hosp" onchange="G('sb-hosp-o').style.display=this.value==='أخرى'?'block':'none'"><option value="">— اختر —</option>${hosp.map(h=>`<option value="${sbEsc(h)}">${sbEsc(h)}</option>`).join('')}<option value="أخرى">أخرى</option></select>
          <input type="text" id="sb-hosp-o" placeholder="اكتب اسم المستشفى" style="display:none;margin-top:5px"></div>
        <div class="fgrp"><label>عدد القناني *</label><input type="text" inputmode="numeric" id="sb-cnt" placeholder="مثال: 3" oninput="this.value=normDigits(this.value).replace(/[^0-9]/g,'');sbBuild()"></div>
      </div>
      <div style="margin:10px 0 6px;font-size:13.5px;color:#6B7280">لا تُسحب قناني من الرصيد: يُسجَّل قيداً فقط باسم المستشفى ويظهر بالأرشيف والإحصائيات.</div>
      <div id="sb-rows"></div>
    </div>
    <div class="modal-foot">
      <button class="btn" onclick="G('supplyBookModal').classList.remove('on')"><i class="ti ti-x"></i> إلغاء</button>
      <button class="btn btn-p" id="sb-go" onclick="sbSubmit()"><i class="ti ti-device-floppy"></i> حفظ</button>
    </div></div>`;
  document.body.appendChild(m);
}
function sbOpen(){
  sbEnsure();
  ['sb-pat','sb-hosp-o','sb-cnt'].forEach(i=>G(i).value=''); G('sb-hosp').value=''; G('sb-grp').value=''; G('sb-hosp-o').style.display='none';
  _sbRows=[]; G('sb-rows').innerHTML='';
  G('supplyBookModal').classList.add('on'); setTimeout(()=>G('sb-pat').focus(),50);
}
function sbBuild(){
  const n=Math.min(parseInt(G('sb-cnt').value)||0,500), box=G('sb-rows');
  while(_sbRows.length<n){ _sbRows.push({t:'',o:''}); }
  while(_sbRows.length>n) _sbRows.pop();
  box.innerHTML=_sbRows.map((r,i)=>`<div class="sb-row ${r.t?'ok':''}"><div class="sb-n">${i+1}</div><button class="btn sb-pick" onclick="sbPick(${i})">${r.t?sbEsc(sbLbl(r)):'اختر نوع التعويض للقنينة '+(i+1)}</button></div>`).join('');
}
const sbLbl=r=>r.t==='أخرى'?('أخرى — '+r.o):r.t;
// نافذة منبثقة لاختيار نوع التعويض لقنينة واحدة
function sbPick(i){
  let p=G('sbPickPop'); if(p) p.remove();
  p=document.createElement('div'); p.id='sbPickPop'; p.className='overlay on'; p.style.zIndex=9800;
  p.innerHTML=`<div class="modal" style="width:min(380px,94vw)"><div class="modal-title">نوع التعويض — القنينة ${i+1}</div><div class="modal-body" style="display:flex;flex-direction:column;gap:8px">`
    +SB_TYPES.filter(t=>t!=='أخرى').map(t=>`<button class="btn" style="justify-content:center;font-size:18px;padding:12px" onclick="sbSet(${i},'${t}')">${sbEsc(t)}</button>`).join('')
    +`<button class="btn" style="justify-content:center;font-size:18px;padding:12px" onclick="document.getElementById('sb-oth').style.display='block';document.getElementById('sb-oth').focus()">أخرى</button>`
    +`<input type="text" id="sb-oth" placeholder="اكتب النوع ثم Enter" style="display:none;font-size:18px;padding:10px" onkeydown="if(event.key==='Enter'){event.preventDefault();sbSetOther(${i})}">`
    +`<button class="btn" style="justify-content:center" onclick="G('sbPickPop').remove()">إلغاء</button></div></div>`;
  document.body.appendChild(p);
}
function sbSet(i,t){ _sbRows[i]={t,o:''}; G('sbPickPop')?.remove(); sbBuild(); }
function sbSetOther(i){ const v=(G('sb-oth').value||'').trim(); if(!v){ toast('اكتب النوع','error'); return; } _sbRows[i]={t:'أخرى',o:v}; G('sbPickPop')?.remove(); sbBuild(); }

async function sbSubmit(){
  if(_sbBusy) return;
  const pat=G('sb-pat').value.trim();
  let hosp=G('sb-hosp').value; if(hosp==='أخرى') hosp=G('sb-hosp-o').value.trim();
  const n=parseInt(G('sb-cnt').value)||0;
  if(!pat){ toast('اكتب اسم المريض','error'); G('sb-pat').focus(); return; }
  const grp=G('sb-grp').value; if(!grp){ toast('اختر الفصيلة','error'); G('sb-grp').focus(); return; }
  if(!hosp){ toast('اختر المستشفى','error'); return; }
  if(!(n>0)){ toast('اكتب عدد القناني','error'); G('sb-cnt').focus(); return; }
  const miss=_sbRows.findIndex(r=>!r.t); if(miss>=0){ toast('اختر نوع التعويض للقنينة '+(miss+1),'error'); return; }
  const sum={}; _sbRows.forEach(r=>{ const k=sbLbl(r); sum[k]=(sum[k]||0)+1; });
  if(!(await bbConfirm('تسجيل «تجهيز بكتاب» للمريض «'+pat+'» (فصيلة '+grp+') — '+hosp+':\n'+Object.entries(sum).map(([k,v])=>k+' ← '+v).join('، ')+'\n(قيد فقط، لا يُسحب من الرصيد)؟'))) return;
  _sbBusy=true; load(true);
  const _q0=(typeof bbqEnter==='function')?bbqEnter():null;
  try{
    const today=new Date().toLocaleDateString('en-CA');
    const rows=_sbRows.map(r=>({record_date:today,patient:pat,hospital:hosp,comp:sbLbl(r),blood_group:grp}));
    let{error}=await db.from('dispatch_book_records').insert(rows);
    if(error && /blood_group/i.test(error.message||'')){
      // عمود الفصيلة غير موجود بعد في السيرفر: نحفظ القيد بدونها ونُنبّه (لا يضيع القيد)
      ({error}=await db.from('dispatch_book_records').insert(rows.map(({blood_group,...r})=>({...r,comp:r.comp}))));
      if(!error) toast('⚠️ حُفظ القيد لكن الفصيلة ('+grp+') لم تُحفظ: شغّل سطر SQL إضافة عمود الفصيلة ثم أعد التسجيل','warning',14000);
    }
    if(error) throw new Error(error.message+(/dispatch_book_records|relation|does not exist/i.test(error.message||'')?' — شغّل SQL جدول «التجهيز بكتاب» في Supabase':''));
    try{ await db.from('audit_log').insert({user_id:SES?.user?.id,user_name:UPROF?.full_name,action:'INSERT',table_name:'dispatch_book_records',record_id:null,new_values:{patient:pat,blood_group:grp,hospital:hosp,type:'تجهيز بكتاب',count:n,types:sum}}); }catch(e){}
    toast('✅ سُجّل «تجهيز بكتاب» ('+n+') للمريض '+pat,'success',4500);
    G('supplyBookModal').classList.remove('on');
  }catch(e){ toast('خطأ: '+(e.message||e),'error',9000); }
  finally{ _sbBusy=false; load(false); if(typeof bbqLeave==='function') await bbqLeave(_q0); }
}
