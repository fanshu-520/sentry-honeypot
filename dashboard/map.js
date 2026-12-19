// Natural Earth public-domain vector data, stored locally in world.json.
(() => {
  'use strict';
  const ns = 'http://www.w3.org/2000/svg';
  const W = 7200, H = 2840;
  const clamp = (x, low, high) => Math.max(low, Math.min(x, high));
  const format = n => (+n || 0).toLocaleString('zh-CN');
  const xy = p => [(180 + +p.lon) * 20, (84 - +p.lat) * 20];
  function svg(tag, attributes = {}) {
    const node = document.createElementNS(ns, tag);
    for (const [k, v] of Object.entries(attributes)) node.setAttribute(k, v);
    return node;
  }
  function mount(root, onSelect) {
    root.classList.add('sg-map');
    root.innerHTML = `
      <div class="sg-view">
        <svg class="sg-svg" aria-label="连接来源分布，可拖动并缩放地图" role="group" tabindex="0">
          <g class="sg-grid"></g><g class="sg-land"></g><g class="sg-dots"></g>
        </svg>
        <div class="sg-tools">
          <button type="button" aria-label="放大" title="放大"><svg viewBox="0 0 20 20"><path d="M4 10H16 M10 4V16"/></svg></button>
          <button type="button" aria-label="缩小" title="缩小"><svg viewBox="0 0 20 20"><path d="M4 10H16"/></svg></button>
          <button type="button" aria-label="重置视图" title="重置视图"><svg viewBox="0 0 20 20"><circle cx="10" cy="10" r="6"/><circle cx="10" cy="10" r="1.5"/><path d="M10 1V4 M10 16V19 M1 10H4 M16 10H19"/></svg></button>
        </div>
        <div class="sg-tip" hidden role="tooltip"></div>
        <div class="sg-state" role="status" hidden></div>
      </div>
      <div class="sg-key"><span>仅连接</span><span>含登录尝试</span><span>大小表示连接量</span>
        <small title="Natural Earth 公共领域地图数据">Natural Earth</small></div>`;
    const find = name => root.querySelector('.sg-' + name);
    const frame = find('view'), map = find('svg'), grid = find('grid'), land = find('land'),
      dots = find('dots'), tip = find('tip'), state = find('state');
    const [larger, smaller, home] = root.querySelectorAll('.sg-tools button');
    const countries = new Map(), markers = new Map(), pointers = new Map();
    let data = new Map(), selected = '', scale = 1, cx = W / 2, cy = H / 2;
    let width = 1, height = 1, unit = 1, loaded = false, error = false, hover = '';
    let drag = false, start = null, pinchDist = 0, midpoint = null;
    let cn=false;
    let gridPath = '';
    for (let x = 0; x <= W; x += 600) gridPath += 'M'+x+' -180V3330';
    for (let y = 180; y < 3300; y += 300) gridPath += 'M-180 '+y+'H7380';
    grid.append(svg('path', { d: gridPath }));
    function highlight() {
      for (const [code, node] of countries) {
        node.classList.toggle('sg-source', data.has(code));
        node.classList.toggle('sg-current', selected === code);
        node.classList.toggle('sg-over', hover === code);
      }
      for (const [code, node] of markers) {
        node.classList.toggle('sg-focus', hover === code || selected === code);
        node.classList.toggle('sg-dim', !!selected && selected !== code && hover !== code);
        node.setAttribute('aria-pressed', code === selected);
      }
    }
    function closeTip() {
      tip.hidden = true;
      if (hover) { hover = ''; highlight(); }
    }
    function showTip(code, x, y) {
      const p = data.get(code);
      if (!p) return closeTip();
      if (hover !== code) {
        const title = document.createElement('strong'), sub = document.createElement('div');
        title.textContent = p.name + ' · ' + format(p.count) + ' 次连接';
        sub.textContent = format(p.ips) + ' 个 IP　' + format(p.attempts) + ' 次登录尝试';
        tip.replaceChildren(title, sub);
        tip.hidden = false;
        hover = code;
        highlight();
      }
      tip.style.left = clamp(x + 15, 5, width - tip.offsetWidth - 5) + 'px';
      tip.style.top = clamp(y < tip.offsetHeight+16 ? y+14 : y-tip.offsetHeight-10, 5, height-tip.offsetHeight-5) + 'px';
    }
    function labels() {
      if(!cn)return;
      const list=[...markers].map(([code,node])=>{
        const p=data.get(code),[x,y]=xy(p);
        return {p,node,x:(x-cx)/unit+width/2,y:(y-cy)/unit+height/2};
      }).sort((a,b)=>(b.p.code===selected)-(a.p.code===selected)||b.p.count-a.p.count);
      const taken=list.map(({x,y})=>[x-7,y-7,x+7,y+7]);
      taken.push([width-43,0,width,110]);
      for(const {p,node,x,y} of list){
        const text=node.querySelector('text');
        text.style.display='none';
        if(x<0||y<0||x>width||y>height)continue;
        const short=p.name.replace(/(壮族自治区|回族自治区|维吾尔自治区|自治区|特别行政区|省|市)$/,'');
        const half=short.length*6+2;
        const candidates=[[0,16],[half+9,0],[-half-9,0],[0,-16],[half+5,12],[-half-5,-12],[half+5,-12],[-half-5,12]];
        for(const [dx,dy] of candidates){
          const l=x+dx-half,r=x+dx+half,t=y+dy-7,b=y+dy+7;
          if(l<3||r>width-3||t<3||b>height-3||taken.some(([a,c,d,e])=>l<d&&r>a&&t<e&&b>c))continue;
          taken.push([l,t,r,b]);
          text.textContent=short;
          text.setAttribute('x',dx);text.setAttribute('y',dy+4);
          text.style.display='block';break;
        }
      }
    }
    function redraw() {
      width = Math.max(1, frame.clientWidth);
      height = Math.max(1, frame.clientHeight);
      unit = Math.max((W+280)/width, (H+250)/height) / scale;
      const w = width*unit, h = height*unit;
      cx = w > W ? W/2 : clamp(cx, w/2-130, W-w/2+130);
      cy = h > H ? H/2 : clamp(cy, h/2-120, H-h/2+500);
      map.setAttribute('viewBox', [cx-w/2,cy-h/2,w,h].join(' '));
      for (const [code, node] of markers) {
        node.setAttribute('transform','translate('+xy(data.get(code)).join(' ')+') scale('+unit+')');
      }
      labels();
      larger.disabled = scale >= 12;
      smaller.disabled = scale <= 1;
    }
    function zoom(k, x = width/2, y = height/2) {
      const next = clamp(scale*k, 1, 12);
      cx += (x-width/2)*unit*(1-scale/next);
      cy += (y-height/2)*unit*(1-scale/next);
      scale = next;
      closeTip();
      redraw();
    }
    function reset() {
      if(cn){
        cx=5680;cy=966;
        scale=Math.max((W+280)/width,(H+250)/height)/Math.max(1390/width,835/height);
      }else{cx=W/2;cy=H/2;scale=1}
      closeTip();redraw();
    }
    function scope(flag){
      if(cn===flag)return;
      cn=flag;root.classList.toggle('china-mode',cn);reset();
    }
    function choose(code) {
      if (!data.has(code)) return;
      closeTip();
      onSelect(selected === code ? '' : code);
    }
    function update(points, code = '') {
      closeTip();
      selected = code;
      data = new Map(points.filter(p => p && p.code && p.count > 0 && p.lat != null && p.lon != null &&
        Math.abs(p.lat)<=90 && Math.abs(p.lon)<=180).map(p => [p.code,p]));
      for (const [c, node] of markers) {
        if (!data.has(c)) { node.remove(); markers.delete(c); }
      }
      const ordered = [...data.values()].sort((a,b) => b.count-a.count);
      const most = Math.log1p(ordered[0]?.count || 1);
      for (const p of ordered) {
        let node = markers.get(p.code);
        if (!node) {
          node = svg('g',{class:'sg-dot','data-code':p.code,tabindex:0,role:'button'});
          for (const cls of ['hit','wave','aura','core','pin']) node.append(svg('circle',{class:'sg-'+cls}));
          node.append(svg('text',{'class':'sg-label','text-anchor':'middle'}));
          markers.set(p.code, node);
          node.addEventListener('focus', () => {
            const [x,y] = xy(data.get(p.code));
            if (Math.abs(x-cx)>width*unit/2 || Math.abs(y-cy)>height*unit/2) {
              cx=x; cy=y; redraw();
            }
            showTip(p.code, (x-cx)/unit+width/2, (y-cy)/unit+height/2);
          });
          node.addEventListener('blur', closeTip);
        }
        const ratio = Math.log1p(p.count)/most;
        const radius = p.code.startsWith('CN-')?(cn?2.6+3.4*ratio:2.2+1.6*ratio):3.2+4.7*ratio;
        const radii = [Math.max(10, radius*1.6), radius*1.7, radius*1.55, radius, 1.8];
        node.querySelectorAll('circle').forEach((el,i)=>el.setAttribute('r',radii[i]));
        node.setAttribute('aria-label',p.name+'，'+format(p.count)+' 次连接，'+format(p.attempts)+' 次登录尝试');
        node.classList.toggle('sg-auth', p.attempts > 0);
        node.classList.toggle('sg-top', p===ordered[0]);
        if (dots.children[ordered.indexOf(p)] !== node) dots.append(node);
      }
      if (markers.has(selected)) dots.append(markers.get(selected));
      state.hidden = loaded && data.size>0;
      state.textContent = error ? '底图暂时无法加载' : loaded ? '此时段暂无可定位的来源' : '正在加载地图…';
      redraw();
      highlight();
    }
    function local(e) {
      const rect = map.getBoundingClientRect();
      return [e.clientX-rect.left, e.clientY-rect.top];
    }
    const codeAt = node => node?.closest('[data-code]')?.getAttribute('data-code');
    const distance = (a,b) => Math.hypot(a[0]-b[0],a[1]-b[1]);
    larger.onclick = () => zoom(1.55);
    smaller.onclick = () => zoom(1/1.55);
    home.onclick = reset;
    map.addEventListener('wheel',e => {
      e.preventDefault();
      zoom(Math.exp(-clamp(e.deltaY,-160,160)*0.0025),...local(e));
    },{passive:false});
    map.addEventListener('keydown',e=>{
      if (['Enter',' '].includes(e.key)) choose(codeAt(e.target));
      else if (e.key==='+' || e.key==='=') zoom(1.55);
      else if (e.key==='-') zoom(1/1.55);
      else if (e.key==='Home') reset();
      else if (e.key==='Escape') closeTip();
      else if (e.key.startsWith('Arrow')) {
        cx += 48 * unit * ((e.key==='ArrowRight')-(e.key==='ArrowLeft'));
        cy += 48 * unit * ((e.key==='ArrowDown')-(e.key==='ArrowUp'));
        redraw();closeTip();
      } else return;
      e.preventDefault();
    });
    map.addEventListener('pointerdown', e => {
      if (e.button!==0 || pointers.size>=2) return;
      const pos = local(e);
      pointers.set(e.pointerId, pos);
      map.setPointerCapture(e.pointerId);
      if (pointers.size===1) {
        drag=false;
        start={pos,code:codeAt(e.target)};
      } else {
        drag=true;
        const [a,b]=[...pointers.values()];
        pinchDist=distance(a,b);
        midpoint=[(a[0]+b[0])/2,(a[1]+b[1])/2];
      }
    });
    map.addEventListener('pointermove', e => {
      const pos=local(e), prev=pointers.get(e.pointerId);
      if (!prev) {
        if (!pointers.size && e.pointerType!=='touch') showTip(codeAt(e.target),...pos);
        return;
      }
      pointers.set(e.pointerId,pos);
      if (!drag && distance(start.pos,pos)<4) return;
      drag=true;
      closeTip();
      map.classList.add('sg-moving');
      if (pointers.size===2) {
        const [a,b]=[...pointers.values()], d=distance(a,b), m=[(a[0]+b[0])/2,(a[1]+b[1])/2];
        cx -= (m[0]-midpoint[0])*unit;
        cy -= (m[1]-midpoint[1])*unit;
        zoom(d/Math.max(1,pinchDist),...m);
        pinchDist=d;midpoint=m;
      } else {
        cx -= (pos[0]-prev[0])*unit;
        cy -= (pos[1]-prev[1])*unit;
        redraw();
      }
    });
    function release(e) {
      if (!pointers.delete(e.pointerId)) return;
      if (!pointers.size) {
        map.classList.remove('sg-moving');
        if (e.type==='pointerup' && !drag) choose(start.code);
      }
    }
    for (const ev of ['pointerup','pointercancel','lostpointercapture']) map.addEventListener(ev,release);
    map.addEventListener('pointerleave',closeTip);
    new ResizeObserver(()=>{redraw();if(cn)reset()}).observe(frame);
    update([]);
    fetch('/world.json').then(res=>{
      if (!res.ok) throw Error('地图读取失败');
      return res.json();
    }).then(world=>{
      for (const [code,d] of Object.entries(world.paths)) {
        const el=svg('path',{'data-code':code,d,'fill-rule':'evenodd'});
        countries.set(code,el);
        land.append(el);
      }
      for(const [code,d] of Object.entries(world.provinces||{})){
        const node=svg('path',{'data-code':code,d,'fill-rule':'evenodd',class:'province'});
        countries.set(code,node);land.append(node);
      }
      loaded=true;
    }).catch(()=>{error=true;}).finally(()=>update([...data.values()],selected));
    return {update,reset,scope};
  }
  window.SentryMap={mount};
})();
