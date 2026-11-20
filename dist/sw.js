'use strict';
// Scope is the studio origin. The worker handles notification clicks only.
self.addEventListener('notificationclick', event=>{
  event.notification.close();
  const id=event.notification.data?.id;
  if(typeof id!=='string' || !/^(?:[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}|p-[a-z0-9]{1,12}-[a-z0-9]{1,8})$/.test(id))return;
  const url=new URL('/#project/'+encodeURIComponent(id),self.location.origin).href;
  event.waitUntil((async()=>{
    const pages=await self.clients.matchAll({type:'window',includeUncontrolled:true});
    const existing=pages.find(page=>page.url===url);
    if(existing)return existing.focus();
    return self.clients.openWindow(url);
  })());
});
