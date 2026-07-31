const DB_KEY='soleSyncData';
const DATA_VERSION=7;
const RECOVERY_KEY='soleSyncRecoveryBeforeV7';
const LEGACY_KEYS=['soleSyncV3','soleSyncVacationV1'];
const DEFAULT_ANGELUS_URL='https://angelusdirect.com/collections/all-paint';
const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
let migrationMessage='Version 7 storage is active.';
let state=loadAndMigrate(), currentFilter='all', draftTimer=null, scannerControls=null;
let cropState={img:null,target:null,original:''};
let tapColorActive=false;

function uid(){return Date.now().toString(36)+Math.random().toString(36).slice(2,7)}
function safeParse(v){try{return JSON.parse(v)}catch{return null}}
function emptyState(){return{version:DATA_VERSION,items:[],paintCards:[],history:[],draft:null,customMatchTypes:[],meta:{updatedAt:new Date().toISOString()}}}
function normalizeItem(i={}){
 return{id:i.id||uid(),type:i.type||'kick',category:i.category||((i.type||'kick')==='kick'?'Sneaker':'Other'),name:i.name||'Untitled',brand:i.brand||'',code:i.code||'',notes:i.notes||'',photo:i.photo||'',colors:Array.isArray(i.colors)?i.colors.slice(0,3):['#111111','#ffffff','#808080'],updatedAt:i.updatedAt||new Date().toISOString()}
}
function migratePayload(data){
 const out=emptyState(); if(!data||typeof data!=='object')return out;
 const sourceItems=Array.isArray(data.items)?data.items:(Array.isArray(data.kicks)?data.kicks.map(k=>({...k,type:'kick',category:'Sneaker'})):[]);
 out.items=sourceItems.map(normalizeItem);
 out.paintCards=(Array.isArray(data.paintCards)?data.paintCards:[]).map(c=>({...c,links:Array.isArray(c.links)&&c.links.length?c.links:[{name:'Shop All Angelus Paint',url:DEFAULT_ANGELUS_URL}]}));
 out.customMatchTypes=Array.isArray(data.customMatchTypes)?data.customMatchTypes:[];
 // Separate Version 4 attached cards.
 out.items.forEach(i=>{const old=sourceItems.find(s=>s.id===i.id);if(old?.paintCard){out.paintCards.push({id:uid(),title:`${i.name} Paint Recipe`,notes:'Migrated from Version 4 sneaker attachment.',photo:old.paintCard,createdAt:new Date().toISOString()})}});
 out.history=Array.isArray(data.history)?data.history:[];
 out.draft=data.draft?normalizeItem(data.draft):null;
 out.meta={...(data.meta||{}),migratedAt:new Date().toISOString(),updatedAt:new Date().toISOString()};
 return out;
}
function loadAndMigrate(){
 const current=safeParse(localStorage.getItem(DB_KEY));
 if(current){
   if(current.version===DATA_VERSION)return migratePayload(current);
   localStorage.setItem(RECOVERY_KEY,JSON.stringify(current));
   const migrated=migratePayload(current);localStorage.setItem(DB_KEY,JSON.stringify(migrated));
   migrationMessage=`Updated ${migrated.items.length} Rotation item${migrated.items.length===1?'':'s'} to Version 5 and separated ${migrated.paintCards.length} paint card${migrated.paintCards.length===1?'':'s'}.`;return migrated;
 }
 for(const key of LEGACY_KEYS){const legacy=safeParse(localStorage.getItem(key));if(legacy){localStorage.setItem(RECOVERY_KEY,JSON.stringify(legacy));const migrated=migratePayload(legacy);localStorage.setItem(DB_KEY,JSON.stringify(migrated));migrationMessage=`Recovered ${migrated.items.length} item${migrated.items.length===1?'':'s'} from an earlier Sole Sync version.`;return migrated}}
 migrationMessage='No earlier Rotation was found at this exact website address.';return emptyState();
}
function persist(){state.version=DATA_VERSION;state.meta={...(state.meta||{}),updatedAt:new Date().toISOString()};localStorage.setItem(DB_KEY,JSON.stringify(state));renderAll();$('#saveStatus').textContent='Saved'}
function esc(s=''){return String(s).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c]))}
function toast(m){const t=$('#toast');t.textContent=m;t.classList.add('show');setTimeout(()=>t.classList.remove('show'),1800)}
function showView(id){$$('.view').forEach(v=>v.classList.toggle('active',v.id===id));$$('[data-view]').forEach(b=>b.classList.toggle('active',b.dataset.view===id));if(id==='add')loadDraft();if(id==='match')renderFocusOptions();if(id==='settings')$('#migrationStatus').textContent=migrationMessage;scrollTo({top:0,behavior:'smooth'})}
document.addEventListener('click',e=>{const b=e.target.closest('[data-view]');if(b){e.preventDefault();showView(b.dataset.view)}});

