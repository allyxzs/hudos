const $ = (id) => document.getElementById(id);
const state = { socket: null, commandCount: 0, events: [], agents: [], paused: false, density: 0, lastFlow: 0, lastMetric: null };
const colors = { command: '#c1ef7c', agent: '#b99bff', api: '#61d5ff', process: '#f1a178' };
const stamp = () => new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date());
const clamp = (n, a, b) => Math.min(b, Math.max(a, n));

function lineEntry(kind, text, at = stamp()) {
  const row = document.createElement('div');
  row.className = `terminal-entry ${kind}-entry`;
  const time = document.createElement('span'); time.className = 'entry-time'; time.textContent = at;
  const symbol = document.createElement('span'); symbol.className = 'entry-symbol'; symbol.textContent = kind === 'output' ? '↳' : kind === 'error' ? '!' : '›';
  const copy = document.createElement('span'); copy.className = 'entry-copy'; copy.textContent = text;
  row.append(time, symbol, copy); $('terminal-feed').append(row); $('terminal-feed').scrollTop = $('terminal-feed').scrollHeight;
}

function runTerminal(command) {
  const value = command.trim(); if (!value) return;
  $('command-input').value = '';
  lineEntry('command', value);
  if (state.socket?.readyState === WebSocket.OPEN) state.socket.send(JSON.stringify({ type: 'command', command: value }));
  else lineEntry('error', 'stream disconnected — reconnecting…');
  state.commandCount += 1; $('command-count').textContent = `${state.commandCount} COMMAND${state.commandCount === 1 ? '' : 'S'}`;
}

function addStreamEvent(event) {
  state.events.unshift(event); state.events = state.events.slice(0, 8);
  const container = $('stream-items'); container.replaceChildren();
  for (const item of state.events.slice(0, 5)) {
    const chip = document.createElement('div'); chip.className = `event-chip ${item.kind}`;
    const dot = document.createElement('i');
    const label = document.createElement('span'); label.textContent = item.label;
    const time = document.createElement('small'); time.textContent = stampFor(item.at);
    chip.append(dot, label, time); container.append(chip);
  }
  if (!state.events.length) { const empty = document.createElement('span'); empty.className = 'stream-empty'; empty.textContent = 'NO EVENTS YET — RUN A COMMAND OR POST TO /API/EVENTS'; container.append(empty); }
  $('field-caption-text').textContent = `${itemSource(event.source)} / ${event.label}`;
  const now = Date.now(); state.events = state.events.filter(e => now - new Date(e.at).getTime() < 3000);
  state.lastFlow = state.events.length;
  $('density-value').textContent = (state.lastFlow / 3).toFixed(2);
  $('particle-value').textContent = (12480 + Math.round(event.intensity * 6720)).toLocaleString('en-US');
  visual?.pushFlow(event);
}

function stampFor(value) { return new Intl.DateTimeFormat('en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit', hour12: false }).format(new Date(value)); }
function itemSource(value='') { return String(value).split('/')[0].toUpperCase().slice(0, 16); }

function renderAgents(agents) {
  state.agents = agents || [];
  $('agent-count').textContent = String(state.agents.filter(a => a.state === 'working').length).padStart(2, '0');
  const list = $('agent-list'); list.replaceChildren();
  state.agents.forEach((agent, index) => {
    const row = document.createElement('div'); row.className = `agent-row ${agent.state === 'working' ? 'working' : ''}`;
    const number = document.createElement('span'); number.className = 'agent-index'; number.textContent = `0${index + 1}`;
    const id = document.createElement('span'); id.className = 'agent-id';
    const name = document.createElement('b'); name.textContent = agent.name;
    const role = document.createElement('small'); role.textContent = agent.task ? `${agent.role} / ${agent.task}` : agent.role;
    id.append(name, role);
    const status = document.createElement('span'); status.className = 'agent-state';
    const dot = document.createElement('i'); const word = document.createElement('span'); word.textContent = agent.state === 'working' ? 'BUSY' : 'IDLE'; status.append(dot, word);
    row.append(number, id, status); list.append(row);
  });
}

