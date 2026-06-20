/* 소비 순간: 사진과 짧은 기록을 브라우저 안에 저장하는 소비 다이어리 */
const DB_NAME = 'consumptionMomentDB';
const RECORDS = 'records';
const SETTINGS = 'settings';
const FEATURED = 'featuredMoments';
const CATS = ['식사','간식','카페','취미','약속','생활','교통','공부','기타'];

let db, records = [], photoDraft = null, editingId = null, toastTimer;
const photoUrls = new Map();
const today = localDate();
const currentMonth = today.slice(0,7);
const state = {
  tab: 'home', homeMonth: currentMonth, calendarMonth: currentMonth, momentMonth: currentMonth,
  selectedDate: '', featured: {}, menu: false, picker: false,
  filter: { keyword:'', start:'', end:'', category:'전체', photos:false, mode:'all' }, filterError:''
};

const $ = s => document.querySelector(s);
const main = $('#main');
const modal = $('#modal');
const restoreFile = $('#restoreFile');

boot();

async function boot(){
  try{
    db = await openDB();
    records = await allRecords();
    state.featured = await getSetting(FEATURED) || {};
    await removeInvalidFeatured();
    render();
  }catch(e){
    console.error(e);
    main.innerHTML = empty('기록을 준비하지 못했어요.','브라우저 저장 공간을 확인한 뒤 페이지를 다시 열어 주세요.');
  }
}

/* IndexedDB: 기록과 사진은 서버가 아니라 현재 브라우저에 저장 */
function openDB(){
  return new Promise((resolve,reject)=>{
    const req=indexedDB.open(DB_NAME,1);
    req.onupgradeneeded=()=>{
      const d=req.result;
      if(!d.objectStoreNames.contains(RECORDS))d.createObjectStore(RECORDS,{keyPath:'id'});
      if(!d.objectStoreNames.contains(SETTINGS))d.createObjectStore(SETTINGS,{keyPath:'key'});
    };
    req.onsuccess=()=>resolve(req.result);
    req.onerror=()=>reject(req.error);
  });
}
function reqPromise(req){return new Promise((resolve,reject)=>{req.onsuccess=()=>resolve(req.result);req.onerror=()=>reject(req.error);});}
function allRecords(){const t=db.transaction(RECORDS,'readonly');return reqPromise(t.objectStore(RECORDS).getAll());}
function putRecord(r){const t=db.transaction(RECORDS,'readwrite');return reqPromise(t.objectStore(RECORDS).put(r));}
function deleteRecordDB(id){const t=db.transaction(RECORDS,'readwrite');return reqPromise(t.objectStore(RECORDS).delete(id));}
async function getSetting(key){const t=db.transaction(SETTINGS,'readonly');const x=await reqPromise(t.objectStore(SETTINGS).get(key));return x?.value;}
function setSetting(key,value){const t=db.transaction(SETTINGS,'readwrite');return reqPromise(t.objectStore(SETTINGS).put({key,value}));}

