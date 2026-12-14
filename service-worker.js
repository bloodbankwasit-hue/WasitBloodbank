// مصرف الدم الرئيسي — واسط | Service Worker v4
const CACHE = 'bloodbank-wasit-v294';

const CRITICAL = [
  './',
  './index.html'
];

const CDN_LIBS = [
  'https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2.39.0/dist/umd/supabase.js',
  'https://cdnjs.cloudflare.com/ajax/libs/jspdf/2.5.1/jspdf.umd.min.js',
  'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.5/dist/JsBarcode.all.min.js',
  'https://cdn.jsdelivr.net/npm/jsbarcode@3.11.6/dist/JsBarcode.all.min.js'
];
const CDN_HOSTS = /^https:\/\/(cdn\.jsdelivr\.net|cdnjs\.cloudflare\.com|fonts\.googleapis\.com|fonts\.gstatic\.com)\//;

const OPTIONAL = [
  './icon.png',
  './manifest.json',
  // Lazy-loaded section scripts - pre-cached so every section works offline even if it
  // was never opened while online. A failed file is skipped without breaking install.
  './audit.js',
  './backup.js',
  './barcode.js',
  './campaigns.js',
  './classification.js',
  './dashboard.js',
  './damaged-store.js',
  './donors.js',
  './draw.js',
  './home-stats.js',
  './infected-rejected.js',
  './export-engine.js',
  './lab-shared.js',
  './reagents.js',
  './import-legacy.js',
  './perf.js',
  './store.js',
  './rare.js',
  './temp-reject.js',
  './receipt-template.js','./label-template.js','./collection-template.js','./collection-form.js','./forms-view.js','./view-only.js','./backup-auto.js','./supply-hand.js','./supply-hosp.js','./supply-return.js','./supply-book.js','./undo-work.js','./opening-stock.js','./hospitals.js','./mirror.js','./supply-arch.js','./section-stats.js','./tabler/tabler-icons.min.css','./tabler/fonts/tabler-icons.woff2','./tabler/fonts/tabler-icons.woff',
  './reception.js',
  './search.js',
  './sequences.js',
  './settings.js',
  './stats.js',
  './trima.js',
  './users.js',
  './virology.js'
];

self.addEventListener('install', e=>{
  e.waitUntil(
    caches.open(CACHE).then(async cache=>{
      await Promise.all(CRITICAL.map(u=>
        cache.add(new Request(u, {cache:'reload'}))
      ));
      // خط الأيقونات وملف CSS الخاص به ثابتان (نسخة محددة): نعيد استعمالهما من الكاش القديم بدل تنزيلهما مع كل تحديث
      const reuse=async u=>{ const r=await caches.match(u,{ignoreSearch:true}); if(r){ await cache.put(u,r.clone()); return true; } return false; };
      // مكتبات الإنترنت (supabase, jsPDF, JsBarcode, الخط): تُحفظ للتشغيل بدون إنترنت. الرد المعتم (no-cors) يكفي لوسوم script.
      await Promise.all(CDN_LIBS.map(u=>
        fetch(new Request(u,{mode:'no-cors'})).then(r=>cache.put(u,r)).catch(()=>console.log('CDN skipped:',u))
      ));
      await Promise.all(OPTIONAL.map(u=>
        ((u.indexOf('/tabler/')>=0) ? reuse(u).then(ok=>ok||cache.add(new Request(u,{cache:'reload'}))) : cache.add(new Request(u, {cache:'reload'})))
          .catch(()=>console.log('Optional skipped:', u))
      ));
    })
  );
  self.skipWaiting();
});

self.addEventListener('activate', e=>{
  e.waitUntil(
    caches.open(CACHE).then(async newCache=>{
      const valid = await newCache.match('./index.html');
      if(valid){
        const keys = await caches.keys();
        await Promise.all(keys.filter(k=>k!==CACHE).map(k=>caches.delete(k)));
      }
    })
  );
  self.clients.claim();
});

self.addEventListener('fetch', e=>{
  const url = e.request.url;

  // Supabase: always from network
  if(url.includes('supabase.co') || url.includes('supabase.io')) return;

  // Non-GET: pass through
  if(e.request.method !== 'GET') return;

  // خط الأيقونات (Tabler): ثابت لا يتغير → الكاش أولاً. (كان يُجلب من الشبكة كل مرة، وعلى شبكة بطيئة تظهر الأيقونات مربعات □ حتى يكتمل تنزيله)
  if(/\/tabler\/(fonts\/|tabler-icons\.min\.css)/.test(url)){
    e.respondWith(caches.match(e.request,{ignoreSearch:true}).then(c=> c || fetch(e.request).then(res=>{
      if(res.ok){ const cl=res.clone(); caches.open(CACHE).then(x=>x.put(e.request,cl)); }
      return res;
    })));
    return;
  }

  // مكتبات/خطوط CDN: الكاش أولاً (نسخ ثابتة محددة الإصدار) وتُخزَّن حتى لو كانت opaque
  if(CDN_HOSTS.test(url)){
    e.respondWith(caches.match(e.request).then(c=> c || fetch(e.request).then(res=>{
      if(res && (res.ok || res.type==='opaque')){ const cl=res.clone(); caches.open(CACHE).then(x=>x.put(e.request,cl)); }
      return res;
    }).catch(()=>new Response('',{status:504,statusText:'Offline'}))));
    return;
  }

  // Network-first: whenever the device is online, ALWAYS fetch the current file and refresh
  // the cache with it — never blindly serve whatever happened to be cached before. The cache
  // is only a fallback for when the network genuinely fails (offline use), never the default.
  e.respondWith(
    fetch(e.request).then(res=>{
      if(res.ok){
        const clone = res.clone();
        caches.open(CACHE).then(c=>c.put(e.request, clone));
      }
      return res;
    }).catch(async ()=>{
      const cached = await caches.match(e.request);
      if(cached) return cached;
      if(e.request.mode === 'navigate'){
        const fallback = await caches.match('./index.html');
        if(fallback) return fallback;
      }
      return new Response('', {status:504, statusText:'Offline'});
    })
  );
});