const cats={kick:['Sneaker'],gear:['Top','Bottom','Outerwear','Hat','Accessory','Dress / One-piece','Other']};
function setCategories(){const t=$('#itemType').value;$('#itemCategory').innerHTML=cats[t].map(c=>`<option>${c}</option>`).join('')}
$('#itemType').addEventListener('change',()=>{setCategories();scheduleDraft()});

function renderAll(){
 $('#kickCount').textContent=state.items.filter(i=>i.type==='kick').length;$('#gearCount').textContent=state.items.filter(i=>i.type==='gear').length;$('#scanCount').textContent=state.history.length;
 renderItems();renderHistory();renderPaintCards();
}
function swatches(cs=[]){return `<div class="swatches">${cs.map(c=>`<span class="swatch" style="background:${c}"></span>`).join('')}</div>`}
function renderItems(){
 const items=state.items.filter(i=>currentFilter==='all'||i.type===currentFilter);$('#emptyRotation').classList.toggle('hidden',state.items.length>0);
 $('#itemGrid').innerHTML=items.map(i=>`<article class="item-card"><img src="${i.photo||'icon-512.png'}" alt="${esc(i.name)}"><div class="item-card-body"><span class="item-badge">${i.type==='kick'?'Kick':'Gear'}</span><h3>${esc(i.name)}</h3><div class="meta">${esc(i.brand||i.category)}</div>${swatches(i.colors)}<div class="card-actions"><button class="edit" onclick="editItem('${i.id}')">Edit</button><button class="delete" onclick="deleteItem('${i.id}')">Delete</button></div></div></article>`).join('')
}
$('#rotationTabs').addEventListener('click',e=>{const b=e.target.closest('[data-filter]');if(!b)return;currentFilter=b.dataset.filter;$$('#rotationTabs button').forEach(x=>x.classList.toggle('active',x===b));renderItems()});
window.editItem=id=>{const i=state.items.find(x=>x.id===id);if(!i)return;state.draft={...i};persist();showView('add')}
window.deleteItem=id=>{if(confirm('Delete this Rotation item?')){state.items=state.items.filter(i=>i.id!==id);persist();toast('Item deleted')}}

async function fileToImage(file){const url=URL.createObjectURL(file),img=new Image();img.src=url;await img.decode();URL.revokeObjectURL(url);return img}
function openCrop(img,target,original=''){cropState={img,target,original};$('#cropZoom').value=1;$('#cropX').value=0;$('#cropY').value=0;$('#cropModal').classList.remove('hidden');drawCrop()}
function drawCrop(){
 const c=$('#cropCanvas'),x=c.getContext('2d'),img=cropState.img;if(!img)return;
 const zoom=+$(' #cropZoom'.trim()).value,ox=+$(' #cropX'.trim()).value/100,oy=+$(' #cropY'.trim()).value/100;
 x.clearRect(0,0,c.width,c.height);x.fillStyle='#222';x.fillRect(0,0,c.width,c.height);
 const base=Math.max(c.width/img.width,c.height/img.height),scale=base*zoom,w=img.width*scale,h=img.height*scale;
 const maxX=Math.max(0,(w-c.width)/2),maxY=Math.max(0,(h-c.height)/2);
 const dx=(c.width-w)/2 + ox*maxX,dy=(c.height-h)/2 + oy*maxY;x.drawImage(img,dx,dy,w,h)
}
['cropZoom','cropX','cropY'].forEach(id=>$('#'+id).addEventListener('input',drawCrop));
$('#cancelCropBtn').addEventListener('click',()=>$('#cropModal').classList.add('hidden'));
$('#applyCropBtn').addEventListener('click',async()=>{
 const data=$('#cropCanvas').toDataURL('image/jpeg',.82);$('#cropModal').classList.add('hidden');
 if(cropState.target==='item'){setImagePreview('#itemPreview','#itemPhotoPrompt','#recropItemBtn',data);const cs=await dominantColors(data);applyColors(cs,'item');scheduleDraft()}
 if(cropState.target==='scan'){setImagePreview('#scanPreview','#scanPhotoPrompt','#recropScanBtn',data);const cs=await dominantColors(data);applyColors(cs,'scan')}
});
function setImagePreview(imgSel,promptSel,recropSel,data){$(imgSel).src=data;$(imgSel).classList.remove('hidden');$(promptSel).classList.add('hidden');$(recropSel).classList.remove('hidden')}
async function handleImageFile(file,target){if(!file)return;if(target==='scan'){$('#scanPreview').src='';$('#scanPreview').classList.add('hidden');$('#scanPhotoPrompt').classList.remove('hidden');$('#recropScanBtn').classList.add('hidden');$('#scanColorStatus').classList.add('hidden');$('#scanColor1').value='#336633';$('#scanColor2').value='#ffffff';$('#scanColor3').value='#111111';$('#baseColor').value='#111111';$('#designColor1').value='#00aeb8';$('#designColor2').value='#6b4bb6';$('#designColor3').value='#ef4f87';$('#sampledSpecificColor').value='#00aeb8';tapColorActive=false;$('#scanPreview').classList.remove('tap-color-active');$('#tapColorHelp').classList.add('hidden')}const img=await fileToImage(file);openCrop(img,target)}
$('#itemPhoto').addEventListener('change',e=>handleImageFile(e.target.files[0],'item'));$('#itemPhotoAlt').addEventListener('change',e=>handleImageFile(e.target.files[0],'item'));$('#scanPhoto').addEventListener('change',e=>handleImageFile(e.target.files[0],'scan'));
$('#recropItemBtn').addEventListener('click',async()=>{const img=new Image();img.src=$('#itemPreview').src;await img.decode();openCrop(img,'item')});
$('#recropScanBtn').addEventListener('click',async()=>{const img=new Image();img.src=$('#scanPreview').src;await img.decode();openCrop(img,'scan')});