/* 날짜는 로컬 날짜를 직접 조합해 시간대 때문에 하루가 밀리지 않게 처리 */
function pad(n){return String(n).padStart(2,'0');}
function localDate(d=new Date()){return `${d.getFullYear()}-${pad(d.getMonth()+1)}-${pad(d.getDate())}`;}
function monthKey(d=new Date()){return `${d.getFullYear()}-${pad(d.getMonth()+1)}`;}
function dateObj(s){const [y,m,d]=s.split('-').map(Number);return new Date(y,m-1,d);}
function monthParts(m){const [y,mo]=m.split('-').map(Number);return {y,mo};}
function addMonth(m,n){const {y,mo}=monthParts(m);return monthKey(new Date(y,mo-1+n,1));}
function startMonth(m){const {y,mo}=monthParts(m);return `${y}-${pad(mo)}-01`;}
function endMonth(m){const {y,mo}=monthParts(m);return localDate(new Date(y,mo,0));}
function fmtMonth(m){const {y,mo}=monthParts(m);return `${y}년 ${mo}월`;}
function fmtDate(s){const d=dateObj(s);return `${d.getFullYear()}년 ${d.getMonth()+1}월 ${d.getDate()}일`;}
function fmtWon(n){return `${Number(n||0).toLocaleString('ko-KR')}원`;}
function fmtSmall(n){return Number(n)>=10000?`${Math.round(Number(n)/1000)}천`:Number(n).toLocaleString('ko-KR');}
function futureMonth(m){return m>currentMonth;}
function recordMonth(r){return r.date.slice(0,7);}
function nameOf(r){return r.title?.trim()||'소비 기록';}
function catOf(r){return r.category||'미분류';}
function esc(v=''){return String(v).replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;').replaceAll("'",'&#039;');}
function catIcon(c){return ({식사:'⌁',간식:'◌',카페:'◒',취미:'✦',약속:'☼',생활:'⌂',교통:'↝',공부:'▤',기타:'◇',미분류:'○'})[c]||'○';}
function uid(){return crypto.randomUUID?.()||`r-${Date.now()}-${Math.random().toString(16).slice(2)}`;}
function newest(list){return [...list].sort((a,b)=>`${b.date}|${b.updatedAt||''}`.localeCompare(`${a.date}|${a.updatedAt||''}`));}
function monthRecords(m){return records.filter(r=>recordMonth(r)===m);}
function featuredRecord(m){return records.find(r=>r.id===state.featured[m])||null;}
function isFeatured(r){return state.featured[recordMonth(r)]===r.id;}

async function removeInvalidFeatured(){
  let changed=false;
  for(const [m,id] of Object.entries(state.featured)){
    const r=records.find(x=>x.id===id);
    if(!r||recordMonth(r)!==m){delete state.featured[m];changed=true;}
  }
  if(changed)await setSetting(FEATURED,state.featured);
}

function src(r){
  if(!(r?.photo instanceof Blob))return '';
  if(!photoUrls.has(r.id))photoUrls.set(r.id,URL.createObjectURL(r.photo));
  return photoUrls.get(r.id);
}
function clearSrc(id){if(photoUrls.has(id)){URL.revokeObjectURL(photoUrls.get(id));photoUrls.delete(id);}}
function media(r){const u=src(r);return u?`<img src="${u}" alt="${esc(nameOf(r))} 사진">`:`<div class="no-photo"><span class="mark">${catIcon(catOf(r))}</span><strong>${esc(catOf(r))}</strong><small>${fmtDate(r.date)}</small></div>`;}
function empty(title,copy,button='',action=''){return `<section class="empty"><i>◌</i><h3>${esc(title)}</h3><p>${esc(copy)}</p>${button?`<button class="primary" data-action="${action}">${esc(button)}</button>`:''}</section>`;}
function recordCard(r){return `<button class="record" data-action="detail" data-id="${r.id}"><div class="thumb">${media(r)}</div><div class="record-body"><span class="record-title">${esc(nameOf(r))}</span><span class="record-sub">${fmtDate(r.date)} · ${esc(catOf(r))}${r.memo?` · ${esc(r.memo)}`:''}</span>${isFeatured(r)?'<span class="badge">이달의 순간</span>':''}</div><span class="amount">${fmtWon(r.amount)}</span></button>`;}

function render(){
  if(state.tab==='home')main.innerHTML=homePage();
  if(state.tab==='history')main.innerHTML=historyPage();
  if(state.tab==='calendar')main.innerHTML=calendarPage();
  if(state.tab==='moments')main.innerHTML=momentsPage();
  document.querySelectorAll('.tab').forEach(b=>b.classList.toggle('active',b.dataset.tab===state.tab));
  if(state.tab==='history')bindHistory();
}

function homePage(){
  const list=monthRecords(state.homeMonth), featured=featuredRecord(state.homeMonth);
  const total=list.reduce((s,r)=>s+Number(r.amount),0);
  const photoCount=list.filter(r=>r.photo instanceof Blob).length;
  const counts={};list.forEach(r=>counts[catOf(r)]=(counts[catOf(r)]||0)+1);
  const top=Object.entries(counts).sort((a,b)=>b[1]-a[1])[0];
  const big=[...list].sort((a,b)=>Number(b.amount)-Number(a.amount))[0];
  return `<section class="page">
    <header class="top"><div><span class="kicker">사진으로 남기는 소비 다이어리</span><h1 class="title">소비 순간</h1></div><div class="more"><button class="round" data-action="menu" aria-label="더보기">⋯</button>${state.menu?`<div class="menu"><button data-action="backup">기록 백업 파일 만들기</button><button data-action="restore">기록 불러오기</button><p>사진과 기록은 이 기기의 브라우저에 저장돼요.</p></div>`:''}</div></header>
    <div class="monthbar"><div class="monthnav"><button class="arrow" data-action="home-month" data-n="-1">‹</button><h2 class="monthtitle">${fmtMonth(state.homeMonth)}</h2><button class="arrow" data-action="home-month" data-n="1" ${futureMonth(addMonth(state.homeMonth,1))?'disabled':''}>›</button></div></div>
    ${list.length?`<section class="section"><div class="section-head"><h2>이번 달의 기록</h2></div><div class="card summary"><div class="total">${fmtWon(total)}</div><div class="lines"><span>이번 달에 <b>${list.length}개의 소비 순간</b>을 남겼어요.</span><span>사진으로 남긴 순간은 <b>${photoCount}개</b>예요.</span>${top?`<span>가장 자주 남긴 기록은 <b>${esc(top[0])}</b>이에요.</span>`:''}${big?`<span>이번 달 가장 큰 소비는 <b>${fmtWon(big.amount)}</b>이었어요.</span>`:''}</div></div></section>
    <section class="section"><div class="section-head"><h2>이달의 가장 좋았던 순간</h2><button class="linkbtn" data-action="go-moments">전체 보기</button></div>${featured?featureCard(featured,state.homeMonth):`<div class="card feature"><div class="feature-media"><div class="no-photo"><span class="mark">✦</span><strong>아직 고르지 않았어요</strong><small>${fmtMonth(state.homeMonth)}</small></div></div><div class="feature-body"><span class="label">${fmtMonth(state.homeMonth)}</span><h3>가장 좋았던 소비 순간을 골라보세요.</h3><p class="memo">사진이 없어도, 기억하고 싶은 기록을 고를 수 있어요.</p><button class="primary" data-action="go-moments">기록에서 고르기</button></div></div>`}</section>
    <section class="section"><div class="section-head"><h2>최근 기록</h2><button class="linkbtn" data-action="go-history">내역 보기</button></div><div class="records">${newest(list).slice(0,5).map(recordCard).join('')}</div></section>`: `<section class="section">${empty('아직 남긴 소비 순간이 없어요.','사진 한 장과 금액만으로 가볍게 시작해 보세요.','첫 기록 남기기','add')}</section>`}
    <button class="fab" data-action="add">＋ 소비 순간 남기기</button>
  </section>`;
}
function featureCard(r,m){return `<button class="card feature" data-action="detail" data-id="${r.id}" style="text-align:left;color:inherit"><div class="feature-media">${media(r)}</div><div class="feature-body"><span class="label">${fmtMonth(m)}의 가장 좋았던 순간</span><h3>${esc(nameOf(r))}</h3><div class="meta"><span>${fmtDate(r.date)}</span><span>${fmtWon(r.amount)}</span><span>${esc(catOf(r))}</span></div>${r.memo?`<p class="memo">${esc(r.memo)}</p>`:''}</div></button>`;}

function historyPage(){return `<section class="page"><header class="top"><div><span class="kicker">찾아보기</span><h1 class="title">내역</h1></div></header><section class="filterbox"><input class="input" id="keyword" type="search" placeholder="소비 이름, 메모, 종류 검색" value="${esc(state.filter.keyword)}"><div class="grid2"><label class="field-label">시작 날짜<input class="date" id="start" type="date" value="${state.filter.start}"></label><label class="field-label">종료 날짜<input class="date" id="end" type="date" value="${state.filter.end}"></label></div><div class="chips">${[['today','오늘'],['week','최근 7일'],['month','이번 달'],['last','지난달'],['all','전체 기간'],['custom','직접 선택']].map(([v,t])=>`<button class="chip ${state.filter.mode===v?'active':''}" data-action="range" data-range="${v}">${t}</button>`).join('')}</div><div class="chips">${['전체',...CATS,'미분류'].map(c=>`<button class="chip ${state.filter.category===c?'active':''}" data-action="category" data-cat="${c}">${c}</button>`).join('')}</div><div class="filterfoot"><label class="check"><input id="photos" type="checkbox" ${state.filter.photos?'checked':''}> 사진이 있는 기록만 보기</label><button class="linkbtn" data-action="reset">검색 조건 초기화</button></div><p class="err" id="filterErr">${esc(state.filterError)}</p></section><section class="section" id="historyResults"></section></section>`;}
function bindHistory(){
  $('#keyword').addEventListener('input',e=>{state.filter.keyword=e.target.value;renderHistoryResults();});
  $('#start').addEventListener('change',e=>{state.filter.start=e.target.value;state.filter.mode='custom';checkDates();renderHistoryResults();});
  $('#end').addEventListener('change',e=>{state.filter.end=e.target.value;state.filter.mode='custom';checkDates();renderHistoryResults();});
  $('#photos').addEventListener('change',e=>{state.filter.photos=e.target.checked;renderHistoryResults();});
  renderHistoryResults();
}
function checkDates(){state.filterError=state.filter.start&&state.filter.end&&state.filter.start>state.filter.end?'시작 날짜는 종료 날짜보다 빠르거나 같아야 해요.':'';const e=$('#filterErr');if(e)e.textContent=state.filterError;}
function filtered(){if(state.filterError)return[];const f=state.filter,k=f.keyword.trim().toLowerCase();return newest(records.filter(r=>{const search=`${nameOf(r)} ${r.memo||''} ${catOf(r)}`.toLowerCase();return(!k||search.includes(k))&&(!f.start||r.date>=f.start)&&(!f.end||r.date<=f.end)&&(f.category==='전체'||catOf(r)===f.category)&&(!f.photos||r.photo instanceof Blob);}));}
function filterText(){const f=state.filter;let text={today:'오늘 남긴 기록',week:'최근 7일 동안 남긴 기록',month:'이번 달에 남긴 기록',last:'지난달에 남긴 기록',all:'전체 기간의 기록',custom:f.start&&f.end?`${fmtDate(f.start)} ~ ${fmtDate(f.end)}의 기록`:'직접 선택한 기간의 기록'}[f.mode];if(f.category!=='전체')text+=` · ${f.category}`;if(f.photos)text+=' · 사진이 있는 기록만 보기';if(f.keyword.trim())text+=` · “${f.keyword.trim()}” 검색`;return text;}
function renderHistoryResults(){const root=$('#historyResults');if(!root)return;const list=filtered(),f=state.filter,has=f.keyword||f.start||f.end||f.category!=='전체'||f.photos;root.innerHTML=`<p class="resultnote">${esc(filterText())}</p>${state.filterError?empty('기간을 다시 확인해 주세요.',state.filterError):list.length?`<div class="records">${list.map(recordCard).join('')}</div>`:empty('조건에 맞는 기록이 없어요.',has?'기간이나 검색 조건을 바꿔서 다시 찾아보세요.':'아직 남긴 소비 기록이 없어요.',has?'검색 조건 지우기':'첫 기록 남기기',has?'reset':'add')}`;}
function range(mode){const f=state.filter;f.mode=mode;state.filterError='';if(mode==='today'){f.start=today;f.end=today;}if(mode==='week'){const d=dateObj(today);d.setDate(d.getDate()-6);f.start=localDate(d);f.end=today;}if(mode==='month'){f.start=startMonth(currentMonth);f.end=endMonth(currentMonth);}if(mode==='last'){const m=addMonth(currentMonth,-1);f.start=startMonth(m);f.end=endMonth(m);}if(mode==='all'){f.start='';f.end='';}render();}
function reset(){state.filter={keyword:'',start:'',end:'',category:'전체',photos:false,mode:'all'};state.filterError='';render();}

function calendarPage(){
  const {y,mo}=monthParts(state.calendarMonth), first=new Date(y,mo-1,1).getDay(), last=new Date(y,mo,0).getDate();
  const map={};monthRecords(state.calendarMonth).forEach(r=>{const d=Number(r.date.slice(-2));(map[d]??=[]).push(r);});
  let cells='';for(let i=0;i<first;i++)cells+='<div class="day"></div>';for(let d=1;d<=last;d++){const ds=`${state.calendarMonth}-${pad(d)}`,list=map[d]||[],sum=list.reduce((s,r)=>s+Number(r.amount),0);cells+=`<button class="day ${state.selectedDate===ds?'selected':''} ${today===ds?'today':''}" data-action="day" data-date="${ds}"><b>${d}</b>${list.length?`<span class="dot"></span><span class="smallamount">${fmtSmall(sum)}</span>`:''}</button>`;}
  const chosen=state.selectedDate?newest(records.filter(r=>r.date===state.selectedDate)):[];
  return `<section class="page"><header class="top"><div><span class="kicker">날짜별로 돌아보기</span><h1 class="title">달력</h1></div></header><div class="monthbar"><div class="monthnav"><button class="arrow" data-action="cal-month" data-n="-1">‹</button><h2 class="monthtitle">${fmtMonth(state.calendarMonth)}</h2><button class="arrow" data-action="cal-month" data-n="1" ${futureMonth(addMonth(state.calendarMonth,1))?'disabled':''}>›</button></div></div><section class="calendar"><div class="week"><span>일</span><span>월</span><span>화</span><span>수</span><span>목</span><span>금</span><span>토</span></div><div class="days">${cells}</div></section><section class="section"><h2 class="picked-head">${state.selectedDate?fmtDate(state.selectedDate):'날짜를 눌러 기록을 확인해 보세요.'}</h2>${state.selectedDate?(chosen.length?`<div class="records">${chosen.map(recordCard).join('')}</div>`:empty('이 날 남긴 소비 기록이 없어요.','다른 날짜를 눌러 볼 수 있어요.')):''}</section></section>`;
}

function momentsPage(){
  const list=newest(monthRecords(state.momentMonth)), featured=featuredRecord(state.momentMonth);
  const albums=Object.keys(state.featured).sort((a,b)=>b.localeCompare(a)).map(m=>({m,r:featuredRecord(m)})).filter(x=>x.r);
  return `<section class="page"><header class="top"><div><span class="kicker">사진과 기록으로 다시 보기</span><h1 class="title">이달의 순간</h1></div></header><div class="monthbar"><div class="monthnav"><button class="arrow" data-action="moment-month" data-n="-1">‹</button><h2 class="monthtitle">${fmtMonth(state.momentMonth)}의 순간</h2><button class="arrow" data-action="moment-month" data-n="1" ${futureMonth(addMonth(state.momentMonth,1))?'disabled':''}>›</button></div></div>${featured&&!state.picker?`<section class="card feature"><div class="big-media">${media(featured)}</div><div class="feature-body"><span class="label">이번 달 가장 좋았던 순간</span><h3>${esc(nameOf(featured))}</h3><div class="meta"><span>${fmtDate(featured.date)}</span><span>${fmtWon(featured.amount)}</span><span>${esc(catOf(featured))}</span></div>${featured.memo?`<p class="memo">${esc(featured.memo)}</p>`:''}<button class="secondary" data-action="picker">대표 순간 바꾸기</button></div></section>`:`<section class="section"><p class="resultnote">${list.length?'이번 달에 가장 좋았던 소비 순간을 골라보세요.':'이번 달에는 아직 남긴 기록이 없어요.'}</p>${list.length?`<div class="picks">${list.map(pickCard).join('')}</div>`:empty('고를 수 있는 기록이 없어요.','소비 순간을 남기면 이곳에서 다시 돌아볼 수 있어요.','첫 기록 남기기','add')}${featured&&state.picker?'<button class="linkbtn" data-action="picker">바꾸지 않고 돌아가기</button>':''}</section>`}${albums.length?`<section class="section"><div class="section-head"><h2>월별 순간 모아보기</h2></div><div class="albums">${albums.map(albumCard).join('')}</div></section>`:''}</section>`;
}
function pickCard(r){return `<article class="pick"><div class="pick-media">${media(r)}</div><div class="pick-body"><h3>${esc(nameOf(r))}</h3><div class="meta"><span>${fmtDate(r.date)}</span><span>${fmtWon(r.amount)}</span></div>${r.memo?`<p>${esc(r.memo)}</p>`:''}<button class="choose" data-action="choose" data-id="${r.id}">${isFeatured(r)?'선택된 순간':'이달의 순간으로 고르기'}</button></div></article>`;}
function albumCard(x){return `<button class="album" data-action="album" data-month="${x.m}"><div class="album-media">${media(x.r)}</div><div class="album-body"><span class="album-month">${fmtMonth(x.m)}</span><span class="album-title">${esc(nameOf(x.r))}</span><span class="album-sub">${fmtWon(x.r.amount)}${x.r.memo?` · ${esc(x.r.memo)}`:''}</span></div></button>`;}

/* 기록 추가/수정 */
function openForm(id=''){
  const r=records.find(x=>x.id===id)||null;editingId=r?.id||null;photoDraft=r?.photo instanceof Blob?r.photo:null;
  modal.innerHTML=`<div class="backdrop" data-close><section class="modalbox"><header class="modalhead"><h2>${r?'기록 수정':'소비 순간 남기기'}</h2><button class="round" data-action="close" aria-label="닫기">×</button></header><div class="modalbody"><form id="form" class="form"><div class="field"><span class="field-label">사진 <span class="hint">선택</span></span><label class="photobox"><input id="photo" type="file" accept="image/*" capture="environment"><div id="photoArea"></div></label><div class="photoactions" id="photoActions"></div></div><label class="field"><span class="field-label">금액 <span class="req">필수</span></span><input class="input" id="amountInput" inputmode="numeric" pattern="[0-9]*" placeholder="예: 12500" value="${r?.amount||''}"></label><label class="field"><span class="field-label">날짜 <span class="req">필수</span></span><input class="date" id="dateInput" type="date" value="${r?.date||today}"></label><label class="field"><span class="field-label">소비 이름 <span class="hint">선택</span></span><input class="input" id="titleInput" maxlength="60" placeholder="예: 학교 끝나고 산 음료" value="${esc(r?.title||'')}"></label><label class="field"><span class="field-label">소비 종류 <span class="hint">선택</span></span><select class="select" id="catInput"><option value="">선택 안 함</option>${CATS.map(c=>`<option ${r?.category===c?'selected':''}>${c}</option>`).join('')}</select></label><label class="field"><span class="field-label">짧은 메모 <span class="hint">선택 · 최대 140자</span></span><textarea class="textarea" id="memoInput" maxlength="140" placeholder="예: 생각보다 진짜 맛있었음">${esc(r?.memo||'')}</textarea></label><p class="formerr" id="formErr"></p><button class="primary" type="submit">${r?'수정 저장하기':'기록 저장하기'}</button></form></div></section></div>`;
  updatePhotoArea();
  $('#photo').addEventListener('change',onPhoto);
  $('#form').addEventListener('submit',saveForm);
}
function updatePhotoArea(){const area=$('#photoArea'),actions=$('#photoActions');if(!area||!actions)return;if(photoDraft instanceof Blob){const u=URL.createObjectURL(photoDraft);area.innerHTML=`<div class="preview"><img src="${u}" alt="선택한 사진 미리보기"></div>`;actions.innerHTML='<label for="photo">사진 바꾸기</label><button type="button" data-action="remove-photo">사진 지우기</button>';setTimeout(()=>URL.revokeObjectURL(u),120000);}else{area.innerHTML='<div class="photoempty"><b>▧</b><span>사진 추가</span></div>';actions.innerHTML='';}}
async function onPhoto(e){const file=e.target.files?.[0];if(!file)return;try{$('#formErr').textContent='';photoDraft=await resizePhoto(file);updatePhotoArea();}catch(err){console.error(err);$('#formErr').textContent=err.message||'사진을 준비하지 못했어요. 다른 사진으로 다시 시도해 주세요.';e.target.value='';}}
async function resizePhoto(file){if(!file.type.startsWith('image/'))throw new Error('사진 파일만 선택할 수 있어요.');if(file.size>30*1024*1024)throw new Error('사진이 너무 커요. 더 작은 사진으로 다시 시도해 주세요.');const u=URL.createObjectURL(file);try{const img=await new Promise((ok,no)=>{const x=new Image();x.onload=()=>ok(x);x.onerror=()=>no(new Error('사진을 읽지 못했어요.'));x.src=u;});const scale=Math.min(1,1600/Math.max(img.naturalWidth,img.naturalHeight));const can=document.createElement('canvas');can.width=Math.max(1,Math.round(img.naturalWidth*scale));can.height=Math.max(1,Math.round(img.naturalHeight*scale));can.getContext('2d').drawImage(img,0,0,can.width,can.height);return await new Promise((ok,no)=>can.toBlob(b=>b?ok(b):no(new Error('사진을 압축하지 못했어요.')),'image/jpeg',.84));}finally{URL.revokeObjectURL(u);}}
async function saveForm(e){
  e.preventDefault();const amountText=$('#amountInput').value.trim(),date=$('#dateInput').value,err=$('#formErr');err.textContent='';
  if(!/^\d+$/.test(amountText)||Number(amountText)<1||!Number.isSafeInteger(Number(amountText))){err.textContent='금액은 1원 이상의 정수로 입력해 주세요.';return;}
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date)){err.textContent='날짜를 확인해 주세요.';return;}
  const old=records.find(r=>r.id===editingId), id=editingId||uid(),now=new Date().toISOString();
  const r={id,amount:Number(amountText),date,title:$('#titleInput').value.trim(),memo:$('#memoInput').value.trim(),category:$('#catInput').value,photo:photoDraft instanceof Blob?photoDraft:null,createdAt:old?.createdAt||now,updatedAt:now};
  try{await putRecord(r);clearSrc(id);const i=records.findIndex(x=>x.id===id);if(i>=0)records[i]=r;else records.push(r);if(old&&recordMonth(old)!==recordMonth(r)&&state.featured[recordMonth(old)]===id){delete state.featured[recordMonth(old)];await setSetting(FEATURED,state.featured);}closeModal();render();toastMsg(old?'기록을 수정했어요.':'소비 순간을 남겼어요.');}catch(ex){console.error(ex);err.textContent=isQuota(ex)?'사진을 저장할 공간이 부족해요. 다른 사진을 지우거나 더 작은 사진으로 다시 시도해 주세요.':'기록을 저장하지 못했어요. 다시 시도해 주세요.';}
}

