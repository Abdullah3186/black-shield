const endpoint='https://black-shield-api.123mansoorabdullah.workers.dev/support-v1/'
const version='5.0.49'
const read=k=>{try{return localStorage.getItem(k)||''}catch{return ''}}
function save(k,v){try{localStorage.setItem(k,String(v))}catch{}}
const refNumber=c=>'BS-'+c.id
function device(){
 const a=navigator.userAgent
 const browser=/Edg|EdgiOS/.test(a)?'Edge':/OPR/.test(a)?'Opera':/Firefox|FxiOS/.test(a)?'Firefox':/Chrome|CriOS/.test(a)?'Chrome':/Safari/.test(a)?'Safari':'Other browser'
 return (/iPad|Tablet/.test(a)||navigator.platform==='MacIntel'&&navigator.maxTouchPoints>1?'Tablet':/Mobi|Android|iPhone/.test(a)?'Mobile':'Desktop')+' · '+browser+' · v'+version
}
function duration(c){
 const first=c.messages.find(m=>m.staff&&m.ts)
 if(!first||!c.messages[0].ts)return 'Awaiting first reply'
 const sec=Math.max(0,Math.floor((first.ts-c.messages[0].ts)/1000))
 return 'First reply · '+(sec<60?sec+' sec':sec<3600?Math.floor(sec/60)+' min':Math.floor(sec/3600)+'h '+Math.floor(sec%3600/60)+'m')
}
async function call(user,c,op,data,id){
 if(!user)throw Error('Sign in again to connect.')
 const token=await user.getIdToken()
 const params=new URLSearchParams(c?{owner:c.owner,ticket:c.id}:{})
 if(id)params.set('id',id)
 const r=await fetch(endpoint+op+'?'+params,{method:'POST',redirect:'error',credentials:'omit',cache:'no-store',headers:{Authorization:'Bearer '+token,'Content-Type':op==='upload'?'image/jpeg':'application/json'},body:op==='upload'?data:JSON.stringify(data),signal:AbortSignal.timeout(op==='state'?8500:25000)})
 if(!r.ok&&op==='state')throw Object.assign(Error('Status check failed.'),{status:r.status})
 if(!r.ok)throw Error(r.status===404?'Screenshot unavailable or expired. Try again shortly.':r.status===429?'Too many requests. Please wait a moment.':'Support service unavailable. Please retry.')
 return op==='image'?r.blob():r.json()
}
async function photo(file){
 if(!['image/png','image/jpeg','image/webp'].includes(file.type)||file.size>10485760)throw Error('Choose a JPG, PNG or WebP up to 10 MB.')
 let img
 try{img=await createImageBitmap(file)}catch{throw Error('Cannot read this image. Try a different screenshot.')}
 try{
 const canvas=document.createElement('canvas'),ctx=canvas.getContext('2d')
 for(const max of [1900,1450,1100]){
 const scale=Math.min(1,max/Math.max(img.width,img.height))
 canvas.width=Math.max(1,Math.round(img.width*scale));canvas.height=Math.max(1,Math.round(img.height*scale))
 ctx.fillStyle='#fff';ctx.fillRect(0,0,canvas.width,canvas.height);ctx.drawImage(img,0,0,canvas.width,canvas.height)
 const blob=await new Promise(done=>canvas.toBlob(done,'image/jpeg',.86))
 if(blob&&blob.size<=1100000)return blob
 }
 throw Error('Crop the screenshot and try again.')
 }finally{img.close()}
}
function attachment(form){
 const part=document.createElement('details')
 part.className='attach';part.innerHTML='<summary>＋ Attach screenshot</summary><small>Remove private information first. Visible to you and support for 30 days. JPG, PNG or WebP up to 10 MB.</small><input type="file" name="shot" accept="image/png,image/jpeg,image/webp"><button type="button">Remove</button>'
 part.querySelector('button').onclick=()=>{part.querySelector('input').value='';part.open=false}
 form.elements.body.closest('label')?.after(part)
 if(!part.isConnected)form.elements.body.after(part)
}
async function showPhoto(b,user,c){
 const id=b.dataset.photo
 b.disabled=true;b.textContent='Opening…'
 try{
 const blob=await call(user,c,'image',{},id),url=URL.createObjectURL(blob)
 if(!b.isConnected){URL.revokeObjectURL(url);return}
 const modal=document.createElement('dialog')
 modal.className='supportPhoto';modal.innerHTML='<button>Close</button><img alt="Support screenshot">'
 modal.querySelector('img').src=url;modal.querySelector('button').onclick=()=>modal.close()
 modal.onclose=()=>{URL.revokeObjectURL(url);modal.remove()}
 document.body.append(modal);modal.showModal();b.textContent='View screenshot'
 }catch(e){b.textContent=e.message}finally{b.disabled=false}
}
const replyTemplates=['Thanks for reporting this. We’re looking into it.','Could you share a screenshot with sensitive details hidden?','Which steps reproduce the issue?','Please refresh the app and try again. Does the issue persist?','We’ve released a fix. Please let us know if you need further help.']
function localKey(c,admin){return 'bs-support-read-v2:'+Number(admin)+':'+c.key}
function unread(c,admin){return c.messages.filter(m=>m.staff!==admin&&m.ts>Number(read(localKey(c,admin)))).length}
function incoming(c,admin){return Math.max(0,...c.messages.filter(m=>m.staff!==admin).map(m=>m.ts))}
function soundController(btn){
 let ctx,on=false
 const beep=()=>{if(!on||!ctx)return
 try{const osc=ctx.createOscillator(),gain=ctx.createGain();osc.connect(gain);gain.connect(ctx.destination);osc.frequency.value=740;gain.gain.setValueAtTime(.07,ctx.currentTime);gain.gain.exponentialRampToValueAtTime(.001,ctx.currentTime+.24);osc.start();osc.stop(ctx.currentTime+.25)}catch{}}
 btn.onclick=async()=>{try{if(!ctx)ctx=new AudioContext();await ctx.resume();on=!on;btn.textContent=on?'Sound on':'Sound off';btn.setAttribute('aria-pressed',String(on));beep()}catch{btn.textContent='Sound unavailable'}}
 return beep
}
// Keep the existing request/response fields and Firebase owner boundaries.
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true})
const clock=ms=>Number.isFinite(ms)&&ms>0&&ms<8640000000000000?stamp.format(ms)+' PKT':'Time unavailable'
const html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const opts=(a,v)=>a.map(x=>'<option '+(x===v?'selected':'')+'>'+html(x)+'</option>').join('')
const states=['Open','In Progress','Resolved'],levels=['Low','Medium','High','Critical']
const keyOK=k=>typeof k==='string'&&/^[-_A-Za-z0-9]{20}$/.test(k)
function unpack(value,tag){
 if(typeof value==='string'&&value.startsWith(tag))try{return JSON.parse(value.slice(tag.length))}catch{}
}
function request(raw){
 const d=unpack(raw,'BSQ1:')
 return Array.isArray(d)&&typeof d[0]==='string'&&d[0].length<=60&&(!d[1]||keyOK(d[1]))&&typeof d[2]==='string'?d:['','',String(raw||'')]
}
function replies(r){
 if(!r?.reply)return []
 const data=unpack(r.reply,'BSA1:')
 const list=Array.isArray(data)&&data.every(v=>Array.isArray(v)&&typeof v[0]==='string'&&(v[1]===null||Number.isFinite(v[1])))?data:[[r.reply,null]]
 return list.map(([body,time,image])=>[body,time??r.updatedAt??0,image||null])
}
function conversations(snapshot,uid){
 const all=[]
 function visit(owner,snap){
 const threads=new Map()
 snap.forEach(t=>{
 const v=t.val();if(!v?.request)return
 const q=v.request,[name,parent,body,extra]=request(q.message),id=parent&&snap.child(parent).child('request').exists()?parent:t.key
 if(!threads.has(id))threads.set(id,{id,owner,messages:[],key:owner+'/'+id,name:'',subject:'',category:'',updated:0,lastUser:0,status:'Open',priority:'Medium'})
 const c=threads.get(id),ts=Number(q.createdAt)||0
 if(id===t.key){c.subject=q.subject;c.category=q.category}
 if(name&&!c.name)c.name=name
 if(typeof extra?.device==='string')c.device=extra.device.slice(0,90)
 c.messages.push({body,ts,staff:false,name,photo:extra?.photo})
 if(ts>=c.lastUser){c.lastUser=ts;c.target=t.key}
 const r=v.response
 if(r){
 if(r.updatedAt>=c.updated){c.updated=r.updatedAt;c.status=r.status;c.priority=r.priority}
 for(const [body,ts,image] of replies(r))if(body)c.messages.push({body,ts,staff:true,photo:image})
 }
 })
 for(const c of threads.values()){
 c.messages.sort((a,b)=>a.ts-b.ts)
 c.last=c.messages.at(-1)
 if(c.lastUser>c.updated)c.status='Open'
 c.name=c.name||'User · '+owner.slice(-8)
 all.push(c)
 }
 }
 if(uid)visit(uid,snapshot);else snapshot.forEach(o=>{visit(o.key,o)})
 return all.sort((a,b)=>b.last.ts-a.last.ts)
}
export function inbox(root,statusEl,{db,ref,push,set,runTransaction,serverTimestamp,uid,user}){
 const admin=!uid,base='supportTickets/'
 let data=[],selected='',newCase=false,loaded=false,pending=false
 const drafts=new Map()
 root.className='bs'
 root.innerHTML=`<div class="line apart"><span class="muted" data-count></span><span class="badge" data-online>Checking availability…</span><button data-sound aria-pressed="false">Sound off</button><small>Pakistan time · PKT</small></div><div class="box"><div class="side"><div class="tools"><div class="line apart"><h3>Tickets</h3>${admin?'':'<button class="primary" data-new>＋ New ticket</button>'}</div><input type="search" aria-label="Search tickets" placeholder="Search tickets" data-search><select aria-label="Filter tickets" data-filter>${opts(['All statuses',...states])}</select></div><div class="list"></div></div><div class="thread"></div></div>`
 const el=s=>root.querySelector(s),box=el('.box'),thread=el('.thread')
 const report=m=>{if(root.contains(box))statusEl.textContent=m}
 const beep=soundController(el('[data-sound]'))
 const current=()=>!newCase&&data.find(c=>c.key===selected)
 const open=()=>current()&&el('.messages')?.getClientRects().length&&!document.hidden
 let stopped=false,inFlight=false,lastTyped=0,lastPoll=0,lastSync=0,timer,readTimer
 const reads=new Map()
 function conf(c){
 return admin?'User':'Support'
 }
 function drawLive(c,state){
 const availability=el('[data-online]')
 availability.textContent=state?(admin&&!c?'Support online':conf(c)+(state.online?' online':' offline')):'Status unavailable'
 availability.classList.toggle('here',!!state&&(state.online||admin&&!c))
 if(!c||!el('[data-typing]'))return
 el('[data-typing]').textContent=state?.typing?(admin?'User is typing…':'Support is typing…'):''
 if(!state)return
 el('.messages').querySelectorAll('[data-tick]').forEach(b=>{
 const seen=state.seen>=Number(b.dataset.tick)&&Number(b.dataset.tick)>0
 b.textContent=seen?'✓✓ Seen':'✓ Sent';b.classList.toggle('read',seen)
 })
 const rating=el('[data-ratings]')
 if(c.status==='Resolved'&&rating){
 rating.hidden=false
 if(admin)rating.textContent=state.rating?'User rating · '+state.rating+'/5':'Not rated yet'
 else rating.querySelectorAll('button').forEach(b=>{b.classList.toggle('gold',+b.value<=state.rating);b.setAttribute('aria-pressed',String(+b.value===state.rating))})
 }
 }
 function schedule(ms=4000){clearTimeout(timer);if(!stopped)timer=setTimeout(()=>poll(),ms)}
 async function poll(){
 if(stopped||!root.contains(box))return
 if(document.hidden){schedule(6500);return}
 if(inFlight||Date.now()-lastPoll<2450){schedule(2500);return}
 const c=open()?current():null
 const seen=c?(reads.get(c.key)||0):0
 lastPoll=Date.now();inFlight=true
 try{
 const info=await call(user,c,'state',{staff:admin,seen,typing:!!c&&Date.now()-lastTyped<4200})
 if(stopped||!root.contains(box))return
 if(c?.key===(open()?current():null)?.key){drawLive(c,info);lastSync=Date.now()}
 }catch(e){if(!stopped&&root.contains(box)&&Date.now()-lastSync>8500){
 drawLive(c,null)
 el('[data-online]').textContent+=' · '+(e.status|| (e.name==='TypeError'?'network':e.name==='TimeoutError'?'timeout':'session'))
 }}
 finally{inFlight=false;schedule(4000)}
 }
 function checkVisible(){
 clearTimeout(readTimer)
 const c=current()
 if(!c||!open())return
 readTimer=setTimeout(()=>{
 if(stopped||current()?.key!==c.key||!open())return
 const log=el('.messages'),bounds=log.getBoundingClientRect()
 let seen=0
 for(const b of log.querySelectorAll('[data-incoming]')){
 const rect=b.getBoundingClientRect()
 if(rect.top>=bounds.top-2&&rect.bottom<=bounds.bottom+2&&rect.top>=0&&rect.bottom<=innerHeight)seen=Math.max(seen,+b.dataset.incoming)
 }
 if(!seen||seen<=(reads.get(c.key)||0))return
 reads.set(c.key,seen)
 const k=localKey(c,admin)
 if(seen>Number(read(k))){save(k,seen);list()}
 schedule(100)
 },500)
 }
 function visibility(){checkVisible();schedule(50)}
 document.addEventListener('visibilitychange',visibility)
 window.addEventListener('scroll',checkVisible,{passive:true})
 window.addEventListener('resize',checkVisible)
 function dispose(){
 stopped=true;clearTimeout(timer);clearTimeout(readTimer)
 document.removeEventListener('visibilitychange',visibility);window.removeEventListener('scroll',checkVisible);window.removeEventListener('resize',checkVisible)
 document.querySelectorAll('dialog.supportPhoto').forEach(d=>d.close())
 }
 function enhancements(c,form){
 lastTyped=0;attachment(form)
 const field=form.elements.body
 field.addEventListener('input',()=>{if(Date.now()-lastTyped>2500)schedule(80);lastTyped=field.value.trim()?Date.now():0})
 if(admin){
 const quick=document.createElement('select');quick.setAttribute('aria-label','Quick replies')
 quick.innerHTML='<option value="">Quick replies</option>'+opts(replyTemplates)
 quick.onchange=()=>{if(quick.value){field.value+=(field.value?' ':'')+quick.value;quick.value='';field.dispatchEvent(new Event('input'));field.focus()}}
 field.before(quick)
 }
 const log=el('.messages');log.onscroll=checkVisible
 log.onclick=e=>{const b=e.target.closest('[data-photo]');if(b)showPhoto(b,user,c)}
 const stars=el('[data-ratings]')
 if(!admin){
 stars.innerHTML='<span>Rate support</span>'+[1,2,3,4,5].map(x=>'<button type="button" aria-label="'+x+' stars" value="'+x+'">★</button>').join('')
 stars.onclick=async e=>{
 if(e.target.tagName!=='BUTTON'||stars.dataset.busy)return
 stars.dataset.busy='1'
 try{const info=await call(user,c,'state',{staff:false,rating:Number(e.target.value)});if(current()?.key===c.key&&stars.isConnected){drawLive(current(),info);report('Rating saved · '+info.rating+'/5')}}
 catch{report('Could not save rating. Please retry.')}finally{delete stars.dataset.busy}
 }
 el('[data-reopen]').onclick=()=>{if(!field.value.trim())field.value='Please reopen this ticket. My issue is still unresolved.';form.requestSubmit()}
 }
 schedule(150)
 }

 function show(id){
 lastTyped=0;
 if(pending)return
 selected=id;newCase=!id;box.classList.add('detail');render(true)
 }
 function back(){lastTyped=0;box.classList.remove('detail');newCase=false;selected=data[0]?.key||'';render(true)}
 function list(){
 const n=data.reduce((sum,c)=>sum+unread(c,admin),0)
 const jump=admin&&document.getElementById('inboxJump')
 if(jump){jump.hidden=!n;jump.textContent=n+' unread support messages'}
 const total=el('[data-count]')
 if(!total)return
 const q=el('[data-search]').value.trim().toLowerCase(),s=el('[data-filter]').value
 el('[data-count]').textContent=data.filter(c=>c.status!=='Resolved').length+' pending · '+data.length+' total';if(n){const badge=document.createElement('span');badge.className='unread';badge.textContent=n+' unread';total.append(badge)}
 const items=data.filter(c=>(s==='All statuses'||c.status===s)&&[c.name,c.subject,c.category,refNumber(c),c.owner].join(' ').toLowerCase().includes(q))
 el('.list').innerHTML=items.map((c,i)=>`<button data-i="${i}" class="item ${selected===c.key?'chosen':''}"><span class="line apart"><span class="name cut flex">${html(admin?c.name:c.category)}</span><span class="badge ${c.status==='Resolved'?'done':c.status==='Open'?'':'doing'}">${html(c.status)}</span></span><span class="cut">${unread(c,admin)?'<span class="unread">'+unread(c,admin)+'</span> ':''}${html(c.subject)}</span><span class="cut sub">${html(c.last.body)}</span><time>${clock(c.last.ts)}</time></button>`).join('')||'<div class="blank">No tickets found</div>'
 el('.list').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>show(items[i].key))
 }
 const backBtn='<button type="button" class="back">All tickets</button>'
 function nameField(){return '<label>Your name<input name="sender" autocomplete="name" maxlength="60" required placeholder="Full name"></label>'}
 function remember(){try{return localStorage.getItem('bs-support-name')||''}catch{return ''}}
 function newForm(){
 thread.innerHTML=`<form class="case">${backBtn}<h3>New support ticket</h3>${nameField()}<label>Category<select name="category">${opts(["General Support","Bug Report","Calculation Issue","TGS Model Issue","Account & Broker Connection","MT5 Request","cTrader Request","Feature Request","Feedback & Suggestions","Other"])}</select></label><label>Subject<input name="subject" maxlength="120" required placeholder="What happened?"></label><label>Message<textarea name="body" rows="5" maxlength="1350" required placeholder="Describe the issue and how to reproduce it"></textarea></label><small>Your name is visible to support. Tickets are linked to this browser. Your device type, browser and Black Shield version are included. Never send passwords, API keys or trading credentials.</small><span class="error" role="alert"></span><button class="primary">Submit ticket</button></form>`
 el('.back').onclick=back
 const form=el('.case');attachment(form);form.elements.sender.value=remember()
 form.onsubmit=e=>{e.preventDefault();submit(form,null)}
 }
 function render(force=false){
 list()
 if(newCase){if(force)newForm();return}
 const c=data.find(x=>x.key===selected)
 if(!c){thread.innerHTML='<div class="blank">Select a ticket to view the conversation.</div>';return}
 if(force||!el('.messages')){
 thread.innerHTML=`<div class="head">${backBtn}<div class="line"><span class="avatar"></span><div class="flex"><h3 class="subject"></h3><div class="sub identity"></div></div></div><div class="muted meta"></div><small data-response></small><div class="ratings" data-ratings hidden></div>${admin?'':'<button data-reopen hidden>Reopen ticket</button>'}${admin?`<div class="saveRow"><label>Status<select data-state></select></label><label>Priority<select data-priority></select></label><button data-save>Save changes</button></div>`:''}</div><div class="messages" role="log" aria-label="Conversation"></div><div class="typing" aria-live="polite" data-typing></div><form class="send">${!admin&&!c.messages.some(m=>m.name)?nameField():''}<textarea rows="2" maxlength="1350" name="body" required aria-label="Reply" placeholder="Write a reply…"></textarea><div class="line apart"><small>Ctrl + Enter to send</small><button class="primary">Send reply</button></div><span class="error" role="alert"></span></form>`
 el('.back').onclick=back
 const form=el('.send'),input=form.elements.body
 if(form.elements.sender)form.elements.sender.value=remember()
 input.value=drafts.get(c.key)||''
 input.oninput=()=>drafts.set(c.key,input.value)
 input.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();form.requestSubmit()}}
 form.onsubmit=e=>{e.preventDefault();submit(form,selected)}
 enhancements(c,form);if(admin)el('[data-save]').onclick=()=>submit(form,selected,true)
 }
 el('.subject').textContent=c.subject
 el('.avatar').textContent=(admin?c.name:'BS').slice(0,2).toUpperCase()
 el('.identity').textContent=(admin?c.name+' · ID '+c.owner.slice(-8):'Black Shield Support')+' · '+refNumber(c)
 el('[data-response]').textContent=duration(c)+(admin&&c.device?' · '+c.device:'')
 el('[data-ratings]').hidden=c.status!=='Resolved'
 if(!admin)el('[data-reopen]').hidden=c.status!=='Resolved'
 el('.meta').textContent=c.category+' · '+c.status+' · '+c.priority+' priority · Created '+clock(c.messages[0].ts)
 if(admin&&(force||thread.dataset.lastStatus!==c.status||thread.dataset.lastPriority!==c.priority)){thread.dataset.lastStatus=c.status;thread.dataset.lastPriority=c.priority;el('[data-state]').innerHTML=opts(states,c.status);el('[data-priority]').innerHTML=opts(levels,c.priority)}
 const log=el('.messages'),bottom=log.scrollHeight-log.scrollTop-log.clientHeight<50
 log.innerHTML=c.messages.map(m=>`<div class="bubble ${m.staff===admin?'mine':''}"><b>${html(m.staff?'Black Shield Support':m.name||c.name)}</b><p>${html(m.body)}</p>${typeof m.photo==='string'&&/^[a-f0-9-]{36}$/.test(m.photo)?'<button type="button" data-photo="'+m.photo+'">View screenshot</button>':''}<time>${clock(m.ts)} ${m.staff===admin?'<span data-tick="'+Number(m.ts)+'">✓ Sent</span>':'<span data-incoming="'+Number(m.ts)+'" style="display:inline-block;width:1px;height:1em"></span>'}</time></div>`).join('')
 if(force||bottom)log.scrollTop=log.scrollHeight;checkVisible()
 }
 async function submit(form,key,only=false){
 if(pending)return
 const c=key?data.find(x=>x.key===key):null
 const message=only?'':form.elements.body.value.trim(),error=el('.error')
 error.textContent=''
 const sender=(form.elements.sender?.value??c?.name??'').trim()
 if((!only&&!message)||(!admin&&!sender)||(!key&&!form.elements.subject.value.trim())){error.textContent='Complete all required fields.';return}
 if(!loaded||key&&!c){error.textContent='Reconnect before sending.';return}
 let next=key
 pending=true
 const controls=[...thread.querySelectorAll('input,button,textarea,select')]
 controls.forEach(x=>x.disabled=true)
 report('Saving…')
 try{
 if(!admin){
 const ticket=push(ref(db,base+uid)),dest={owner:uid,id:c?.id||ticket.key}
 const file=form.elements.shot.files[0]
 const image=file?(await call(user,dest,'upload',await photo(file))).id:null
 const packed='BSQ1:'+JSON.stringify([sender,c?.id||'',message,{device:device(),photo:image}])
 if(packed.length>3000)throw Error('Shorten this message and retry.')
 next=uid+'/'+(c?.id||ticket.key)
 await set(ref(db,base+uid+'/'+ticket.key+'/request'),{subject:c?.subject||form.elements.subject.value.trim(),category:c?.category||form.elements.category.value,message:packed,createdAt:serverTimestamp()})
 try{localStorage.setItem('bs-support-name',sender)}catch{}
 }else{
 const status=el('[data-state]').value,priority=el('[data-priority]').value
 const file=!only&&form.elements.shot.files[0]
 const image=file?(await call(user,c,'upload',await photo(file))).id:null
 const path=base+c.owner+'/'+c.target+'/response'
 await runTransaction(ref(db,path),old=>{
 const a=replies(old)
 if(message)a.push([message,null,image])
 const reply=a.length?'BSA1:'+JSON.stringify(a):''
 if(reply.length>5000)throw Error('Reply history is full for this message. Ask for a follow-up or shorten the reply.')
 return {reply,status,priority,updatedAt:serverTimestamp()}
 },{applyLocally:false})
 }
 if(!root.contains(box))return; if(!only)drafts.delete(key)
 pending=false;show(next)
 report(only?'Ticket updated':'Message sent')
 }catch(e){
 report('Not saved')
 error.textContent=e.code?'Could not save ('+e.code+'). Your draft is still here.':e.message
 }finally{pending=false;controls.forEach(x=>x.disabled=false)}
 }
 el('[data-search]').oninput=list;el('[data-filter]').onchange=list
 if(!admin)el('[data-new]').onclick=()=>show('')
 function receive(snap){
 const first=!loaded
 const previous=new Map(data.map(c=>[c.key,incoming(c,admin)]))
 data=conversations(snap,uid)
 if(!first&&data.some(c=>incoming(c,admin)>(previous.get(c.key)||0)))beep()
 loaded=true
 if(first)report(admin?'Support inbox connected':'Connected · Your conversations are tied to this browser.')
 if(first&&!admin&&!data.length){show('');return}
 if(!newCase&&!data.some(x=>x.key===selected)){selected=data[0]?.key||'';render(true)}
 else render()
 }
 receive.dispose=dispose
 schedule(60)
 return receive
}
export function supportBadge(snap,uid,el){
 const n=conversations(snap,uid).reduce((acc,c)=>acc+unread(c,false),0)
 el.textContent=n>99?'99+':n||''
 el.hidden=!n
}