function renderMetrics(m) {
  if (!m) return;
  $('host-label').textContent = `NODE ${String(m.host || 'LOCAL').slice(0, 16).toUpperCase()}`;
  $('cpu-value').textContent = Number(m.cpu || 0).toFixed(1);
  $('cpu-bar').style.width = `${clamp(Number(m.cpu || 0), 0, 100)}%`;
  $('cpu-detail').textContent = `${Number(m.load_average || 0).toFixed(2)} avg / ${m.cores || '—'} cores`;
  $('memory-value').textContent = Number(m.memory?.percent || 0).toFixed(1);
  $('memory-bar').style.width = `${clamp(Number(m.memory?.percent || 0), 0, 100)}%`;
  $('memory-detail').textContent = `${(Number(m.memory?.used || 0) / 1e9).toFixed(1)} / ${(Number(m.memory?.total || 0) / 1e9).toFixed(1)} GB`;
  $('process-pid').textContent = m.process?.pid || '—';
  $('process-rss').textContent = `${(Number(m.process?.rss || 0) / 1e6).toFixed(1)} MB`;
  $('uptime-value').textContent = formatUptime(Number(m.uptime || 0));
  $('platform-value').textContent = String(m.platform || '—').toUpperCase();
}

function handleMetricFlow(m) {
  const cpu=Number(m.cpu||0),memory=Number(m.memory?.percent||0),prior=state.lastMetric;
  state.lastMetric={cpu,memory};
  if(!prior)return;
  const delta=Math.max(Math.abs(cpu-prior.cpu),Math.abs(memory-prior.memory));
  if(delta<3.5)return;
  addStreamEvent({type:'flow',kind:'process',source:'host/metrics',label:`host load shifted · ${cpu.toFixed(1)}% CPU`,intensity:clamp(delta/30,.08,.42),tokens:0,at:new Date().toISOString()});
}

function formatUptime(sec) { const days = Math.floor(sec / 86400); const hours = Math.floor(sec % 86400 / 3600); const minutes = Math.floor(sec % 3600 / 60); return `${days ? `${days}d ` : ''}${String(hours).padStart(2, '0')}h ${String(minutes).padStart(2, '0')}m`; }

function connect() {
  const scheme = location.protocol === 'https:' ? 'wss:' : 'ws:';
  const socket = new WebSocket(`${scheme}//${location.host}/stream`); state.socket = socket;
  $('stream-state').textContent = 'CONNECTING';
  socket.addEventListener('open', () => { $('stream-state').textContent = 'STREAM OPEN'; $('stream-state').classList.add('connected'); });
  socket.addEventListener('message', message => {
    try {
      const event = JSON.parse(message.data);
      if (event.type === 'hello') { renderMetrics(event.metrics); state.lastMetric={cpu:event.metrics.cpu,memory:event.metrics.memory?.percent}; renderAgents(event.agents); }
      if (event.type === 'metric') { renderMetrics(event.data); handleMetricFlow(event.data); }
      if (event.type === 'agent_update') renderAgents(event.agents);
      if (event.type === 'flow') addStreamEvent(event);
      if (event.type === 'command_result') {
        if (event.clear) { $('terminal-feed').replaceChildren(); lineEntry('system', 'transcript cleared'); }
        else if (event.output) for (const line of event.output.split('\n')) lineEntry(line.startsWith('Unknown command') ? 'error' : 'output', line, stampFor(event.at));
      }
    } catch { lineEntry('error', 'unreadable stream packet'); }
  });
  socket.addEventListener('close', () => { $('stream-state').textContent = 'RECONNECTING'; $('stream-state').classList.remove('connected'); setTimeout(connect, 1600); });
  socket.addEventListener('error', () => socket.close());
}