/* 상세 보기와 삭제 */
function detail(id){const r=records.find(x=>x.id===id);if(!r)return;modal.innerHTML=`<div class="backdrop" data-close><section class="modalbox"><header class="modalhead"><h2>소비 기록</h2><button class="round" data-action="close">×</button></header><div class="modalbody"><div class="detail-media">${media(r)}</div><h2 class="detail-title">${esc(nameOf(r))}</h2><div class="meta"><span>${fmtDate(r.date)}</span><span>${esc(catOf(r))}</span>${isFeatured(r)?'<span>이달의 순간</span>':''}</div><div class="detail-amount">${fmtWon(r.amount)}</div><p class="memo">${r.memo?esc(r.memo):'남긴 메모가 없어요.'}</p><div class="detail-actions"><button class="primary full" data-action="choose" data-id="${r.id}">${isFeatured(r)?'이달의 순간으로 선택됨':'대표 순간으로 선택하기'}</button><button class="secondary" data-action="edit" data-id="${r.id}">수정</button><button class="danger" data-action="ask-delete" data-id="${r.id}">삭제</button></div></div></section></div>`;}
async function deleteOne(id){const r=records.find(x=>x.id===id);if(!r)return;if(!confirm('이 기록을 지울까요?\n지운 기록은 되돌릴 수 없어요.'))return;try{await deleteRecordDB(id);clearSrc(id);records=records.filter(x=>x.id!==id);const m=recordMonth(r);if(state.featured[m]===id){delete state.featured[m];await setSetting(FEATURED,state.featured);}closeModal();render();toastMsg('기록을 지웠어요.');}catch(e){console.error(e);toastMsg('기록을 지우지 못했어요.');}}
async function choose(id){const r=records.find(x=>x.id===id);if(!r)return;const m=recordMonth(r),old=featuredRecord(m);if(old?.id===id){closeModal();state.tab='moments';state.momentMonth=m;state.picker=false;render();return;}if(old&&!confirm('지금 선택한 기록으로 이달의 순간을 바꿀까요?'))return;state.featured[m]=id;await setSetting(FEATURED,state.featured);closeModal();state.tab='moments';state.momentMonth=m;state.picker=false;render();toastMsg('이달의 순간으로 골랐어요.');}
function closeModal(){modal.innerHTML='';editingId=null;photoDraft=null;}

