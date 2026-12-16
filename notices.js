const service='https://black-shield-api.123mansoorabdullah.workers.dev/notice-views'
const types=['General','Update','Maintenance','Important']
const esc=v=>String(v??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const fmt=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'short',year:'numeric',hour:'numeric',minute:'2-digit',hour12:true})
const date=n=>Number.isFinite(n)&&n>0&&n<8640000000000000?fmt.format(n)+' PKT':'Time unavailable'
const inputDate=n=>n?new Date(n+18000000).toISOString().slice(0,16):''
const pkt=x=>x?Date.parse(x+':00+05:00'):0
function url(x){if(!x)return '';try{const u=new URL(x);if(u.protocol==='https:'&&!u.username&&!u.password)return u.href}catch{}return ''}
function unpack(id,v){
 if(typeof v?.title!=='string'||typeof v.message!=='string')return
 let d={body:v.message}
 if(v.message.startsWith('BSN1:')){try{d=JSON.parse(v.message.slice(5))}catch{return}}
 if(typeof d?.body!=='string')return
 const time=n=>Number.isSafeInteger(n)&&n>0&&n<253402300799000?n:0
 return {id,title:v.title,body:d.body,type:types.includes(d.type)?d.type:types[0],pin:d.pin===true,start:time(d.start),end:time(d.end),created:time(d.created)||time(v.createdAt),image:url(d.image),link:url(d.link),label:String(d.label||'Open link'),revision:d.rev||'',raw:v}
}
function phase(a,now){return a.end&&now>=a.end?'Expired':a.start>now?'Scheduled':'Live'}
function sortFeed(a,b){return Number(b.pin)-Number(a.pin)||(b.start||b.created)-(a.start||a.created)}
function card(a,now,admin=false,unread=false){
 const state=phase(a,now)
 return '<article class="ncard '+(a.pin?'pinned':'')+'" data-id="'+esc(a.id)+'"><div class="actionsN"><span class="pill '+a.type+'">'+a.type+'</span>'+(a.pin?'<span class="pill">Pinned</span>':'')+(admin?'<span class="pill '+state+'">'+state+'</span>':'')+(unread?'<small class="fresh">● New</small>':'')+'</div><h3>'+esc(a.title)+'</h3><time>'+date(a.start||a.created)+'</time>'+(a.image?'<img loading="lazy" referrerpolicy="no-referrer" src="'+esc(a.image)+'" alt="'+esc(a.title)+'">':'')+'<p>'+esc(a.body)+'</p>'+(a.link?'<a target="_blank" rel="noopener noreferrer" href="'+esc(a.link)+'">'+esc(a.label)+'</a>':'')+(a.end?'<small>Expires · '+date(a.end)+'</small>':'')+(admin?'<div class="actionsN"><button data-act="edit">Edit</button><button data-act="pin">'+(a.pin?'Unpin':'Pin')+'</button><button data-act="delete" class="danger">Delete</button><small data-total>Seen count pending</small></div>':'')+'</article>'
}
async function metric(data,user){
 const headers={'Content-Type':'application/json'}
 if(user)headers.Authorization='Bearer '+await user.getIdToken()
 const r=await fetch(service,{method:'POST',headers,body:JSON.stringify(data),redirect:'error',credentials:'omit',signal:AbortSignal.timeout(12000)})
 if(!r.ok)throw Error('View count unavailable')
 return r.json()
}
function subscribe(api,handler,error){
 const {db,ref,onValue}=api
 let offset=0,items=[],timer,loaded=false
 const now=()=>Date.now()+offset
 function draw(){
 clearTimeout(timer)
 if(!loaded)return
 const n=now()
 handler(items,n)
 const next=items.flatMap(a=>[a.start,a.end]).filter(x=>x>n).sort((a,b)=>a-b)[0]
 if(next)timer=setTimeout(draw,Math.min(2147483647,next-n+50))
 }
 const off=onValue(ref(db,'.info/serverTimeOffset'),s=>{offset=Number(s.val())||0;draw()})
 const stop=onValue(ref(db,'announcements'),s=>{items=[];s.forEach(x=>{const a=unpack(x.key,x.val());if(a)items.push(a)});loaded=true;draw()},()=>{loaded=false;error()})
 document.addEventListener('visibilitychange',draw)
 return {now,close(){stop();off();clearTimeout(timer);document.removeEventListener('visibilitychange',draw)}}
}
export function notices(api){
 const get=id=>document.getElementById(id),bell=get('bsBell'),dialog=get('bsNotifications'),badge=get('bsUnread'),list=get('bsNotificationList'),status=get('bsNotificationStatus')
 let seen=new Set(),live=[],seed='',observer,queued=new Set(),displayed=new Set()
 try{seen=new Set(JSON.parse(localStorage.getItem('bs-announcements-seen')||'[]'));seed=localStorage.getItem('bs-view-id')||crypto.randomUUID();localStorage.setItem('bs-view-id',seed)}catch{}
 const signature=a=>a.id+(a.revision?':'+a.revision:'')
 function update(){
 const n=live.filter(a=>!seen.has(signature(a))).length
 badge.textContent=n>99?'99+':n||''
 bell.setAttribute('aria-label','Notifications, '+n+' unread')
 status.textContent=live.length?(n?n+' unread':'All caught up'):'No active announcements'
 }
 const reactions=[['like','👍','Like'],['love','❤️','Love'],['celebrate','🎉','Celebrate']]
 const sending=new Set()
 const stored=k=>{try{return localStorage.getItem(k)||''}catch{return ''}}
 async function identity(id){
 const hash=await crypto.subtle.digest('SHA-256',new TextEncoder().encode(seed+'|'+id))
 return Array.from(new Uint8Array(hash),x=>x.toString(16).padStart(2,'0')).join('')
 }
 async function record(id,op='seen'){
 const key=(op==='seen'?'bs-counted:':'bs-reach:')+id
 if(!seed||queued.has(key)||stored(key))return
 queued.add(key)
 try{
 const res=await metric({op,id,viewer:await identity(id)})
 if(res.ok)localStorage.setItem(key,'1')
 }catch{}finally{queued.delete(key)}
 }
 function controls(node,note=''){
 const id=node.dataset.id,chosen=stored('bs-reaction:'+id)
 let bar=node.querySelector('.reactN')
 if(!bar){bar=document.createElement('div');bar.className='reactN';node.append(bar)}
 bar.innerHTML=reactions.map(([key,icon,label])=>'<button type="button" aria-label="'+label+'" title="'+label+'" aria-pressed="'+(key===chosen)+'" data-choice="'+key+'" '+(sending.has(id)?'disabled':'')+'>'+icon+'</button>').join('')+'<small role="status">'+esc(note)+'</small>'
 }
 list.onclick=async e=>{
 const b=e.target.closest('[data-choice]');if(!b)return
 const node=b.closest('article'),id=node.dataset.id,k='bs-reaction:'+id
 if(sending.has(id))return
 if(!seed){controls(node,'Enable browser storage to react.');return}
 const choice=stored(k)===b.dataset.choice?'':b.dataset.choice
 sending.add(id);controls(node,'Saving…')
 let msg
 try{
 const res=await metric({op:'reaction',id,viewer:await identity(id),choice})
 if(!res.ok)throw Error()
 localStorage.setItem(k,choice)
 msg=choice?'Saved':'Removed'
 }catch{msg='Could not save. Try again.'}
 await new Promise(resolve=>setTimeout(resolve,1100))
 sending.delete(id)
 for(const item of list.querySelectorAll('article'))if(item.dataset.id===id)controls(item,msg)
 }
 function reach(){
 if(!document.hidden)live.forEach(a=>record(a.id,'reach'))
 }
 window.addEventListener('online',reach)
 function render(){
 observer?.disconnect();displayed.clear()
 list.innerHTML=live.map(a=>card(a,Date.now(),false,!seen.has(signature(a)))).join('')||'<div class="emptyN">New announcements will appear here.</div>'
 if(!dialog.open)return
 observer=new IntersectionObserver(entries=>{
 for(const entry of entries){
 const node=entry.target,id=node.dataset.id
 if(!entry.isIntersecting||entry.intersectionRect.height<35){displayed.delete(node);continue}
 displayed.add(node)
 setTimeout(()=>{
 if(!node.isConnected||!displayed.has(node)||!dialog.open||document.hidden)return
 const a=live.find(x=>x.id===id)
 if(!a)return
 seen.add(signature(a));try{localStorage.setItem('bs-announcements-seen',JSON.stringify([...seen].slice(-1000)))}catch{}
 node.querySelector('.fresh')?.remove();update();record(id)
 },750)
 }
 },{root:dialog,threshold:[0,.05,.25,.5,1]})
 list.querySelectorAll('article').forEach(node=>{controls(node);observer.observe(node)})
 }
 bell.onclick=()=>{dialog.showModal();dialog.scrollTop=0;render()}
 get('bsCloseNotifications').onclick=()=>dialog.close()
 dialog.onclose=()=>{observer?.disconnect();displayed.clear()}
 subscribe(api,(items,n)=>{live=items.filter(a=>phase(a,n)==='Live').sort(sortFeed);reach();update();render()},()=>{live=[];render();badge.textContent='';status.textContent='Notifications unavailable'})
}
export function manage(root,api){
 const {db,ref,push,set,serverTimestamp,user}=api
 root.classList.add('nc','stackN')
 root.innerHTML=`<div class="actionsN"><h2>Announcements</h2><span class="pill">Pakistan time · PKT</span></div>
 <form class="stackN">
 <div class="pair"><label>Type<select name="kind">${types.map(t=>'<option>'+t+'</option>').join('')}</select></label><label class="actionsN"><input type="checkbox" name="pin">Pin to top</label></div>
 <label>Title<input name="headline" required maxlength="120" placeholder="Announcement title"></label>
 <label>Message<textarea name="body" rows="4" maxlength="3000" required placeholder="What should users know?"></textarea></label>
 <div class="pair"><label>Publish at (blank for now)<input type="datetime-local" name="start"></label><label>Expire at (optional)<input type="datetime-local" name="end"></label></div>
 <small>Scheduled messages are filtered in the app. Only enter public information.</small>
 <small>Only title and message are required. You can leave all three fields below blank.</small><label>Image URL (optional)<input type="url" name="image" maxlength="700" placeholder="https://…"></label>
 <div class="pair"><label>Link (optional)<input name="link" type="url" maxlength="700" placeholder="https://…"></label><label>Link text (optional)<input name="label" maxlength="55" placeholder="Open link"></label></div>
 <small data-budget></small><div class="actionsN"><button type="submit" class="publish">Publish now</button><button type="button" data-preview>Preview</button><button type="button" data-cancel hidden>Cancel edit</button></div>
 <div data-sample hidden></div></form>
 <p role="status" class="statusN">Loading announcements…</p>
 <div class="actionsN"><select data-filter aria-label="Filter announcements"><option>All announcements</option><option>Live</option><option>Scheduled</option><option>Expired</option></select><button data-refresh>Refresh counts</button></div>
 <small>Read % = browsers that viewed the notice ÷ browsers that loaded it since tracking began. Seen includes earlier views. Each browser can react once. Updates may take a minute.</small><div class="stackN" data-feed></div>`
 const $=s=>root.querySelector(s),form=$('form'),f=form.elements,feed=$('[data-feed]'),status=$('.statusN'),sample=$('[data-sample]'),filter=$('[data-filter]')
 let rows=[],editing=null,busy=false,closed=false,seq=0,ready=false,counts=new Map()
 const note=x=>{if(!closed)status.textContent=x}
 function pack(a){
 return 'BSN1:'+JSON.stringify({body:a.body,type:a.type,pin:a.pin,start:a.start,end:a.end,image:a.image,link:a.link,label:a.label,created:a.created,rev:a.revision})
 }
 function draft(){
 return {title:f.headline.value.trim(),body:f.body.value.trim(),type:f.kind.value,pin:f.pin.checked,start:pkt(f.start.value),end:pkt(f.end.value),image:url(f.image.value),link:url(f.link.value),label:f.link.value.trim()?(f.label.value.trim()||'Open link'):'',created:editing?.created||0,revision:editing?.revision||''}
 }
 function changed(){
 const a=draft(),left=3000-pack({...a,revision:'1234567890123'}).length
 $('[data-budget]').textContent=left+' characters available including links and settings'
 $('.publish').textContent=editing?'Save changes':a.start>sub.now()?'Schedule':'Publish now'
 sample.hidden=true
 }
 function reset(){editing=null;form.reset();$('[data-cancel]').hidden=true;changed()}
 function validate(a){
 if(!a.title||!a.body)throw Error('Enter a title and message.')
 if((f.link.value&&!a.link)||(f.image.value&&!a.image))throw Error('Only valid HTTPS links are allowed.')
 if(!Number.isFinite(a.start)||!Number.isFinite(a.end)||a.end&&a.end<=Math.max(a.start,sub.now()))throw Error('Expiry must be after publication and in the future.')
 if(!editing&&a.start&&a.start<sub.now()-60000)throw Error('Choose a future publication time or leave it blank.')
 if(pack(a).length>3000)throw Error('Shorten the message or links before saving.')
 }
 function showCounts(){
 feed.querySelectorAll('article').forEach(node=>{const n=counts.get(node.dataset.id);const box=node.querySelector('[data-total]')
 if(!n||typeof n==='string'){box.textContent=n||'Checking views…';return}
 const pct=n.reached?Number((100*n.opened/n.reached).toFixed(1))+'%':'—'
 box.className='totalN'
 box.textContent='Seen '+n.seen+'  ·  Read '+pct+' ('+n.opened+'/'+n.reached+')  ·  👍 '+n.votes.like+'   ❤️ '+n.votes.love+'   🎉 '+n.votes.celebrate})
 }
 async function refresh(){
 const id=++seq,ids=Array.from(feed.querySelectorAll('article'),n=>n.dataset.id)
 for(let i=0;i<ids.length;i+=15){
 const batch=ids.slice(i,i+15)
 try{
 const out=await metric({op:'stats',ids:batch},user)
 if(closed||id!==seq)return
 for(const k of batch)counts.set(k,Number.isSafeInteger(out[k]?.reached)?out[k]:'Count unavailable')
 }catch{if(closed||id!==seq)return;batch.forEach(k=>counts.set(k,'Count unavailable'))}
 showCounts()
 }
 }
 function paint(n){
 const filtered=rows.filter(a=>!filter.selectedIndex||phase(a,n)===filter.value)
 feed.innerHTML=filtered.map(a=>card(a,n,true)).join('')||'<div class="emptyN">No announcements in this view.</div>'
 showCounts();refresh()
 }
 const sub=subscribe(api,(items,n)=>{rows=items.sort(sortFeed);paint(n);if(!ready)note('');ready=true},()=>note('Could not load announcements.'))
 async function write(a,remove=false){
 if(busy||closed)return
 if(!ready){note('Wait for the announcement list to connect.');return}
 const id=a.id||push(ref(db,'announcements')).key
 if(a.id&&rows.find(x=>x.id===id)?.raw.message!==a.raw.message){note('This announcement changed. Reopen it before saving.');return}
 const message=pack(a)
 if(!remove&&message.length>3000){note('Too long. Edit and shorten the message first.');return}
 busy=true;note('Saving…');form.querySelectorAll('input,button,textarea,select').forEach(el=>el.disabled=true)
 try{
 await set(ref(db,'announcements/'+id),remove?null:{title:a.title,message,createdAt:serverTimestamp()})
 if(closed)return
 if(!a.id||editing?.id===id)reset()
 note(remove?'Announcement deleted':phase(a,sub.now())==='Scheduled'?'Scheduled for '+date(a.start):'Announcement saved')
 }catch(e){note('Save failed · '+(e.code||e.message))}
 finally{busy=false;if(!closed)form.querySelectorAll('input,button,textarea,select').forEach(el=>el.disabled=false)}
 }
 form.oninput=changed
 $('[data-preview]').onclick=()=>{try{const a=draft();validate(a);sample.innerHTML=card({...a,created:a.created||sub.now()},sub.now());sample.hidden=false;note('Preview only')}catch(e){note(e.message)}}
 form.onsubmit=e=>{e.preventDefault();try{
 const a=draft()
 if(!editing||['title','body','type','image','link','label','start'].some(k=>editing[k]!==a[k]))a.revision=String(Date.now())
 validate(a);write({...editing,...a})
 }catch(e){note(e.message)}}
 $('[data-cancel]').onclick=()=>{reset();note('')}
 $('[data-refresh]').onclick=refresh;filter.onchange=()=>paint(sub.now())
 feed.onclick=e=>{
 const btn=e.target.closest('[data-act]');if(!btn||busy)return
 const a=rows.find(x=>x.id===btn.closest('article').dataset.id);if(!a)return
 switch(btn.dataset.act){
 case 'delete':if(confirm('Delete “'+a.title+'” for all users?'))write(a,true);break
 case 'pin':write({...a,pin:!a.pin});break
 case 'edit':
 editing=a;f.headline.value=a.title;f.body.value=a.body;f.kind.value=a.type;f.pin.checked=a.pin;f.start.value=inputDate(a.start);f.end.value=inputDate(a.end);f.image.value=a.image;f.link.value=a.link;f.label.value=a.link?a.label:''
 $('[data-cancel]').hidden=false;changed();form.scrollIntoView({block:'start'});f.headline.focus({preventScroll:true});note('Editing announcement')
 }
 }
 changed()
 return ()=>{closed=true;sub.close();root.replaceChildren()}
}