class FlowField {
  constructor(canvas) {
    this.canvas = canvas; this.gl = canvas.getContext('webgl', { alpha: false, antialias: true, powerPreference: 'high-performance' });
    this.energy = 0; this.kind = 0; this.pointer = [0, 0]; this.pointerForce = 0; this.time = 0; this.paused = false; this.fallback = !this.gl;
    this.reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (this.gl) this.initGL(); else { $('fallback-note').hidden = false; this.init2D(); }
    this.observeSize();
    canvas.addEventListener('pointermove', e => { const r=canvas.getBoundingClientRect(); this.pointer=[(e.clientX-r.left)/r.width*2-1,1-(e.clientY-r.top)/r.height*2]; this.pointerForce=1; });
    canvas.addEventListener('pointerleave', () => this.pointerForce=0);
    requestAnimationFrame(this.draw.bind(this));
  }
  shader(type, source) { const gl=this.gl, shader=gl.createShader(type); gl.shaderSource(shader,source); gl.compileShader(shader); if(!gl.getShaderParameter(shader,gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(shader)); return shader; }
  initGL() {
    const gl=this.gl;
    const vertex=`attribute vec3 aSeed; attribute float aBand; uniform float uTime; uniform float uEnergy; uniform float uAspect; uniform vec2 uPointer; uniform float uPointerForce; uniform float uKind; uniform float uReduced; varying vec3 vColor; varying float vAlpha;\nvoid main(){float pace=mix(1.0,0.35,uReduced);float t=uTime*pace*(0.15+0.055*aBand);float lane=mod(aBand,3.0);float angle=aSeed.x*6.2831853+t*(lane==1.0?-0.32:0.26)+sin(t*0.7+aSeed.z*8.0)*0.12;float r=0.12+aSeed.y*(0.34+uEnergy*0.26)+sin(t*1.7+aSeed.x*9.0)*0.035;float twist=angle+sin(r*8.0-t*1.1)*0.28;vec2 p=vec2(cos(twist)*r,sin(twist)*r*0.76);float d=length(p-uPointer);vec2 push=normalize(p-uPointer+vec2(0.0001))*exp(-d*4.0)*uPointerForce*0.11;p+=push;p.x/=uAspect;gl_Position=vec4(p,0.0,1.0);gl_PointSize=1.0+aSeed.z*2.2+uEnergy*1.1;float flicker=0.58+0.42*sin(t*2.1+aSeed.x*31.0);float fade=0.55+0.45*(1.0-aSeed.y);vec3 violet=vec3(0.70,0.58,1.0);vec3 blue=vec3(0.27,0.79,1.0);vec3 amber=vec3(1.0,0.53,0.34);vec3 base=lane<1.0?mix(violet,blue,aSeed.z*0.45):lane<2.0?mix(blue,amber,aSeed.z*0.32):mix(amber,violet,aSeed.z*0.5);vec3 signal=uKind<0.5?vec3(0.76,0.94,0.48):uKind<1.5?vec3(0.73,0.61,1.0):uKind<2.5?vec3(0.38,0.84,1.0):vec3(1.0,0.55,0.35);vColor=mix(base,signal,clamp(uEnergy*0.42,0.0,0.42));vAlpha=flicker*fade*(0.20+uEnergy*0.42);}`;
    const fragment=`precision mediump float; varying vec3 vColor; varying float vAlpha; void main(){vec2 q=gl_PointCoord-0.5;float d=length(q);float a=(1.0-smoothstep(0.12,0.5,d))*vAlpha;if(a<0.015)discard;gl_FragColor=vec4(vColor*a,a);}`;
    const program=gl.createProgram(); gl.attachShader(program,this.shader(gl.VERTEX_SHADER,vertex)); gl.attachShader(program,this.shader(gl.FRAGMENT_SHADER,fragment)); gl.linkProgram(program); if(!gl.getProgramParameter(program,gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(program));
    this.program=program; gl.useProgram(program); this.attrs={seed:gl.getAttribLocation(program,'aSeed'),band:gl.getAttribLocation(program,'aBand')}; this.uniforms={time:gl.getUniformLocation(program,'uTime'),energy:gl.getUniformLocation(program,'uEnergy'),aspect:gl.getUniformLocation(program,'uAspect'),pointer:gl.getUniformLocation(program,'uPointer'),pointerForce:gl.getUniformLocation(program,'uPointerForce'),kind:gl.getUniformLocation(program,'uKind'),reduced:gl.getUniformLocation(program,'uReduced')};
    const count=14800, seeds=new Float32Array(count*3), bands=new Float32Array(count);
    let seed=982451653; const rand=()=>{seed=(seed*16807)%2147483647;return(seed-1)/2147483646;};
    for(let i=0;i<count;i++){seeds[i*3]=rand();seeds[i*3+1]=rand();seeds[i*3+2]=rand();bands[i]=i%3;}
    const sb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,sb);gl.bufferData(gl.ARRAY_BUFFER,seeds,gl.STATIC_DRAW);gl.enableVertexAttribArray(this.attrs.seed);gl.vertexAttribPointer(this.attrs.seed,3,gl.FLOAT,false,0,0);
    const bb=gl.createBuffer();gl.bindBuffer(gl.ARRAY_BUFFER,bb);gl.bufferData(gl.ARRAY_BUFFER,bands,gl.STATIC_DRAW);gl.enableVertexAttribArray(this.attrs.band);gl.vertexAttribPointer(this.attrs.band,1,gl.FLOAT,false,0,0);
    this.count=count; gl.enable(gl.BLEND);gl.blendFunc(gl.SRC_ALPHA,gl.ONE);gl.clearColor(0.02,0.025,0.03,1);gl.viewport(0,0,gl.canvas.width,gl.canvas.height);
  }
  init2D() { this.ctx=this.canvas.getContext('2d');this.fallbackPoints=Array.from({length:1100},()=>({a:Math.random()*Math.PI*2,r:Math.random(),s:Math.random(),lane:Math.floor(Math.random()*3)})); }
  observeSize() { const resize=()=>{const dpr=Math.min(window.devicePixelRatio||1,1.75),r=this.canvas.getBoundingClientRect();this.canvas.width=Math.max(1,Math.round(r.width*dpr));this.canvas.height=Math.max(1,Math.round(r.height*dpr));if(this.gl)this.gl.viewport(0,0,this.canvas.width,this.canvas.height);};new ResizeObserver(resize).observe(this.canvas);window.addEventListener('resize',resize);resize(); }
  pushFlow(event) { this.energy=Math.min(1.5,this.energy+0.24+event.intensity*0.65);this.kind=['command','agent','api','process'].indexOf(event.kind);this.pointerForce=Math.max(this.pointerForce,0.4); }
  draw() { requestAnimationFrame(this.draw.bind(this));const step=this.reduced?0.003:0.009;if(!this.paused)this.time+=step;this.energy*=this.paused?0.996:0.992;this.pointerForce*=0.974;if(this.gl)this.drawGL();else this.draw2D(); }
  drawGL() { const gl=this.gl;gl.clear(gl.COLOR_BUFFER_BIT);gl.useProgram(this.program);gl.uniform1f(this.uniforms.time,this.time);gl.uniform1f(this.uniforms.energy,this.energy);gl.uniform1f(this.uniforms.aspect,this.canvas.width/this.canvas.height);gl.uniform2fv(this.uniforms.pointer,this.pointer);gl.uniform1f(this.uniforms.pointerForce,this.pointerForce);gl.uniform1f(this.uniforms.kind,this.kind);gl.uniform1f(this.uniforms.reduced,this.reduced?1:0);gl.drawArrays(gl.POINTS,0,this.count); }
  draw2D() { const c=this.ctx,w=this.canvas.width,h=this.canvas.height;if(!c)return;c.fillStyle='#050607';c.fillRect(0,0,w,h);const cx=w/2,cy=h/2,scale=Math.min(w,h)*.43;for(const p of this.fallbackPoints){const a=p.a+this.time*(p.lane===1?-.32:.26)+Math.sin(this.time+p.s*8)*.1,r=(.12+p.r*(.34+this.energy*.25))*scale;const x=cx+Math.cos(a)*r,y=cy+Math.sin(a)*r*.76;const palette=['#b99bff','#61d5ff','#f1a178'];c.globalAlpha=.25+this.energy*.3;c.fillStyle=palette[p.lane];c.fillRect(x,y,1.5+p.s*1.2,1.5+p.s*1.2);}c.globalAlpha=1; }
}

let visual;
try { visual = new FlowField($('flow-canvas')); }
catch (error) { console.warn('WebGL renderer unavailable:', error);const old=$('flow-canvas');const replacement=document.createElement('canvas');replacement.id='flow-canvas';replacement.setAttribute('aria-label','Campo 2D de partículas reativo aos eventos');old.replaceWith(replacement);visual=new FlowFieldFallback(replacement); }

function wireUI() {
  $('command-form').addEventListener('submit', e => { e.preventDefault();runTerminal($('command-input').value); });
  document.addEventListener('click', e => { const button=e.target.closest('[data-command]');if(button)runTerminal(button.dataset.command); });
  document.addEventListener('keydown', e => { if((e.metaKey||e.ctrlKey)&&e.key.toLowerCase()==='k'){e.preventDefault();$('command-input').focus();} });
  $('pause-button').addEventListener('click',()=>{visual.paused=!visual.paused;$('pause-button').querySelector('span:last-child').textContent=visual.paused?'RESUME FIELD':'PAUSE FIELD';$('pause-button').querySelector('.pause-icon').textContent=visual.paused?'▶':'Ⅱ';});
  $('fullscreen-button').addEventListener('click',async()=>{try{if(!document.fullscreenElement)await document.documentElement.requestFullscreen();else await document.exitFullscreen();}catch{showToast('Fullscreen is unavailable in this browser.');}});
  setInterval(()=>{$('clock').textContent=stamp();},250);
}
function showToast(text){const node=document.createElement('div');node.className='toast';node.textContent=text;$('toast-region').append(node);setTimeout(()=>node.remove(),2500);}

wireUI();
connect();
setInterval(()=>{const now=Date.now();state.events=state.events.filter(e=>now-new Date(e.at).getTime()<3000);$('density-value').textContent=(state.events.length/3).toFixed(2);},500);

// A rare shader failure must not strand the screen; the fallback keeps the orbit visible in 2D.
function FlowFieldFallback(canvas) {
  this.canvas=canvas;this.ctx=canvas.getContext('2d');this.paused=false;this.energy=.05;this.time=0;this.points=Array.from({length:900},()=>({a:Math.random()*6.28,r:Math.random(),lane:Math.floor(Math.random()*3)}));
  $('fallback-note').hidden=false;new ResizeObserver(()=>{const d=Math.min(devicePixelRatio||1,1.5),r=canvas.getBoundingClientRect();canvas.width=Math.round(r.width*d);canvas.height=Math.round(r.height*d);}).observe(canvas);
  this.pushFlow=e=>{this.energy=Math.min(1,this.energy+e.intensity*.5);};
  const draw=()=>{requestAnimationFrame(draw);if(!this.paused)this.time+=.006;this.energy*=.993;const c=this.ctx,w=canvas.width,h=canvas.height; c.fillStyle='#050607';c.fillRect(0,0,w,h);for(const p of this.points){const a=p.a+this.time*(p.lane===1?-.32:.25),r=(.12+p.r*(.35+this.energy*.28))*Math.min(w,h)*.43;c.globalAlpha=.25+this.energy*.35;c.fillStyle=['#b99bff','#61d5ff','#f1a178'][p.lane];c.fillRect(w/2+Math.cos(a)*r,h/2+Math.sin(a)*r*.76,2,2);}c.globalAlpha=1;};draw();
}