/* 백업 파일과 병합 불러오기 */
function toData(blob){return new Promise((ok,no)=>{const r=new FileReader();r.onload=()=>ok(r.result);r.onerror=()=>no(r.error);r.readAsDataURL(blob);});}
function fromData(data){if(!data||typeof data!=='string'||!data.startsWith('data:image/'))return null;const [head,body]=data.split(',');const type=head.match(/data:(.*?);base64/)?.[1]||'image/jpeg';const bin=atob(body),a=new Uint8Array(bin.length);for(let i=0;i<bin.length;i++)a[i]=bin.charCodeAt(i);return new Blob([a],{type});}
async function backup(){try{const out=await Promise.all(records.map(async r=>({...r,photo:r.photo instanceof Blob?await toData(r.photo):null})));const data={app:'consumption-moment',version:1,createdAt:new Date().toISOString(),records:out,featured:state.featured};const blob=new Blob([JSON.stringify(data)],{type:'application/json'}),u=URL.createObjectURL(blob),a=document.createElement('a');a.href=u;a.download=`소비-순간-백업-${today}.json`;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(u),1000);toastMsg('기록 백업 파일을 만들었어요.');}catch(e){console.error(e);toastMsg('백업 파일을 만들지 못했어요.');}}
async function restore(e){const f=e.target.files?.[0];e.target.value='';if(!f)return;try{const data=JSON.parse(await f.text());if(data?.app!=='consumption-moment'||!Array.isArray(data.records))throw Error('invalid');const ids=new Set(records.map(r=>r.id));const add=data.records.filter(r=>validBackup(r)&&!ids.has(r.id));const skip=data.records.length-add.length;if(!add.length){toastMsg('새로 추가할 기록이 없어요.');return;}if(!confirm(`새 기록 ${add.length}개를 추가할 수 있어요.\n이미 있는 기록 ${skip}개는 건너뛰어요.\n\n추가할까요?`))return;const normal=add.map(r=>({id:r.id,amount:Number(r.amount),date:r.date,title:typeof r.title==='string'?r.title.slice(0,60):'',memo:typeof r.memo==='string'?r.memo.slice(0,140):'',category:CATS.includes(r.category)?r.category:'',photo:fromData(r.photo),createdAt:r.createdAt||new Date().toISOString(),updatedAt:r.updatedAt||new Date().toISOString()}));for(const r of normal)await putRecord(r);records.push(...normal);for(const [m,id] of Object.entries(data.featured||{})){if(!state.featured[m]&&normal.some(r=>r.id===id&&recordMonth(r)===m))state.featured[m]=id;}await setSetting(FEATURED,state.featured);render();toastMsg(`새 기록 ${normal.length}개를 추가했어요.`);}catch(ex){console.error(ex);toastMsg('이 파일은 이 앱의 기록 백업 파일이 아닌 것 같아요.');}}
function validBackup(r){return r&&typeof r.id==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(r.date)&&Number.isSafeInteger(Number(r.amount))&&Number(r.amount)>0;}
function isQuota(e){return e?.name==='QuotaExceededError'||e?.name==='UnknownError';}