async function dominantColors(dataUrl){
 const img=new Image();img.src=dataUrl;await img.decode();const c=document.createElement('canvas');c.width=c.height=140;const x=c.getContext('2d',{willReadFrequently:true});x.drawImage(img,0,0,140,140);
 const d=x.getImageData(0,0,140,140).data,bins=new Map();
 for(let i=0;i<d.length;i+=4){if(d[i+3]<220)continue;let r=d[i],g=d[i+1],b=d[i+2];const mx=Math.max(r,g,b),mn=Math.min(r,g,b);
   // Ignore only nearly pure white backdrop; preserve actual off-white sneaker panels.
   if(mx>250&&mn>250)continue;
   r=Math.min(255,Math.round(r/20)*20);g=Math.min(255,Math.round(g/20)*20);b=Math.min(255,Math.round(b/20)*20);
   const key=`${r},${g},${b}`;bins.set(key,(bins.get(key)||0)+1)
 }
 let clusters=[...bins].map(([k,count])=>({rgb:k.split(',').map(Number),count})).sort((a,b)=>b.count-a.count);
 const merged=[];
 for(const cluster of clusters){
   const hit=merged.find(m=>Math.hypot(...cluster.rgb.map((v,i)=>v-m.rgb[i]))<48);
   if(hit){const total=hit.count+cluster.count;hit.rgb=hit.rgb.map((v,i)=>(v*hit.count+cluster.rgb[i]*cluster.count)/total);hit.count=total}
   else merged.push({rgb:[...cluster.rgb],count:cluster.count});
 }
 merged.sort((a,b)=>b.count-a.count);
 const chosen=[];
 for(const m of merged){if(chosen.every(c=>Math.hypot(...m.rgb.map((v,i)=>v-c.rgb[i]))>58))chosen.push(m);if(chosen.length===3)break}
 while(chosen.length<3)chosen.push({rgb:[128,128,128],count:0});
 const total=chosen.reduce((s,c)=>s+c.count,0)||1;
 return chosen.map(c=>({hex:'#'+c.rgb.map(v=>Math.round(v).toString(16).padStart(2,'0')).join(''),pct:Math.round(c.count/total*100)}));
}
function applyColors(cs,target){
 const ids=target==='item'?['color1','color2','color3']:['scanColor1','scanColor2','scanColor3'];ids.forEach((id,i)=>$('#'+id).value=cs[i].hex);
 const msg=`Primary ${cs[0].pct}% · Secondary ${cs[1].pct}% · Accent ${cs[2].pct}% of the three main detected colors.`;
 const el=target==='item'?$('#colorDetectStatus'):$('#scanColorStatus');el.textContent=msg;el.classList.remove('hidden');if(target==='scan')syncDetectedPaletteToMatch()
}

