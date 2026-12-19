'use strict';
const $=id=>document.getElementById(id);
const num=n=>n.toLocaleString('zh-CN');
const clock=(n,type='hm')=>{
 const s=new Date((n+28800)*1000).toISOString().replace('T',' ');
 return type==='full'?s.slice(0,19):type==='date'?s.slice(5,19):type==='time'?s.slice(11,19):s.slice(11,16);
};
const icons={
 eye:'M2 12Q12 -4 22 12Q12 28 2 12ZM15 12A3 3 0 1 0 9 12A3 3 0 1 0 15 12',
 blind:'M3 3l18 18M9 5q8-2 13 7l-3 4M5 7l-3 5q6 10 15 6M10 10q-2 5 4 4',
 info:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M12 11v6M12 7v.5',
 globe:'M22 12a10 10 0 1 1-20 0 10 10 0 1 1 20 0M2 12h20M12 2c6 4 6 16 0 20-6-4-6-16 0-20Z',
 network:'M9 3h6v6H9zM3 16h6v5H3zM15 16h6v5h-6zM12 9v4M6 16v-3h12v3',
 pulse:'M2 12h5l3-9 4 18 3-9h5',key:'M16 2a6 6 0 1 1-2 11.7L11 17H8v3H5v2H2v-5l8.4-8.4A6 6 0 0 1 16 2Zm1 5h.3',
 pause:'M8 5v14M16 5v14',play:'M6 4v16l14-8Z',close:'M6 6l12 12M18 6 6 18',
 refresh:'M21 4v6h-6M3 20v-6h6M4 9a8.5 8.5 0 0 1 15-3l2 4M3 14l2 4a8.5 8.5 0 0 0 15-3',
 logs:'M5 3h14v18H5zM9 8h6M9 12h6M9 16h4',download:'M3 15v5h18v-5M12 3v13M7 11l5 5 5-5',
 search:'M17 10a7 7 0 1 1-14 0 7 7 0 1 1 14 0M15 15l6 6',left:'M15 5l-7 7 7 7',right:'M9 5l7 7-7 7'
};
function icon(node,name){
 node.querySelector('.ui-ic')?.remove();
 node.insertAdjacentHTML('afterbegin','<svg class="ui-ic" viewBox="0 0 24 24" aria-hidden="true"><path d="'+icons[name]+'"/></svg>');
}
document.querySelectorAll('[data-icon]').forEach(n=>icon(n,n.dataset.icon));
function el(tag,cls,text){
 const node=document.createElement(tag);if(cls)node.className=cls;
 if(text!=null)node.textContent=text;return node;
}
function set(id,txt){$(id).textContent=txt}
function fill(node,...children){node.replaceChildren(...children)}
function fraction(n,all){return all?Math.round(n/all*1000)/10+'%':'—'}
async function openSession(){
 sessionStorage.removeItem('auth');
 const ticket=/^#open=([0-9a-f]{64})$/.exec(location.hash);
 if(!ticket){
  if(/^#[0-9a-f]{64}$/.test(location.hash))history.replaceState(null,'','/');
  return;
 }
 history.replaceState(null,'','/');
 sessionStorage.removeItem('sentry-session');
 const res=await fetch('/api/session',{method:'POST',headers:{Authorization:'Bearer '+ticket[1]},redirect:'error',signal:AbortSignal.timeout(12000)});
 if(!res.ok)throw Error('Session failed');
 const {value}=await res.json();
 if(!/^[0-9a-f]{64}$/.test(value))throw Error('Invalid session');
 sessionStorage.setItem('sentry-session',value);
}
let span=86400, selected='', mode='points', paused=false, masked=true;
let scope='all', dest=0;
let data=null, request=0, filtered=[], page=0, bucket=null, exactIP='', exactUser='';
const map=SentryMap.mount($('map'),select);
const place=code=>data.points.find(p=>p.code===code)?.name||'未知地区';
const service={22:'SSH',23:'Telnet',3389:'RDP',6379:'Redis'};
function address(code,province,city){
 if(!code.startsWith('CN-') && code!=='CN')return place(code);
 const p=province||'省份未知';
 if(p===city||code==='CN-HK'||code==='CN-MO')return '中国 · '+p;
 return '中国 · '+p+' · '+(city||'城市未知');
}
function portmenu(){
 const ports=$('ports');fill(ports);
 for(const n of [0,22,23,3389,6379]){
  const selectedPort=n===dest;
  const button=el('button','port-btn'+(selectedPort?' selected':''));
  button.setAttribute('aria-pressed',selectedPort);
  const total=n?(data.ports[n]||0):Object.values(data.ports).reduce((a,b)=>a+b,0);
  const lamp=el('i',n?(n===22?data.online:data.tcp)?'live':'dead':'');
  const title=n?n+' · '+service[n]:'全部端口';
  button.append(lamp,el('span','',title),el('strong','',num(total)));
  button.title=n?(n===22?data.online:data.tcp)?'本机监听中 · '+(total?'已记录非回环连接':'本时段暂无外部连接'):'本机服务未运行':'合计';
  button.onclick=()=>{dest=n;clearFilters();update()};
  ports.append(button);
 }
 for(const b of $('scope').children)b.classList.toggle('chosen',b.dataset.area===scope);
}
$('scope').onclick=e=>{
 if(!e.target.dataset.area)return;
 scope=e.target.dataset.area;select('');
};
function select(code){
 selected=code;clearFilters();update();
}
function summary(){
 const d=data,groups=selected?d.points.filter(p=>p.code===selected):d.points;
 const known=groups.filter(p=>p.lat!=null&&p.lon!=null);
 set('total',num(d.total));set('attempts',num(d.attempts));set('sources',num(d.sources));set('areas',num(known.length));
 set('perip',d.sources?'平均 '+(d.total/d.sources).toFixed(1)+' 次':'暂无来源');
 set('located',d.total?'已定位 '+fraction(known.reduce((n,p)=>n+p.count,0),d.total):'暂无定位');
 set('accounts',num(d.accounts)+' 个用户名');
 const values=d.hist.map(([x,y])=>x+y),max=Math.max(1,...values);
 const line=values.map((v,i)=>(i?'L':'M')+(110*i/(values.length-1)).toFixed(1)+' '+(30-26*v/max).toFixed(1)).join('');
 $('spark').innerHTML='<svg viewBox="0 0 112 36"><defs><linearGradient id="g" x2="0" y2="1"><stop stop-color="#4ce3c5" stop-opacity=".35"/><stop offset="1" stop-color="#4ce3c5" stop-opacity=".02"/></linearGradient></defs><path d="'+line+' V36 H0 Z" fill="url(#g)"/><path d="'+line+'" stroke="#4ce3c5" stroke-width="1.7" stroke-linejoin="round" fill="none"/></svg>';
 portmenu();map.scope(scope==='cn');map.update(d.points,selected);
 const region=$('region');
 if(!region.matches(':focus')||region.value!==selected){
  fill(region,new Option(scope==='cn'?'全部省份':'全部地区',''));
  d.points.forEach(p=>region.add(new Option(p.name,p.code)));
  if(selected&&!groups.length)region.add(new Option(selected+' · 暂无记录',selected));
  region.value=selected;
 }
 $('filter').hidden=!selected;
 $('filter').firstElementChild.textContent='当前地区 · '+(groups[0]?.name||selected);
 set('hint',selected?'已筛选 · '+(groups[0]?.name||selected)+'　再次点击标记可取消':'选择地图标记，筛选该地区记录');
 set('edition',d.version||'Country Lite');
}
function rank(){
 if(!data)return;
 const root=$('ranking');fill(root);
 const list=mode==='points'?data.points.map(p=>[p.name,p.count,p.code]):data[mode];
 const total=mode==='points'?data.points.reduce((s,p)=>s+p.count,0):mode==='ips'?data.total:data.attempts;
 if(!list.length){root.append(el('div','empty','当前范围暂无记录'));return}
 list.slice(0,5).forEach(([raw,n,code],i)=>{
  const name=raw;
  const item=el('button','rankitem'+(code&&selected===code?' active':'')),line=el('div','rankline'),label=el('div','rankname'),numbers=el('div');
  item.title=name+' · '+num(n)+' 次';
  label.append(el('b','',(code&&code.replace(/^CN-/,''))||String(i+1).padStart(2,'0')),el('span',mode==='ips'?'mono':'',name));
  numbers.append(el('strong','',num(n)),el('em','',fraction(n,total)));
  line.append(label,numbers);
  const track=el('div','track'),ink=el('i');ink.style.width=n/list[0][1]*100+'%';track.append(ink);
  item.append(line,track);root.append(item);
  item.onclick=()=>{
   if(code){select(selected===code?'':code);return}
   clearFilters();
   trend();if(mode==='ips')exactIP=raw;else exactUser=raw;
   logTable();$('events').scrollIntoView();
  };
 });
 if(list.length<3){
  const box=el('div','focusline'),add=(title,v)=>{const r=el('div');r.append(el('span','',title),el('b','',v));box.append(r)};
  if(mode==='points'){
   const p=data.points[0];
   add('首位来源',p.name);add('独立 IP',num(p.ips));add('登录尝试占比',fraction(p.attempts,p.count));
  }else{
   add('连接总数',num(data.total));add('登录尝试',num(data.attempts));add('尝试用户名',num(data.accounts));
  }
  root.append(box);
 }
}
function trend(){
 const {hist,step,start}=data;
 const grid=$('plot'),axis=$('axis');fill(grid);fill(axis);
 const peak=Math.max(1,...hist.map(([a,b])=>a+b)),unit=Math.ceil(peak/3),limit=unit*3;
 for(let i=0;i<=3;i++){
  const row=el('div','gridline');row.style.bottom=i*100/3+'%';
  const v=unit*i;row.append(el('span','',v<1000?v:(v/1000).toFixed(1)+'k'));grid.append(row);
 }
 for(let i=0;i<=4;i++)axis.append(el('span','',clock(start+i*hist.length*step/4)));
 const hint=()=>set('readout','每 '+step/60+' 分钟 · 选择柱形查看该时段日志');hint();
 hist.forEach(([a,b],i)=>{
  const t=start+step*i,bar=el('button','col'+(bucket&&t===bucket[0]?' selected':''));
  const label=clock(t)+' – '+clock(t+step)+'　仅连接 '+num(a)+'　尝试 '+num(b);
  bar.setAttribute('aria-label',label);
  for(const v of [a,b]){const part=el('i');part.style.height=v/limit*100+'%';bar.append(part)}
  bar.onfocus=bar.onmouseenter=()=>set('readout',label);
  bar.onblur=bar.onmouseleave=hint;
  bar.onclick=()=>{
   const already=bucket&&bucket[0]===t;
   clearFilters();bucket=already?null:[t,t+step,i===hist.length-1];
   if(bucket&&!paused)togglePause(false);
   trend();logTable();$('events').scrollIntoView();
  };
  grid.append(bar);
 });
}
function clearFilters(){
 $('search').value='';$('type').value='';page=0;bucket=null;exactIP='';exactUser='';
}
function logTable(){
 if(!data)return;
 const q=$('search').value.toLowerCase().trim(),type=$('type').value;
 const desc=[exactIP,exactUser,bucket&&clock(bucket[0])+' – '+clock(bucket[1]),q,type?type==='auth'?'登录尝试':'仅连接':''].filter(Boolean);
 $('info').hidden=!desc.length;$('info').firstElementChild.textContent=desc.join(' · ');
 filtered=data.rows.filter(([ts,ip,port,user,code,province,city,dst])=>
  (!q||[ip,user,place(code),code,address(code,province,city),String(dst),service[dst]].some(v=>v.toLowerCase().includes(q)))&&
  (!type||!!user===(type==='auth'))&&(!exactIP||exactIP===ip)&&(!exactUser||exactUser===user)&&
  (!bucket||ts>=bucket[0]&&(ts<bucket[1]||bucket[2]&&ts===bucket[1])));
 const pages=Math.max(1,Math.ceil(filtered.length/10));page=Math.min(Math.max(page,0),pages-1);
 const body=$('list');fill(body);
 for(const [ts,ip,port,user,code,province,city,dst,note] of filtered.slice(page*10,page*10+10)){
  const row=el('tr'),addr=el('td'),chip=el('td'),action=el('td');
  const link=el('button','ip',ip),detail=el('button','detail','详情');
  link.onclick=detail.onclick=()=>inspect(ip);
  addr.append(link);chip.append(el('span','tag'+(user?' auth':''),user?'登录尝试':'仅连接'));action.append(detail);
  const loc=el('td','location',address(code,province,city));
  if(note){const mark=el('button','geonote',note.includes('分歧')?'库间有分歧':'补充');mark.title=note;mark.onclick=()=>inspect(ip);loc.append(mark)}
  row.append(el('td','',clock(ts,'date')),addr,loc,el('td','',port),el('td','target',dst+' · '+service[dst]),el('td','',user||'—'),chip,action);body.append(row);
 }
 if(!filtered.length){
  const row=el('tr'),cell=el('td','empty',data.total?'最近记录中没有匹配的事件':'当前范围暂无连接');
  cell.colSpan=8;row.append(cell);body.append(row);
 }
 set('n',num(filtered.length));set('recordcount',data.total>data.rows.length?'仅显示最近 '+num(data.rows.length)+' 条中的匹配项':'共 '+num(filtered.length)+' 条记录');
 set('page',(page+1)+' / '+pages);
 $('csv').disabled=!filtered.length;$('prev').disabled=page===0;$('next').disabled=page>=pages-1;
}

function show(title,...nodes){
 set('dialogTitle',title);fill($('inside'),...nodes);
 if(!$('dialog').open)$('dialog').showModal();
}
function inspect(ip){
 const list=data.rows.filter(r=>r[1]===ip),names=list.map(r=>r[3]).filter(Boolean);
 if(!list.length)return;
 const dl=el('dl'),code=list[0][4];for(const [title,v] of [
 ['来源 IP',ip],['属地',address(code,list[0][5],list[0][6])],['定位说明',list[0][8]||(code.startsWith('CN-')?'离线省市库 · 仅供参考':'离线国家和地区库')],['目标端口',[...new Set(list.map(r=>r[7]))].join('、')],
 ['最近记录中的活动',num(list.length)+' 次连接，'+num(names.length)+' 次登录尝试'],
 ['最早记录 / 最近记录 (UTC+8)',clock(list.at(-1)[0],'date')+' — '+clock(list[0][0],'date')],
 ['尝试用户名',[...new Set(names)].slice(0,20).join('、')||'未记录到用户名']]){
  dl.append(el('dt','',title),el('dd','',v));
 }
 const btn=el('button','btn','只看此 IP 的记录');
 btn.onclick=()=>{$('dialog').close();clearFilters();exactIP=ip;trend();logTable();$('events').scrollIntoView()};
 show('来源详情',dl,btn);

}
function csv(){
 if(!masked&&!confirm('文件将包含来源 IP 和尝试用户名。确认导出原始信息吗？'))return;
 const quote=v=>{
  let s=String(v).replace(/[\r\n]/g,' ');
  if(/^[=+\-@\t]/.test(s))s="'"+s;
  return '"'+s.replaceAll('"','""')+'"';
 };
 const records=[['时间(UTC+8)','来源IP','国家/地区','省级行政区','城市','来源端口','目标端口','尝试用户名','事件类型','定位说明'],
 ...filtered.map(([t,ip,p,u,c,prov,city,dst,note])=>[clock(t,'full'),ip,c==='CN'||c.startsWith('CN-')?'中国':place(c),prov||'',city||'',p,dst,u,u?'登录尝试':'仅连接',note])];
 const url=URL.createObjectURL(new Blob(['\uFEFF',records.map(r=>r.map(quote).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'}));
 const a=el('a');a.href=url;a.download='sentry-'+data.now+(masked?'-masked':'')+'.csv';a.click();setTimeout(()=>URL.revokeObjectURL(url),4000);
}
function status(ok,label){
 $('health').classList.toggle('up',ok);$('health').lastElementChild.textContent=label;
}
function sync(){
 if(data)set('sync',clock(data.now,'time')+' 更新 · '+(paused?'已暂停':'每 15 秒'));
}
function resetMask(){
 const b=$('mask');b.title=masked?'显示来源 IP 和用户名':'隐藏来源 IP 和用户名';b.setAttribute('aria-label',b.title);
 $('search').placeholder=masked?'搜索别名、省市、端口':'搜索 IP、省市、用户名';
 b.setAttribute('aria-pressed',masked);icon(b,masked?'blind':'eye');
}
function clearIdentities(){
 clearFilters();$('dialog').close();fill($('inside'));
 if(data){data.rows=[];data.ips=[];data.names=[];rank();logTable();trend()}
}
function togglePause(refresh=true){
 paused=!paused;
 set('pause',paused?'继续刷新':'自动刷新');icon($('pause'),paused?'play':'pause');
 $('pause').setAttribute('aria-pressed',paused);sync();
 if(!paused&&refresh){bucket=null;update()}
}
async function update(){
 const id=++request;
 try{
  const session=sessionStorage.getItem('sentry-session');
  if(!session)throw Error('401');
  const res=await fetch('/api/'+span+'?scope='+scope+'&dest='+dest+(selected?'&country='+selected:'')+(masked?'':'&reveal=1'),{headers:{Authorization:'Bearer '+session},redirect:'error',signal:AbortSignal.timeout(13000)});
  if(!res.ok)throw Error(String(res.status));
  const d=await res.json();if(request!==id)return;
  if(d.masked!==masked)throw Error('Unexpected privacy mode');
  data=d;
  status(d.online&&d.tcp,d.online&&d.tcp?'蜜罐在线':d.online||d.tcp?'部分离线':'蜜罐已停止');
  $('warn').hidden=!d.partial;set('warn','已达到统计上限，仅显示最近 60,000 条连接。');
  sync();summary();rank();trend();logTable();
 }catch(e){
  if(request!==id)return;
  if(e.message==='401'){
   sessionStorage.removeItem('sentry-session');
   masked=true;resetMask();clearIdentities();
  }
  status(false,'刷新失败');$('warn').hidden=false;
  set('warn',e.message==='401'?'请双击 HoneyPot.cmd 重新打开看板。':'未能更新数据，请检查 SSH 隧道。页面保留上次成功读取的结果。');
  if(data){
   scope=data.scope;dest=data.dest;span=data.now-data.start;selected=data.country||'';$('region').value=selected;
   for(const b of $('range').children)b.classList.toggle('chosen',+b.dataset.s===span);
  }
 }
}
$('range').onclick=e=>{
 if(!e.target.dataset.s)return;
 for(const b of $('range').children)b.classList.toggle('chosen',b===e.target);
 span=Number(e.target.dataset.s);clearFilters();update();
};
$('modes').onclick=e=>{
 if(!e.target.dataset.mode)return;
 for(const b of $('modes').children)b.classList.toggle('chosen',b===e.target);
 mode=e.target.dataset.mode;$('ranking').scrollTop=0;rank();
};
$('region').onchange=e=>select(e.target.value);$('clear').onclick=()=>select('');
$('mask').onclick=()=>{masked=!masked;resetMask();clearIdentities();update()};
$('help').onclick=()=>show('统计说明',$('docs').content.cloneNode(true));$('dismiss').onclick=()=>$('dialog').close();
$('refresh').onclick=()=>{bucket=null;update()};$('pause').onclick=()=>togglePause();
$('search').oninput=$('type').onchange=()=>{page=0;logTable()};
$('prev').onclick=()=>{page--;logTable()};$('next').onclick=()=>{page++;logTable()};
$('restore').onclick=()=>{clearFilters();trend();logTable()};$('csv').onclick=csv;
const links=document.querySelectorAll('nav a');
window.addEventListener('scroll',()=>{
 const bottom=window.scrollY>80&&($('events').getBoundingClientRect().top<120||window.scrollY+window.innerHeight>=document.documentElement.scrollHeight-3);
 links[0].classList.toggle('active',!bottom);links[1].classList.toggle('active',bottom);
},{passive:true});
function tick(){if(!document.hidden&&!paused&&!$('dialog').open)update()}
async function start(){
 resetMask();
 try{await openSession()}catch{
  status(false,'启动失败');$('warn').hidden=false;
  set('warn','请检查 SSH 隧道，并双击 HoneyPot.cmd 重新打开看板。');return;
 }
 await update();setInterval(tick,15000);document.addEventListener('visibilitychange',tick);
}
start();
