// Keep the existing request/response fields and Firebase owner boundaries.
const stamp=new Intl.DateTimeFormat('en-GB',{timeZone:'Asia/Karachi',day:'numeric',month:'short',year:'numeric',hour:'2-digit',minute:'2-digit',hour12:true})
const clock=ms=>Number.isFinite(ms)&&ms>0&&ms<8640000000000000?stamp.format(ms)+' PKT':'Time unavailable'
const html=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const opts=(a,v)=>a.map(x=>'<option '+(x===v?'selected':'')+'>'+x+'</option>').join('')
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
 return list.map(([body,time])=>[body,time??r.updatedAt??0])
}
function conversations(snapshot,uid){
 const all=[]
 function visit(owner,snap){
 const threads=new Map()
 snap.forEach(t=>{
 const v=t.val();if(!v?.request)return
 const q=v.request,[name,parent,body]=request(q.message),id=parent&&snap.child(parent).child('request').exists()?parent:t.key
 if(!threads.has(id))threads.set(id,{id,owner,messages:[],key:owner+'/'+id,name:'',subject:'',category:'',updated:0,lastUser:0,status:'Open',priority:'Medium'})
 const c=threads.get(id),ts=Number(q.createdAt)||0
 if(id===t.key){c.subject=q.subject;c.category=q.category}
 if(name&&!c.name)c.name=name
 c.messages.push({body,ts,staff:false,name})
 if(ts>=c.lastUser){c.lastUser=ts;c.target=t.key}
 const r=v.response
 if(r){
 if(r.updatedAt>=c.updated){c.updated=r.updatedAt;c.status=r.status;c.priority=r.priority}
 for(const [body,ts] of replies(r))if(body)c.messages.push({body,ts,staff:true})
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
export function inbox(root,statusEl,{db,ref,push,set,runTransaction,serverTimestamp,uid}){
 const admin=!uid,base='supportTickets/'
 let data=[],selected='',newCase=false,loaded=false,pending=false
 const drafts=new Map()
 root.className='bs'
 root.innerHTML=`<div class="line apart"><span class="muted" data-count></span><small>Pakistan time · PKT</small></div><div class="box"><div class="side"><div class="tools"><div class="line apart"><h3>Tickets</h3>${admin?'':'<button class="primary" data-new>＋ New ticket</button>'}</div><input type="search" aria-label="Search tickets" placeholder="Search tickets" data-search><select aria-label="Filter tickets" data-filter>${opts(['All statuses',...states])}</select></div><div class="list"></div></div><div class="thread"></div></div>`
 const el=s=>root.querySelector(s),box=el('.box'),thread=el('.thread')
 const report=m=>{if(root.contains(box))statusEl.textContent=m}
 function show(id){
 if(pending)return
 selected=id;newCase=!id;box.classList.add('detail');render(true)
 }
 function back(){box.classList.remove('detail');newCase=false;selected=data[0]?.key||'';render(true)}
 function list(){
 const q=el('[data-search]').value.trim().toLowerCase(),s=el('[data-filter]').value
 el('[data-count]').textContent=data.filter(c=>c.status!=='Resolved').length+' pending · '+data.length+' total'
 const items=data.filter(c=>(s==='All statuses'||c.status===s)&&[c.name,c.subject,c.category,c.id,c.owner].join(' ').toLowerCase().includes(q))
 el('.list').innerHTML=items.map((c,i)=>`<button data-i="${i}" class="item ${selected===c.key?'chosen':''}"><span class="line apart"><span class="name cut flex">${html(admin?c.name:c.category)}</span><span class="badge ${c.status==='Resolved'?'done':c.status==='Open'?'':'doing'}">${html(c.status)}</span></span><span class="cut">${html(c.subject)}</span><span class="cut sub">${html(c.last.body)}</span><time>${clock(c.last.ts)}</time></button>`).join('')||'<div class="blank">No tickets found</div>'
 el('.list').querySelectorAll('button').forEach((b,i)=>b.onclick=()=>show(items[i].key))
 }
 const backBtn='<button type="button" class="back">All tickets</button>'
 function nameField(){return '<label>Your name<input name="sender" autocomplete="name" maxlength="60" required placeholder="Full name"></label>'}
 function remember(){try{return localStorage.getItem('bs-support-name')||''}catch{return ''}}
 function newForm(){
 thread.innerHTML=`<form class="case">${backBtn}<h3>New support ticket</h3>${nameField()}<label>Category<select name="category">${opts(['Support','Bug','Suggestion'])}</select></label><label>Subject<input name="subject" maxlength="120" required placeholder="What happened?"></label><label>Message<textarea name="body" rows="5" maxlength="1350" required placeholder="Describe the issue and how to reproduce it"></textarea></label><small>Your name is visible to support. Tickets are linked to this browser. Never send passwords, API keys or trading credentials.</small><span class="error" role="alert"></span><button class="primary">Submit ticket</button></form>`
 el('.back').onclick=back
 const form=el('.case');form.elements.sender.value=remember()
 form.onsubmit=e=>{e.preventDefault();submit(form,null)}
 }
 function render(force=false){
 list()
 if(newCase){if(force)newForm();return}
 const c=data.find(x=>x.key===selected)
 if(!c){thread.innerHTML='<div class="blank">Select a ticket to view the conversation.</div>';return}
 if(force||!el('.messages')){
 thread.innerHTML=`<div class="head">${backBtn}<div class="line"><span class="avatar"></span><div class="flex"><h3 class="subject"></h3><div class="sub identity"></div></div></div><div class="muted meta"></div>${admin?`<div class="saveRow"><label>Status<select data-state></select></label><label>Priority<select data-priority></select></label><button data-save>Save changes</button></div>`:''}</div><div class="messages" role="log" aria-label="Conversation"></div><form class="send">${!admin&&!c.messages.some(m=>m.name)?nameField():''}<textarea rows="2" maxlength="1350" name="body" required aria-label="Reply" placeholder="Write a reply…"></textarea><div class="line apart"><small>Ctrl + Enter to send</small><button class="primary">Send reply</button></div><span class="error" role="alert"></span></form>`
 el('.back').onclick=back
 const form=el('.send'),input=form.elements.body
 if(form.elements.sender)form.elements.sender.value=remember()
 input.value=drafts.get(c.key)||''
 input.oninput=()=>drafts.set(c.key,input.value)
 input.onkeydown=e=>{if(e.key==='Enter'&&(e.ctrlKey||e.metaKey)){e.preventDefault();form.requestSubmit()}}
 form.onsubmit=e=>{e.preventDefault();submit(form,selected)}
 if(admin)el('[data-save]').onclick=()=>submit(form,selected,true)
 }
 el('.subject').textContent=c.subject
 el('.avatar').textContent=(admin?c.name:'BS').slice(0,2).toUpperCase()
 el('.identity').textContent=(admin?c.name+' · ID '+c.owner.slice(-8):'Black Shield Support')+' · #'+c.id.slice(-7)
 el('.meta').textContent=c.category+' · '+c.status+' · '+c.priority+' priority · Created '+clock(c.messages[0].ts)
 if(admin&&(force||thread.dataset.lastStatus!==c.status||thread.dataset.lastPriority!==c.priority)){thread.dataset.lastStatus=c.status;thread.dataset.lastPriority=c.priority;el('[data-state]').innerHTML=opts(states,c.status);el('[data-priority]').innerHTML=opts(levels,c.priority)}
 const log=el('.messages'),bottom=log.scrollHeight-log.scrollTop-log.clientHeight<50
 log.innerHTML=c.messages.map(m=>`<div class="bubble ${m.staff===admin?'mine':''}"><b>${html(m.staff?'Black Shield Support':m.name||c.name)}</b><p>${html(m.body)}</p><time>${clock(m.ts)}</time></div>`).join('')
 if(force||bottom)log.scrollTop=log.scrollHeight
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
 const ticket=push(ref(db,base+uid)),packed='BSQ1:'+JSON.stringify([sender,c?.id||'',message])
 if(packed.length>3000)throw Error('Shorten this message and retry.')
 next=uid+'/'+(c?.id||ticket.key)
 await set(ref(db,base+uid+'/'+ticket.key+'/request'),{subject:c?.subject||form.elements.subject.value.trim(),category:c?.category||form.elements.category.value,message:packed,createdAt:serverTimestamp()})
 try{localStorage.setItem('bs-support-name',sender)}catch{}
 }else{
 const status=el('[data-state]').value,priority=el('[data-priority]').value
 const path=base+c.owner+'/'+c.target+'/response'
 await runTransaction(ref(db,path),old=>{
 const a=replies(old)
 if(message)a.push([message,null])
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
 return snap=>{
 const first=!loaded
 data=conversations(snap,uid)
 loaded=true
 if(first)report(admin?'Support inbox connected':'Connected · Your conversations are tied to this browser.')
 if(first&&!admin&&!data.length){show('');return}
 if(!newCase&&!data.some(x=>x.key===selected)){selected=data[0]?.key||'';render(true)}
 else render()
 }
}