function draftFromForm(){return{id:$('#itemId').value||uid(),type:$('#itemType').value,category:$('#itemCategory').value,name:$('#itemName').value.trim(),brand:$('#itemBrand').value.trim(),code:$('#itemCode').value.trim(),notes:$('#itemNotes').value.trim(),photo:$('#itemPreview').src.startsWith('data:')?$('#itemPreview').src:'',colors:[$('#color1').value,$('#color2').value,$('#color3').value],updatedAt:new Date().toISOString()}}
function scheduleDraft(){clearTimeout(draftTimer);$('#saveStatus').textContent='Saving…';draftTimer=setTimeout(()=>{state.draft=draftFromForm();localStorage.setItem(DB_KEY,JSON.stringify(state));$('#saveStatus').textContent='Draft saved'},350)}
$$('#itemForm input,#itemForm select').forEach(e=>e.addEventListener('input',scheduleDraft));
function loadDraft(){setCategories();const d=state.draft;if(!d){resetForm();return}$('#itemId').value=d.id||'';$('#itemType').value=d.type||'kick';setCategories();$('#itemCategory').value=d.category||cats[d.type||'kick'][0];$('#itemName').value=d.name||'';$('#itemBrand').value=d.brand||'';$('#itemCode').value=d.code||'';$('#itemNotes').value=d.notes||'';[$('#color1').value,$('#color2').value,$('#color3').value]=d.colors||['#111111','#ffffff','#808080'];if(d.photo)setImagePreview('#itemPreview','#itemPhotoPrompt','#recropItemBtn',d.photo);updateCodeActions();$('#addTitle').textContent=state.items.some(i=>i.id===d.id)?'Edit Item':'Add an Item'}
function resetForm(){$('#itemForm').reset();$('#itemId').value='';$('#itemType').value='kick';setCategories();$('#itemPreview').src='';$('#itemPreview').classList.add('hidden');$('#itemPhotoPrompt').classList.remove('hidden');$('#recropItemBtn').classList.add('hidden');$('#colorDetectStatus').classList.add('hidden');$('#codeActions').classList.add('hidden');$('#addTitle').textContent='Add an Item'}
$('#itemForm').addEventListener('submit',e=>{e.preventDefault();const rec=draftFromForm();if(!rec.photo){toast('Add a photo first');return}if(!rec.name)rec.name=`${rec.category} item`;const ix=state.items.findIndex(i=>i.id===rec.id);if(ix>=0)state.items[ix]=rec;else state.items.unshift(rec);state.draft=null;persist();resetForm();showView('rotation');toast('Item saved')});
$('#discardDraftBtn').addEventListener('click',()=>{state.draft=null;persist();resetForm();showView('rotation')});

