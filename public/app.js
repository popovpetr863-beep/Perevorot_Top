const socket=io();
let state=null,timer=null;
const $=id=>document.getElementById(id);
const esc=x=>String(x??'').replace(/[&<>"']/g,m=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[m]));
const ROLE={Duke:{ru:'Герцог',icon:'♜',ability:'Берёт 3 монеты.'},Assassin:{ru:'Убийца',icon:'🗡️',ability:'Убивает игрока за 3 монеты.'},Captain:{ru:'Капитан',icon:'⚓',ability:'Крадёт до 2 монет.'},Ambassador:{ru:'Посол',icon:'♢',ability:'Смотрит карту и меняет её или обменивает 2 карты.'},Contessa:{ru:'Графиня',icon:'👑',ability:'Блокирует убийство.'}};
function setStatus(x){$('status').textContent=x||''}
function enter(r){if(!r.ok)return setStatus(r.error);$('lobby').hidden=true;$('game').hidden=false;history.replaceState(null,'',`?room=${r.code}`)}
$('create').onclick=()=>socket.emit('create',{name:$('name').value},enter);
$('join').onclick=()=>socket.emit('join',{name:$('name').value,code:$('code').value},enter);
$('start').onclick=()=>socket.emit('start');
$('copy').onclick=async()=>{await navigator.clipboard.writeText(location.href);$('copy').textContent='✓ Скопировано';setTimeout(()=>$('copy').textContent='🔗 Ссылка',1500)};
const qs=new URLSearchParams(location.search);if(qs.get('room'))$('code').value=qs.get('room').toUpperCase();
function me(){return state?.me}
function isMyTurn(){return state?.started&&state.players[state.turn]?.id===state.me.id}
function roleName(r){return ROLE[r]?.ru||r}
function roleCard(c,click=''){return `<div class="card ${c.alive?'':'dead'}" ${click?`onclick="${click}"`:''}><div class="eye">${c.alive?'♢':'×'}</div><div class="role">${ROLE[c.role]?.icon||'?' } ${esc(roleName(c.role))}</div><div class="ability">${esc(ROLE[c.role]?.ability||'')}</div></div>`}
function render(){if(!state)return;$('room').textContent=state.code;$('count').textContent=state.players.length+'/6';$('start').hidden=!(state.host===state.me.id&&!state.started&&state.players.length>=2);let turn=state.started?state.players[state.turn]:null;$('turn').textContent=turn?(turn.id===state.me.id?'ВАШ ХОД':`ХОД: ${esc(turn.name)}`):state.winner?`ПОБЕДИТЕЛЬ: ${esc(state.winner)}`:'ЖДЁМ ИГРОКОВ';renderPlayers();renderLog();renderGame();renderNotice();startTimer()}
function renderPlayers(){const turnId=state.players[state.turn]?.id;$('players').innerHTML=state.players.map(p=>`<div class="player ${p.id===state.me.id?'me ':''}${p.id===turnId?'turnplayer':''}"><div class="name"><b>${esc(p.name)}</b><span>${p.id===state.host?'👑':''}${!p.alive?' ☠️':''}</span></div><div class="coins">🪙 ${p.coins}</div><div class="mini">${p.id===state.me.id?state.me.cards.filter(c=>c.alive).length+' живых карт':'2 карты · роли скрыты'}</div></div>`).join('')}
function renderLog(){const el=$('log');el.innerHTML=state.log.map(x=>`<div class="logline">${esc(x)}</div>`).join('');el.scrollTop=el.scrollHeight}
function renderGame(){const q=state.pending;let board='';if(!state.started&&!state.winner){board='<div class="deck">♛</div><div class="tablemark">ЖДЁМ НАЧАЛА ПАРТИИ</div><div class="statusline">Минимум 2 игрока. Хозяин комнаты нажмёт «Начать игру».</div>'}else if(state.winner){board=`<div class="deck">🏆</div><h2>${esc(state.winner)}</h2><div class="statusline">Партия завершена.</div>`}else{board='<div class="deck">♛</div><div class="tablemark">ПЕРЕВОРОТ</div><div class="statusline">Ход принадлежит одному игроку. Остальные следят за столом и могут бросить вызов.</div>'}$('board').innerHTML=board;
 $('hand').innerHTML=state.me.cards.filter(c=>c.alive||state.me.id===state.me.id).map(c=>roleCard(c)).join('');
 if(q?.action==='exchange'&&q.phase==='exchangeSelect'&&q.isActor){$('hand').innerHTML=state.me.cards.filter(c=>c.alive).map(c=>roleCard(c,`toggleKeep('${c.id}')`)).join('')}
 renderActions();}
let kept=new Set();
function renderActions(){const q=state.pending;const actor=state.me.id===state.players[state.turn]?.id;let html='';
 if(q){
   if(q.phase==='challenge'&&q.actor!==state.me.id){html+=`<button class="danger" onclick="challenge()">❗ Не верю</button>`}
   if(q.phase==='selectView'&&q.isActor){html+='<div class="statusline">Выберите карту цели для просмотра:</div>';html+=`<div class="targetgrid">${targetCards(q.target)}</div>`}
   if(q.phase==='viewResult'&&q.isActor){html+=`<div class="notice">Вы увидели: <b>${esc(roleName(q.preview?.role))}</b>. Карта будет заменена после окна вызова.</div>`}
   if(q.action==='assassinate'&&q.phase==='target'&&q.target===state.me.id){html+=`<button onclick="contessa()">👑 Использовать Графиню</button>`;html+=`<div class="statusline">${q.revealNeeded===2?'Вскройте две карты: выберите их по очереди.':'Выберите карту для вскрытия.'}</div>`;html+=myRevealButtons(q.revealNeeded||1)}
   if(q.action==='assassinate'&&q.phase==='target'&&q.target===state.me.id&&q.challenged){html+='<div class="statusline">Вызов был проверен. Теперь вскройте две карты.</div>'}
   if(q.action==='coup'&&q.phase==='target'&&q.target===state.me.id){html+='<div class="statusline">Выберите карту, которую вскрыть:</div>';html+=myRevealButtons(1)}
   if(q.action==='exchange'&&q.phase==='exchangeSelect'&&q.isActor){html+=`<div class="statusline">Выберите ровно 2 карты, которые хотите оставить.</div><button class="goldish" onclick="confirmExchange()">Оставить выбранные</button>`}
 }else if(actor&&state.started){
   html+=`<div class="actiongroup"><button onclick="incomeMenu()">🪙 Взять монеты</button><button class="danger" onclick="chooseTarget('assassinate')">🗡️ Убить за 3</button><button class="danger" onclick="chooseTarget('coup')" ${state.me.coins<7?'disabled':''}>💥 Убить за 7</button><button onclick="chooseTarget('steal')">⚓ Украсть 2</button><button onclick="chooseTarget('view')">👁️ Посмотреть карту</button><button onclick="startExchange()">🔄 Обменять 2 карты</button></div>`
 }
 $('actions').innerHTML=html}
function targetCards(id){const p=state.players.find(x=>x.id===id);return (p?.cards||[]).filter(c=>c.alive).map(c=>`<button class="targetbtn" onclick="viewCard('${c.id}')">Карта ${esc(c.id.slice(-3))}</button>`).join('')}
function myRevealButtons(n){return `<div class="choicecards">${state.me.cards.filter(c=>c.alive).map(c=>roleCard(c,`reveal('${c.id}')`)).join('')}</div>`}
function incomeMenu(){$('actions').innerHTML='<div class="actiongroup"><button onclick="income(1)">+1 монета</button><button onclick="income(2)">+2 монеты</button><button class="goldish" onclick="income(3)">+3 монеты <small>(Герцог)</small></button></div>'}
function income(n){socket.emit('action',{action:'income'+n})}
function chooseTarget(action){const candidates=state.players.filter(p=>p.id!==state.me.id&&p.alive);$('actions').innerHTML=`<div class="statusline">Выберите цель:</div><div class="targetgrid">${candidates.map(p=>`<button class="targetbtn" onclick="doTarget('${action}','${p.id}')">${esc(p.name)} · 🪙 ${p.coins}</button>`).join('')}</div>`}
function doTarget(action,id){socket.emit('action',{action,targetId:id})}
function startExchange(){socket.emit('action',{action:'exchange'});kept.clear()}
function toggleKeep(id){if(kept.has(id))kept.delete(id);else if(kept.size<2)kept.add(id);renderActions();$('hand').querySelectorAll('.card').forEach((x,i)=>{const c=state.me.cards.filter(c=>c.alive)[i];if(c&&kept.has(c.id))x.style.outline='3px solid #e5c06c'})}
function confirmExchange(){if(kept.size!==2)return alert('Выберите ровно две карты.');socket.emit('exchangeKeep',{ids:[...kept]})}
function challenge(){socket.emit('challenge')}
function viewCard(id){socket.emit('viewCard',{cardId:id})}
function contessa(){socket.emit('contessa')}
function revealOne(){const alive=state.me.cards.filter(c=>c.alive);if(!alive.length)return;reveal(alive[0].id)}
function reveal(id){socket.emit('reveal',{cardId:id})}
function renderNotice(){const q=state.pending;const el=$('notice');if(!q){el.hidden=true;return}el.hidden=false;let text='';if(q.phase==='challenge'){text=q.actor===state.me.id?'Ваше действие под вопросом — ждём вызов «Не верю».':'Игрок заявил роль. Вы можете нажать «Не верю».'}else if(q.phase==='selectView')text='Выберите одну из двух карт цели.';else if(q.phase==='viewResult')text=`Вы увидели карту: ${roleName(q.preview?.role)}. Остальные игроки её не видят.`;else if(q.phase==='target')text=q.target===state.me.id?'Ваш выбор: использовать Графиню или вскрыть карту.':'Цель выбирает реакцию на убийство.';else if(q.phase==='exchangeSelect')text='Вы получили две новые карты. Теперь выберите две из четырёх.';el.textContent=text}
function startTimer(){clearInterval(timer);const q=state.pending;if(!q?.expiresAt)return;timer=setInterval(()=>{if(!state?.pending?.expiresAt){clearInterval(timer);return}const left=Math.max(0,state.pending.expiresAt-Date.now());const sec=Math.ceil(left/1000);const el=$('notice');if(sec>0&&state.pending.phase==='challenge'){el.textContent+=(`  Осталось ${sec} сек.`)}if(left<=0)clearInterval(timer)},250)}
function closeModal(){$('modal').hidden=true}
socket.on('state',s=>{state=s;if(state.started||state.winner||state.players.length) {$('lobby').hidden=true;$('game').hidden=false}render()});
