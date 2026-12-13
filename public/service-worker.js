/* Operational offline screen only. Never cache account/API pages or clinical data. */
const CACHE='bookwell-public-offline-v2';
const FILES=new Map([['/offline.html','text/html'],['/app/brand/favicon.svg','image/svg+xml']]);
self.addEventListener('install',event=>event.waitUntil((async()=>{
 const cache=await caches.open(CACHE);
 for(const[path,type]of FILES){
  const response=await fetch(new Request(path,{credentials:'omit',cache:'no-store'}));
  if(!response.ok||!response.headers.get('content-type')?.includes(type))throw Error('offline_asset_unavailable');
  if(path==='/offline.html'&&!(await response.clone().text()).includes('data-bookwell-public-offline="1"'))throw Error('offline_screen_invalid');
  // Pages may canonicalize .html through a redirect. A redirected cached response
  // cannot satisfy a navigation whose redirect mode is manual; store a clean public copy.
  await cache.put(path,new Response(await response.arrayBuffer(),{status:response.status,statusText:response.statusText,headers:response.headers}));
 }
})()));
self.addEventListener('activate',event=>event.waitUntil((async()=>{
 for(const name of await caches.keys())if(name.startsWith('bookwell-public-offline-')&&name!==CACHE)await caches.delete(name);
 await self.clients.claim();
})()));
self.addEventListener('fetch',event=>{
 const request=event.request,url=new URL(request.url);
 if(request.method!=='GET'||url.origin!==self.location.origin)return;
 if(request.mode==='navigate'){
  event.respondWith(fetch(request).catch(async()=>{
   const cached=await caches.match('/offline.html',{cacheName:CACHE});
   return cached||new Response('Bookwell needs an internet connection.',{status:503,headers:{'Content-Type':'text/plain','Cache-Control':'no-store'}});
  }));
 }else if(!url.search&&FILES.has(url.pathname)){
  event.respondWith((async()=>await caches.match(url.pathname,{cacheName:CACHE})||fetch(request))());
 }
});

// Push content is a fixed generic message. Provider payloads never supply destination URLs.
self.addEventListener('push',event=>event.waitUntil((async()=>{
 const english='You have an update in Bookwell. Open the app to view details.';
 const arabic='لديك تحديث في Bookwell. افتح التطبيق للاطلاع على التفاصيل.';
 let body=english;
 try{if(event.data&&event.data.text().length<=2048){const value=event.data.json();if(value.body===arabic)body=arabic;}}catch{}
 await self.registration.showNotification('Bookwell',{body,icon:'/app/brand/icon-192.png',badge:'/app/brand/icon-192.png',tag:'bookwell-update',data:{screen:'notifications'}});
})()));
self.addEventListener('notificationclick',event=>{
 event.notification.close();event.waitUntil((async()=>{
  const target=new URL('/app/#notifications',self.location.origin).href;
  const windows=await self.clients.matchAll({type:'window',includeUncontrolled:true});
  for(const client of windows){const url=new URL(client.url);if(url.origin===self.location.origin){const navigated=await client.navigate(target);await(navigated??client).focus();return;}}
  await self.clients.openWindow(target);
 })());
});

// Explicit push opt-in may activate this compatible, network-only worker without reloading forms.
self.addEventListener('message',event=>{
 if(event.origin!==self.location.origin)return;
 if(event.data?.type==='bookwell-push-capability')event.ports?.[0]?.postMessage({type:'bookwell-push-capability',version:1});
 if(event.data?.type==='bookwell-activate-for-push')event.waitUntil(self.skipWaiting());
});