function renderFocusOptions(){const target=$('#scanType').value==='gear'?'kick':'gear',label=target==='kick'?'saved sneaker':'saved clothing item';$('#focusLabel').childNodes[0].textContent=`Focus on a ${label} `;const items=state.items.filter(i=>i.type===target);$('#focusItem').innerHTML='<option value="">Rank all eligible items</option>'+items.map(i=>`<option value="${i.id}">${esc(i.name)}</option>`).join('')}
$('#scanType').addEventListener('change',renderFocusOptions);
function rgb(h){const n=parseInt(h.slice(1),16);return[(n>>16)&255,(n>>8)&255,n&255]}
function dist(a,b){const A=rgb(a),B=rgb(b);return Math.hypot(A[0]-B[0],A[1]-B[1],A[2]-B[2])/441.67}
function sat(h){const x=rgb(h).map(v=>v/255),mx=Math.max(...x),mn=Math.min(...x);return mx===0?0:(mx-mn)/mx}
function lum(h){const [r,g,b]=rgb(h);return(.2126*r+.7152*g+.0722*b)/255}
function neutral(h){return sat(h)<.16||lum(h)<.10||lum(h)>.92}
function colorFamily(h){
 const [r,g,b]=rgb(h),mx=Math.max(r,g,b),mn=Math.min(r,g,b);
 if(mx-mn<28)return lum(h)<.18?'dark-neutral':lum(h)>.82?'light-neutral':'neutral';
 if(r>g*1.18&&r>b*1.18)return b>g*.75?'pink-red':'red-orange';
 if(g>r*1.12&&g>b*1.08)return b>r*.9?'teal':'green';
 if(b>r*1.12&&b>g*1.05)return r>g*.92?'purple':'blue';
 if(r>150&&g>90&&b<100)return'orange-yellow';
 return'mixed';
}
function similarity(a,b){
 const d=dist(a,b),sameFamily=colorFamily(a)===colorFamily(b);
 let s=Math.max(0,1-d*1.35);
 if(sameFamily)s=Math.min(1,s+.12);
 if(neutral(a)&&neutral(b))s=Math.max(s,.82-d*.18);
 return Math.max(0,Math.min(1,s));
}
function paletteCoverage(sourceColors,candidateColors,weights){
 const normalized=weights.map(v=>Math.max(0,v));const sum=normalized.reduce((a,b)=>a+b,0)||1;
 let weighted=0,conflict=0;
 sourceColors.forEach((c,i)=>{
   const sims=candidateColors.map(k=>similarity(c,k)),best=Math.max(...sims);
   weighted+=best*(normalized[i]/sum);
   if(best<.30 && normalized[i]/sum>.18)conflict+=(normalized[i]/sum)*.32;
 });
 // Penalize a loud candidate color that connects to none of the selected source colors.
 candidateColors.forEach((k,idx)=>{
   const loud=!neutral(k)&&sat(k)>.45;
   const best=Math.max(...sourceColors.map(c=>similarity(c,k)));
   const importance=[.48,.32,.20][idx]||.15;
   if(loud&&best<.28)conflict+=importance*.22;
 });
 return Math.max(0,weighted-conflict);
}
function activeMode(){return document.querySelector('input[name="matchMode"]:checked')?.value||'design'}
function selectedMatchPlan(){
 const mode=activeMode(),base=$('#baseColor').value,design=[$('#designColor1').value,$('#designColor2').value,$('#designColor3').value];
 if(mode==='base')return{mode,name:'Base Color',colors:[base],weights:[1]};
 if(mode==='design')return{mode,name:'Design Colors',colors:design,weights:[.45,.34,.21]};
 if(mode==='specific'){
   const map={base,design1:design[0],design2:design[1],design3:design[2],sampled:$('#sampledSpecificColor').value},key=$('#specificColorChoice').value;
   return{mode,name:'Specific Color',colors:[map[key]],weights:[1]};
 }
 if(mode==='custom'){
   const weights=[+$(' #customBaseWeight'.trim()).value,+$(' #customD1Weight'.trim()).value,+$(' #customD2Weight'.trim()).value,+$(' #customD3Weight'.trim()).value];
   return{mode,name:$('#customMatchName').value.trim()||'Custom Match',colors:[base,...design],weights};
 }
 const dw=+$(' #designWeight'.trim()).value/100;
 return{mode,name:'Full Palette',colors:[base,...design],weights:[1-dw,dw*.44,dw*.34,dw*.22]};
}
function matchScore(plan,candidate){
 const raw=paletteCoverage(plan.colors,candidate.colors,plan.weights);
 // Convert compatibility into a conservative 0–100 match score with less score inflation.
 return Math.round(Math.max(0,Math.min(100,18+raw*82)));
}
function label(s){return s>=88?'Excellent Match':s>=76?'Strong Match':s>=62?'Possible Match':'Difficult Match'}
function reasonFor(plan,candidate,score){
 const families=[...new Set(plan.colors.map(colorFamily))],connected=candidate.colors.filter(c=>families.includes(colorFamily(c))).length;
 if(plan.mode==='specific')return score>=76?'This sneaker clearly repeats or closely shades the exact color you selected.':'This option only loosely connects to the exact color you selected.';
 if(plan.mode==='base')return score>=76?'The sneaker base coordinates strongly with the item’s actual body color.':'The sneaker base has limited connection to the item’s body color.';
 if(plan.mode==='design')return connected>=2?'This sneaker repeats multiple colors from the graphic or design, not just the garment base.':'This sneaker connects to only part of the graphic palette.';
 if(plan.mode==='custom')return `Scored using your “${esc(plan.name)}” color priorities.`;
 return score>=76?'The sneaker balances the item’s base and design colors with few conflicts.':'The sneaker connects to part of the full palette but leaves noticeable color conflicts.';
}
$('#runScanMatchBtn').addEventListener('click',()=>{
 const photo=$('#scanPreview').src;if(!photo.startsWith('data:')){toast('Take or choose a store photo');return}
 const scanType=$('#scanType').value,targetType=scanType==='gear'?'kick':'gear',candidates=state.items.filter(i=>i.type===targetType);if(!candidates.length){toast(`Add ${targetType==='kick'?'sneakers':'clothing'} to The Rotation first`);return}
 const plan=selectedMatchPlan(),name=$('#scanName').value.trim()||(scanType==='gear'?'Store clothing item':'Store sneaker');
 let allMatches=candidates.map(i=>{const s=matchScore(plan,i);return {...i,score:s,reason:reasonFor(plan,i,s)};}).sort((a,b)=>b.score-a.score);
 const focusId=$('#focusItem').value,focus=allMatches.find(m=>m.id===focusId),matches=allMatches.filter(m=>m.score>=80).slice(0,3);
 const scan={id:uid(),name,type:scanType,photo,colors:plan.colors,matchPlan:plan,focusId,matches:matches.map(m=>({id:m.id,score:m.score})),topUnqualified:allMatches[0]?{id:allMatches[0].id,score:allMatches[0].score}:null,createdAt:new Date().toISOString()};
 state.history.unshift(scan);state.history=state.history.slice(0,30);persist();renderResults(scan,matches,focus,allMatches[0]);showView('results')
});
function renderResults(scan,matches,focus,topOverall){$('#resultTitle').textContent=scan.name;const plan=scan.matchPlan||{name:'Full Palette'};if(!matches.length){$('#resultSummary').innerHTML=`<span class="score">${esc(plan.name)}</span><div class="no-qualified-results"><h2>No 80+ Match Found</h2><p>None of the eligible Rotation items met the minimum 80 Match Score for this matching type.</p>${topOverall?`<p>The closest option was <strong>${esc(topOverall.name)}</strong> at ${topOverall.score}, so it was not shown as a recommended result.</p>`:''}</div>`;$('#resultsList').innerHTML='';return}const best=matches[0],focusText=focus&&focus.score>=80?` Your selected focus item, <strong>${esc(focus.name)}</strong>, scored ${focus.score}.`:'';$('#resultSummary').innerHTML=`<span class="score">${esc(plan.name)}</span><h2>${label(best.score)}</h2><p><strong>${esc(best.name)}</strong> earned an ${best.score} Match Score.${focusText}</p>${swatches(scan.colors)}`;$('#resultsList').innerHTML=matches.map((m,i)=>`<article class="card result-card"><img src="${m.photo}" alt="${esc(m.name)}"><div><span class="score">#${i+1} · ${m.score} Match Score</span><h2>${esc(m.name)}</h2><p><strong>${label(m.score)}</strong></p><p>${m.reason||reasonFor(plan,m,m.score)}</p>${swatches(m.colors)}</div></article>`).join('')}
function renderHistory(){$('#emptyHistory').classList.toggle('hidden',state.history.length>0);$('#historyList').innerHTML=state.history.map(h=>{const b=state.items.find(i=>i.id===h.matches?.[0]?.id);return `<article class="card history-item"><img src="${h.photo||'icon-512.png'}"><div><h3>${esc(h.name||'Scanned item')}</h3><p>${new Date(h.createdAt).toLocaleString()}</p><p>${b?`Best: ${esc(b.name)} · ${h.matches[0].score}%`:'Saved result'}</p></div></article>`}).join('')}