/* 화면 이벤트 */
document.addEventListener('click',e=>{
  if(e.target.matches('[data-close]')){closeModal();return;}
  const b=e.target.closest('[data-action]');if(!b)return;const a=b.dataset.action;
  if(a==='close')closeModal();
  if(a==='menu'){state.menu=!state.menu;render();}
  if(a==='add')openForm();
  if(a==='detail')detail(b.dataset.id);
  if(a==='edit')openForm(b.dataset.id);
  if(a==='remove-photo'){photoDraft=null;updatePhotoArea();}
  if(a==='ask-delete')deleteOne(b.dataset.id);
  if(a==='choose')choose(b.dataset.id);
  if(a==='home-month'){state.homeMonth=addMonth(state.homeMonth,Number(b.dataset.n));state.menu=false;render();}
  if(a==='cal-month'){state.calendarMonth=addMonth(state.calendarMonth,Number(b.dataset.n));state.selectedDate='';render();}
  if(a==='moment-month'){state.momentMonth=addMonth(state.momentMonth,Number(b.dataset.n));state.picker=false;render();}
  if(a==='day'){state.selectedDate=b.dataset.date;render();}
  if(a==='go-history'){state.tab='history';state.menu=false;render();}
  if(a==='go-moments'){state.tab='moments';state.momentMonth=state.homeMonth;state.menu=false;state.picker=false;render();}
  if(a==='picker'){state.picker=!state.picker;render();}
  if(a==='album'){state.momentMonth=b.dataset.month;state.picker=false;render();}
  if(a==='range')range(b.dataset.range);
  if(a==='category'){state.filter.category=b.dataset.cat;render();}
  if(a==='reset')reset();
  if(a==='backup'){state.menu=false;render();backup();}
  if(a==='restore'){state.menu=false;render();restoreFile.click();}
});
document.querySelectorAll('.tab').forEach(b=>b.addEventListener('click',()=>{state.tab=b.dataset.tab;state.menu=false;state.picker=false;render();}));
restoreFile.addEventListener('change',restore);
function toastMsg(t){const el=$('#toast');el.textContent=t;el.className='toast show';clearTimeout(toastTimer);toastTimer=setTimeout(()=>el.className='toast',3000);}