function renderPaintCards(){
 $('#emptyPaintCards').classList.toggle('hidden',state.paintCards.length>0);
 $('#paintCardGrid').innerHTML=state.paintCards.map(c=>`<article class="item-card">
   <button class="paint-card-image-button" onclick="openPaintCard('${c.id}')"><img src="${c.photo}" alt="${esc(c.title)}"></button>
   <div class="item-card-body"><span class="item-badge">Paint Card</span><h3>${esc(c.title)}</h3><div class="meta">${esc(c.notes||'')}</div>
   <div class="card-actions"><button class="edit" onclick="openPaintCard('${c.id}')">Open</button><button class="delete" onclick="deletePaintCard('${c.id}')">Delete</button></div></div></article>`).join('')
}
$('#addPaintCardBtn').addEventListener('click',()=>{$('#paintCardModal').classList.remove('hidden')});
$('#closePaintCardModal').addEventListener('click',()=>$('#paintCardModal').classList.add('hidden'));
$('#paintCardPhoto').addEventListener('change',async e=>{const f=e.target.files[0];if(!f)return;const img=await fileToImage(f),c=document.createElement('canvas'),max=1600,s=Math.min(1,max/Math.max(img.width,img.height));c.width=img.width*s;c.height=img.height*s;c.getContext('2d').drawImage(img,0,0,c.width,c.height);$('#paintCardPreview').src=c.toDataURL('image/jpeg',.88);$('#paintCardPreview').classList.remove('hidden')});
$('#savePaintCardBtn').addEventListener('click',()=>{
 const photo=$('#paintCardPreview').src;if(!photo.startsWith('data:')){toast('Choose a paint card image');return}
 const names=$$('.paint-link-name'),urls=$$('.paint-link-url'),links=[];
 names.forEach((n,i)=>{const name=n.value.trim(),url=urls[i].value.trim();if(name&&/^https?:\/\//i.test(url))links.push({name,url})});
 if(!links.length)links.push({name:'Shop All Angelus Paint',url:DEFAULT_ANGELUS_URL});
 state.paintCards.unshift({id:uid(),title:$('#paintCardTitle').value.trim()||'Untitled Paint Card',notes:$('#paintCardNotes').value.trim(),photo,links,createdAt:new Date().toISOString()});
 persist();$('#paintCardModal').classList.add('hidden');$('#paintCardTitle').value='';$('#paintCardNotes').value='';$('#paintCardPreview').src='';$('#paintCardPreview').classList.add('hidden');names.forEach(n=>n.value='');urls.forEach(u=>u.value='');toast('Paint card saved')
});
window.openPaintCard=id=>{
 const c=state.paintCards.find(x=>x.id===id);if(!c)return;
 $('#paintViewerImage').src=c.photo;$('#paintViewerTitle').textContent=c.title;$('#paintViewerNotes').textContent=c.notes||'';
 const links=(c.links||[]).length?c.links:[{name:'Shop All Angelus Paint',url:DEFAULT_ANGELUS_URL}];$('#paintViewerLinks').innerHTML=links.map(l=>`<a href="${esc(l.url)}" target="_blank" rel="noopener">${esc(l.name)}</a>`).join('');
 $('#paintViewerModal').classList.remove('hidden')
};
$('#closePaintViewer').addEventListener('click',()=>$('#paintViewerModal').classList.add('hidden'));
window.deletePaintCard=id=>{if(confirm('Delete this paint card?')){state.paintCards=state.paintCards.filter(c=>c.id!==id);persist()}}

function updateCodeActions(){const v=$('#itemCode').value.trim();$('#codeActions').classList.toggle('hidden',!v);$('#openQrBtn').classList.toggle('hidden',!/^https?:\/\//i.test(v))}
$('#itemCode').addEventListener('input',updateCodeActions);$('#searchCodeBtn').addEventListener('click',()=>open(`https://www.google.com/search?q=${encodeURIComponent($('#itemCode').value+' product sneaker clothing')}`,'_blank'));$('#openQrBtn').addEventListener('click',()=>open($('#itemCode').value,'_blank'));
$('#barcodeBtn').addEventListener('click',startScanner);$('#closeScanner').addEventListener('click',stopScanner);
async function startScanner(){$('#scannerModal').classList.remove('hidden');try{if(!window.ZXingBrowser)throw 0;const reader=new ZXingBrowser.BrowserMultiFormatReader();scannerControls=await reader.decodeFromVideoDevice(undefined,$('#scannerVideo'),result=>{if(result){$('#itemCode').value=result.getText();updateCodeActions();scheduleDraft();stopScanner();toast('Code captured')}})}catch{$('#scannerMessage').textContent='Live scanning is unavailable. Type the code or photograph the label.'}}
function stopScanner(){if(scannerControls){scannerControls.stop();scannerControls=null}$('#scannerModal').classList.add('hidden')}


function updateModeControls(){
 const mode=activeMode();
 $('#fullPaletteControls').classList.toggle('hidden',mode!=='full');
 $('#specificColorControls').classList.toggle('hidden',mode!=='specific');
 $('#customMatchControls').classList.toggle('hidden',mode!=='custom');
}
$$('input[name="matchMode"]').forEach(r=>r.addEventListener('change',updateModeControls));
$('#designWeight').addEventListener('input',()=>$('#designWeightLabel').textContent=$('#designWeight').value+'%');
['customBase','customD1','customD2','customD3'].forEach(prefix=>{
 const input=$('#'+prefix+'Weight'),label=$('#'+prefix+'Label');input.addEventListener('input',()=>label.textContent=input.value)
});
function renderSavedMatchTypes(){
 $('#savedMatchTypes').innerHTML='<option value="">Choose a saved type</option>'+state.customMatchTypes.map(x=>`<option value="${x.id}">${esc(x.name)}</option>`).join('')
}
$('#saveCustomMatchBtn').addEventListener('click',()=>{
 const name=$('#customMatchName').value.trim();if(!name){toast('Name this matching type first');return}
 const rec={id:uid(),name,weights:[+$('#customBaseWeight').value,+$('#customD1Weight').value,+$('#customD2Weight').value,+$('#customD3Weight').value]};
 state.customMatchTypes.unshift(rec);persist();renderSavedMatchTypes();$('#savedMatchTypes').value=rec.id;toast('Matching type saved')
});
$('#savedMatchTypes').addEventListener('change',()=>{
 const m=state.customMatchTypes.find(x=>x.id===$('#savedMatchTypes').value);if(!m)return;
 $('#customMatchName').value=m.name;['customBase','customD1','customD2','customD3'].forEach((p,i)=>{$('#'+p+'Weight').value=m.weights[i];$('#'+p+'Label').textContent=m.weights[i]})
});
function syncDetectedPaletteToMatch(){
 $('#baseColor').value=$('#scanColor1').value;
 $('#designColor1').value=$('#scanColor2').value;
 $('#designColor2').value=$('#scanColor3').value;
 // Derive a fourth option by blending secondary and accent until manually changed.
 const a=rgb($('#scanColor2').value),b=rgb($('#scanColor3').value);
 $('#designColor3').value='#'+a.map((v,i)=>Math.round((v+b[i])/2).toString(16).padStart(2,'0')).join('');
}
['scanColor1','scanColor2','scanColor3'].forEach(id=>$('#'+id)?.addEventListener('input',syncDetectedPaletteToMatch));

/* Touch-first crop gestures */
let cropGesture={drag:false,lastX:0,lastY:0,startDist:0,startZoom:1};
const cropCanvas=$('#cropCanvas');
cropCanvas.addEventListener('pointerdown',e=>{cropCanvas.setPointerCapture(e.pointerId);cropGesture.drag=true;cropGesture.lastX=e.clientX;cropGesture.lastY=e.clientY});
cropCanvas.addEventListener('pointermove',e=>{if(!cropGesture.drag)return;const dx=e.clientX-cropGesture.lastX,dy=e.clientY-cropGesture.lastY;cropGesture.lastX=e.clientX;cropGesture.lastY=e.clientY;$('#cropX').value=Math.max(-100,Math.min(100,+$('#cropX').value+dx*.7));$('#cropY').value=Math.max(-100,Math.min(100,+$('#cropY').value+dy*.7));drawCrop()});
cropCanvas.addEventListener('pointerup',()=>cropGesture.drag=false);cropCanvas.addEventListener('pointercancel',()=>cropGesture.drag=false);
cropCanvas.addEventListener('touchstart',e=>{if(e.touches.length===2){cropGesture.startDist=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY);cropGesture.startZoom=+$('#cropZoom').value}}, {passive:true});
cropCanvas.addEventListener('touchmove',e=>{if(e.touches.length===2){const d=Math.hypot(e.touches[0].clientX-e.touches[1].clientX,e.touches[0].clientY-e.touches[1].clientY),z=Math.max(1,Math.min(3,cropGesture.startZoom*d/cropGesture.startDist));$('#cropZoom').value=z;drawCrop()}}, {passive:true});
cropCanvas.addEventListener('dblclick',()=>{$('#cropZoom').value=1;$('#cropX').value=0;$('#cropY').value=0;drawCrop()});

$('#tapColorModeBtn').addEventListener('click',()=>{if(!$('#scanPreview').src.startsWith('data:')){toast('Add and crop a photo first');return}tapColorActive=!tapColorActive;$('#scanPreview').classList.toggle('tap-color-active',tapColorActive);$('#tapColorHelp').classList.toggle('hidden',!tapColorActive);$('#tapColorModeBtn').textContent=tapColorActive?'Tap the Photo Now':'Tap the Photo to Select a Color'});$('#scanPreview').addEventListener('click',e=>{if(!tapColorActive)return;const img=$('#scanPreview'),rect=img.getBoundingClientRect(),canvas=document.createElement('canvas');canvas.width=img.naturalWidth;canvas.height=img.naturalHeight;const ctx=canvas.getContext('2d');ctx.drawImage(img,0,0);const scale=Math.max(rect.width/img.naturalWidth,rect.height/img.naturalHeight),shownW=img.naturalWidth*scale,shownH=img.naturalHeight*scale,cropX=(shownW-rect.width)/2,cropY=(shownH-rect.height)/2,x=Math.max(0,Math.min(img.naturalWidth-1,Math.round((e.clientX-rect.left+cropX)/scale))),y=Math.max(0,Math.min(img.naturalHeight-1,Math.round((e.clientY-rect.top+cropY)/scale))),p=ctx.getImageData(x,y,1,1).data,hex='#'+[p[0],p[1],p[2]].map(v=>v.toString(16).padStart(2,'0')).join('');$('#sampledSpecificColor').value=hex;$('#specificColorChoice').value='sampled';tapColorActive=false;img.classList.remove('tap-color-active');$('#tapColorHelp').classList.add('hidden');$('#tapColorModeBtn').textContent='Tap the Photo to Select a Color';toast(`Selected ${hex}`)});
$('#exportBtn').addEventListener('click',()=>{const blob=new Blob([JSON.stringify({...state,version:DATA_VERSION,exportedAt:new Date().toISOString()},null,2)],{type:'application/json'}),a=document.createElement('a');a.href=URL.createObjectURL(blob);a.download=`sole-sync-v7-backup-${new Date().toISOString().slice(0,10)}.json`;a.click();URL.revokeObjectURL(a.href)});
$('#importFile').addEventListener('change',async()=>{try{const raw=JSON.parse(await $('#importFile').files[0].text());localStorage.setItem(RECOVERY_KEY,JSON.stringify(state));state=migratePayload(raw);persist();migrationMessage=`Imported ${state.items.length} Rotation items and ${state.paintCards.length} paint cards.`;toast('Backup imported')}catch{alert('Invalid Sole Sync backup')}});
$('#clearBtn').addEventListener('click',()=>{if(confirm('Delete every Rotation item, scan, paint card, and draft from this browser?')){state=emptyState();persist();showView('home')}});

if('serviceWorker'in navigator)window.addEventListener('load',()=>navigator.serviceWorker.register('./service-worker.js'));
setCategories();renderFocusOptions();renderSavedMatchTypes();updateModeControls();renderAll();$('#migrationStatus').textContent=migrationMessage;