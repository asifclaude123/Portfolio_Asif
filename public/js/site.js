(function(){
  const $=s=>document.querySelector(s), $$=s=>[...document.querySelectorAll(s)];
  const reduced=()=>{try{return matchMedia('(prefers-reduced-motion: reduce)').matches}catch(e){return false}};
  const WA='8801642240401';

  /* ---------- reel data (swap `img` for a `video` URL later) ---------- */
  // Reels come from /api/reels (Journey C). Last good copy is kept for offline use.
  let REELS=[];
  const escH=v=>String(v==null?'':v).replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
  const waLink=r=>'https://wa.me/'+WA+'?text='+encodeURIComponent('Hi Mahmud, I watched "'+r.t+'" and want to talk about my brand.');

  /* ---------- reel rail with infinite auto-scroll + centre focus ---------- */
  const track=$('#railTrack');
  function renderReels(){
    track.innerHTML=REELS.map((r,i)=>`<button class="tile" type="button" data-i="${i}" aria-label="Watch reel: ${escH(r.t)}">
      <img src="${escH(r.img)}" alt="" loading="lazy"><span class="ep">${escH(r.ep)}</span>
      <span class="play"><svg><use href="#i-play"/></svg></span>
      <span class="cap"><b>${escH(r.t)}</b><span>${escH(r.dur)} · Tap to watch</span></span></button>`).join('');
  }
  function autoScroll(el,scale){
    const tr=el.firstElementChild, speed=parseFloat(el.dataset.speed)||.3;
    const items=[...tr.children]; if(!items.length)return;
    for(let k=0;k<2;k++) items.forEach(n=>{const c=n.cloneNode(true);c.setAttribute('aria-hidden','true');c.tabIndex=-1;tr.appendChild(c)});
    const period=()=>tr.children[items.length].offsetLeft-tr.children[0].offsetLeft;
    let pos=0,paused=false,t;
    function focus(){
      const mid=el.scrollLeft+el.clientWidth/2;
      for(const n of tr.children){const c=n.offsetLeft+n.offsetWidth/2;const d=Math.min(1,Math.abs(c-mid)/(el.clientWidth*.55));n.style.setProperty('--s',(1.06-d*.14).toFixed(3))}
    }
    (function tick(){
      if(!paused&&!reduced()){const p=period();pos+=speed;if(p>0&&pos>=p)pos-=p;el.scrollLeft=pos}
      else{const p=period();if(p>0&&el.scrollLeft>=p*2-2){el.scrollLeft-=p}}
      if(scale)focus();requestAnimationFrame(tick)})();
    const pause=()=>{paused=true;clearTimeout(t)};
    const resume=(d=1600)=>{clearTimeout(t);t=setTimeout(()=>{pos=el.scrollLeft;paused=false},d)};
    el.addEventListener('pointerenter',pause);el.addEventListener('pointerleave',()=>resume(500));
    el.addEventListener('touchstart',pause,{passive:true});el.addEventListener('touchend',()=>resume(),{passive:true});
    el.addEventListener('focusin',pause);el.addEventListener('focusout',()=>resume());
  }
  (async function loadReels(){
    const map=x=>({ep:x.ep,t:x.title,d:x.description||'',img:x.thumb_url,dur:x.duration||'',video:x.video_url||''});
    let list=null;
    try{const r=await fetch('/api/reels');if(r.ok){list=(await r.json()).reels.map(map);try{localStorage.setItem('ao-reels',JSON.stringify(list))}catch(e){}}}catch(e){}
    if(!list){try{list=JSON.parse(localStorage.getItem('ao-reels')||'null')}catch(e){}}
    if(!list||!list.length){$('#rail').hidden=true;return}
    REELS=list;renderReels();autoScroll($('#rail'),true);
  })();
  autoScroll($('#svcRail'),false);

  /* ---------- fullscreen viewer: vertical infinite scroll ---------- */
  const viewer=$('#viewer'), vs=$('#vscroll'); let next=0;
  function slide(i){
    const r=REELS[i%REELS.length];
    const s=document.createElement('article');s.className='slide';
    s.innerHTML=`<img src="${escH(r.img)}" alt="">
      <div class="vcard"><div class="txt"><span class="ep">${escH(r.ep)} · ${escH(r.dur)}</span><h3>${escH(r.t)}</h3></div>
      <a class="btn btn-wa" href="${waLink(r)}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>CONTACT NOW</a></div>
      <div class="vhint">Swipe up for next reel</div>`;
    return s;
  }
  function fill(n){for(let k=0;k<n;k++)vs.appendChild(slide(next++))}
  function openViewer(i){
    vs.innerHTML='';next=i;fill(4);vs.scrollTop=0;viewer.hidden=false;document.body.style.overflow='hidden';$('#vClose').focus();
  }
  function closeViewer(){viewer.hidden=true;vs.innerHTML='';document.body.style.overflow=''}
  vs.addEventListener('scroll',()=>{const h=vs.clientHeight||1;const idx=Math.round(vs.scrollTop/h);if(vs.children.length-idx<=3)fill(3)},{passive:true});
  track.addEventListener('click',e=>{const b=e.target.closest('.tile');if(!b)return;const r=REELS[(+b.dataset.i)%REELS.length];
    if(r&&r.video){window.open(r.video,'_blank','noopener');return}openViewer(+b.dataset.i)});
  $('#vClose').addEventListener('click',closeViewer);
  addEventListener('keydown',e=>{if(e.key==='Escape'&&!viewer.hidden)closeViewer()});

  /* ---------- menu ---------- */
  const menuBtn=$('#menuBtn'),links=$('#links');
  menuBtn.addEventListener('click',()=>{const o=links.classList.toggle('open');menuBtn.setAttribute('aria-expanded',o)});
  links.addEventListener('click',e=>{if(e.target.closest('a')){links.classList.remove('open');menuBtn.setAttribute('aria-expanded','false')}});

  /* ---------- routing: #lab / #lab-* show Lab view ---------- */
  const home=$('#view-home'),lab=$('#view-lab'),work=$('#view-work');
  function route(){
    const h=(location.hash||'').slice(1);
    const isLab=h==='lab'||h.startsWith('lab-');
    const isWork=h==='work'||h.startsWith('work-');
    home.hidden=isLab||isWork;lab.hidden=!isLab;work.hidden=!isWork;
    $$('.links a').forEach(a=>a.removeAttribute('aria-current'));
    if(isLab)$('.links a.lab').setAttribute('aria-current','page');
    if(isWork)$('.links a.work').setAttribute('aria-current','page');
    if(!viewer.hidden)closeViewer();
    const target=h&&h!=='lab'&&h!=='work'&&h!=='top'?document.getElementById(h):null;
    requestAnimationFrame(()=>{if(target)target.scrollIntoView({block:'start'});else window.scrollTo(0,0)});
  }
  addEventListener('hashchange',route);route();

  /* ---------- case studies: screenshot zoom ---------- */
  (function(){const lb=document.getElementById('wkLb'),im=document.getElementById('wkLbImg');if(!lb)return;
   document.querySelectorAll('[data-wkzoom]').forEach(b=>b.addEventListener('click',()=>{const i=b.querySelector('img');im.src=i.src;im.alt=i.alt;lb.hidden=false}));
   const c=()=>{lb.hidden=true};lb.addEventListener('click',c);addEventListener('keydown',e=>{if(e.key==='Escape')c()});})();


  /* ---------- copy + toast ---------- */
  const toast=$('#toast');let tt;
  function say(m){toast.textContent=m;toast.classList.add('show');clearTimeout(tt);tt=setTimeout(()=>toast.classList.remove('show'),1800)}
  function sel(el){if(!el)return;const r=document.createRange();r.selectNodeContents(el);const s=getSelection();s.removeAllRanges();s.addRange(r);say('Selected. Copy it from your device.')}
  function copy(text,el){if(navigator.clipboard&&navigator.clipboard.writeText){navigator.clipboard.writeText(text).then(()=>say('Copied')).catch(()=>sel(el))}else sel(el)}
  $$('[data-copy]').forEach(b=>b.addEventListener('click',()=>copy(b.dataset.copy,b.closest('.rr').querySelector('.v'))));

  /* ---------- forms -> WhatsApp message ---------- */
  /* Lead queue: if the API cannot be reached, keep the lead in IndexedDB and retry later. */
  const Q={db:null,
    open(){return this.db||(this.db=new Promise((ok,no)=>{try{const r=indexedDB.open('ao-leads',1);r.onupgradeneeded=()=>r.result.createObjectStore('q',{autoIncrement:true});r.onsuccess=()=>ok(r.result);r.onerror=()=>no(r.error)}catch(e){no(e)}}))},
    async add(v){const d=await this.open();return new Promise(ok=>{const t=d.transaction('q','readwrite');t.objectStore('q').add(v);t.oncomplete=ok;t.onerror=ok})},
    async flush(){const d=await this.open();const all=await new Promise(ok=>{const out=[];const t=d.transaction('q');t.objectStore('q').openCursor().onsuccess=e=>{const c=e.target.result;if(c){out.push([c.key,c.value]);c.continue()}else ok(out)}});
      for(const [k,v] of all){try{const r=await fetch('/api/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(v)});
        if(r.ok||r.status===400){await new Promise(ok=>{const t=d.transaction('q','readwrite');t.objectStore('q').delete(k);t.oncomplete=ok;t.onerror=ok})}}catch(e){break}}}};
  addEventListener('load',()=>{Q.flush().catch(()=>{});if('serviceWorker' in navigator&&navigator.serviceWorker.ready)navigator.serviceWorker.ready.then(r=>r.sync&&r.sync.register('ao-leads')).catch(()=>{})});
  addEventListener('online',()=>Q.flush().catch(()=>{}));

  function wire(f,build,ids,req,payload){
    const form=$(f),btn=form.querySelector('button[type="submit"]'),label=btn.innerHTML;
    form.addEventListener('submit',async e=>{
      e.preventDefault();
      const miss=req.filter(id=>!$(id).value.trim());
      if(miss.length){$(ids.err).textContent='Please fill in your name and contact before continuing.';$(miss[0]).focus();return}
      const text=build();$(ids.text).textContent=text;
      $(ids.wa).href='https://wa.me/'+WA+'?text='+encodeURIComponent(text);
      const data=Object.assign(payload(),{website2:(form.querySelector('[name="website2"]')||{}).value||'',source_page:location.pathname+location.hash});
      btn.disabled=true;btn.textContent='Sending…';
      let msg='If WhatsApp does not open, copy the text and send it to 01642240401.';
      try{
        const r=await fetch('/api/leads',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(data)});
        if(r.status===429)msg='Too many tries. Please use WhatsApp.';
        else if(!r.ok&&r.status!==400)await Q.add(data);
      }catch(err){await Q.add(data).catch(()=>{})}
      btn.disabled=false;btn.innerHTML=label;
      $(ids.res).hidden=false;
      $(ids.err).textContent=msg;
    });
    $(ids.copy).addEventListener('click',()=>copy($(ids.text).textContent,$(ids.text)));
  }
  wire('#auditForm',()=>{const sp=(document.querySelector('input[name="spend"]:checked')||{}).value||'';const note=$('#a-note').value.trim();
    return `Hi Mahmud, I'd like a growth audit.\n\nName: ${$('#a-name').value.trim()}\nBrand: ${$('#a-brand').value.trim()}\nWebsite: ${$('#a-site').value.trim()||'Not shared'}\nMonthly ad spend: ${sp}\nBiggest problem: ${$('#a-issue').value}${note?'\nNotes: '+note:''}`},
    {text:'#auditText',wa:'#auditWa',copy:'#auditCopy',res:'#auditResult',err:'#auditErr'},['#a-name','#a-brand'],
    ()=>({form:'audit',name:$('#a-name').value.trim(),brand:$('#a-brand').value.trim(),site:$('#a-site').value.trim(),spend:(document.querySelector('input[name="spend"]:checked')||{}).value||'',issue:$('#a-issue').value,note:$('#a-note').value.trim()}));
  wire('#labForm',()=>{const tr=(document.querySelector('input[name="track"]:checked')||{}).value||'';
    return `Hi Mahmud, please add me to the MediaBuyers Lab waitlist.\n\nName: ${$('#l-name').value.trim()}\nContact: ${$('#l-contact').value.trim()}\nInterested in: ${tr}\nI am a: ${$('#l-role').value}`},
    {text:'#labText',wa:'#labWa',copy:'#labCopy',res:'#labResult',err:'#labErr'},['#l-name','#l-contact'],
    ()=>({form:'waitlist',name:$('#l-name').value.trim(),contact:$('#l-contact').value.trim(),track:(document.querySelector('input[name="track"]:checked')||{}).value||'',role:$('#l-role').value}));

  /* ---------- media buyer personality test ---------- */
  // Two axes, type-indicator style: D (data) vs C (creative) = how you decide; X (explorer) vs O (optimizer) = how you move.
  const QS=[
    {ax:'DC',q:'A new campaign is underperforming on day two. What do you open first?',a:['The breakdown: placements, age, CPM and CTR','The ad itself: the hook, the visual, the first three seconds']},
    {ax:'XO',q:'An ad set has hit target CPA for three days straight. You…',a:['Double the budget and ride the momentum','Raise it 20% and watch closely for a few days']},
    {ax:'DC',q:'A client asks why sales dropped last week. You explain it with…',a:['Numbers, a dashboard and a clear cause','A story about what customers felt and did']},
    {ax:'XO',q:'A client asks about a new channel like TikTok or Google. You…',a:['Launch a small test this week and learn fast','Master the current channel first, then expand']},
    {ax:'DC',q:'The part of the job you enjoy most is…',a:['Finding the pattern hiding in a messy report','Writing the angle that makes people stop scrolling']},
    {ax:'XO',q:'Your ideal account structure has…',a:['Lots of tests running at once','A few clean, consolidated campaigns']},
    {ax:'DC',q:'You trust that an ad is really winning when…',a:['It holds up over enough conversions and days','The comments and DMs show people felt something']},
    {ax:'XO',q:'It was a bad week. Your move is to…',a:['Change the angle, audience or offer quickly','Hold steady, read the data, change one thing']},
    {ax:'DC',q:'You have a free hour. You would rather…',a:['Fix the tracking or build a better report','Scroll the Ad Library for creative ideas']},
    {ax:'XO',q:'The result you would be proudest of is…',a:['A breakthrough that tripled an account','An account that stayed profitable for a full year']},
    {ax:'DC',q:'When you brief a designer or editor, you lead with…',a:['Specs, formats and the metric it has to move','The customer moment and the emotion to hit']},
    {ax:'XO',q:'You work best with…',a:['Sprints, pivots and new ideas','Checklists, SOPs and steady routines']},
    {ax:'DC',q:'When an ad wins, you want to know…',a:['Which audience and placement drove it','Which line or visual made it work']},
    {ax:'XO',q:'A platform update shakes up results overnight. You…',a:['Experiment with new setups straight away','Wait for clean data before restructuring']}
  ];
  const TYPES={
    DO:{name:'The Analyst',code:['Data','Optimizer'],tag:'Calm hands, clean data, compounding returns.',
      sum:'You decide with numbers and protect what works. Accounts you run are tidy, tracked and profitable, and you rarely burn budget on guesses.',
      str:['Tracking, attribution and clean reporting','Disciplined testing with real significance','Spotting waste and fixing efficiency'],
      blind:['Slow to try bold creative or new channels','Can over-analyse while the window closes'],
      roles:['Performance Media Buyer','Tracking & Analytics Specialist','Paid Media Account Manager'],
      plan:['Run one bold creative test every week, not only safe iterations','Study hooks and angles: write 10 new hooks before each launch','Add one new channel test per quarter, starting with Google Shopping','Set a decision deadline for every test so analysis turns into action'],
      mods:'M02, M05, M06'},
    DX:{name:'The Scaler',code:['Data','Explorer'],tag:'Finds the signal, then pushes the pedal.',
      sum:'You read the numbers fast and act on them faster. You are at your best taking a working account and growing it across budgets and channels.',
      str:['Scaling winners across budgets and channels','Fast, data-led decisions','Comfort with risk and big budgets'],
      blind:['Can push budget faster than the algorithm can learn','Brand and retention get left behind in the rush'],
      roles:['Growth Media Buyer','Multi-channel Paid Media Lead','D2C Scaling Specialist'],
      plan:['Use the Scale Planner: cap steps at 20% unless the data clearly says otherwise','Build horizontal tests before every vertical push','Track LTV and repeat rate, not only CPA and ROAS','Pair with a creative partner so scale is fed by fresh angles'],
      mods:'M03, M05, M07'},
    CX:{name:'The Creative Strategist',code:['Creative','Explorer'],tag:'Thinks in hooks, tests in angles.',
      sum:'You understand why people stop scrolling. You generate angles quickly and keep accounts fresh, which is exactly what modern ad platforms reward.',
      str:['Hooks, angles and customer language','Fast creative testing and iteration','Reading audience emotion from comments and DMs'],
      blind:['Tracking and reporting feel like chores','Ideas can outrun the data needed to judge them'],
      roles:['Creative Strategist','UGC & Ad Creative Lead','Social Ads Specialist'],
      plan:['Learn the numbers behind creative: hook rate, hold rate, CTR, CPA','Name every test with one variable so results are readable','Set up Pixel and CAPI yourself once, so you trust your data','Keep a winners library and study why each ad worked'],
      mods:'M01, M02, M04'},
    CO:{name:'The Brand Builder',code:['Creative','Optimizer'],tag:'Builds customers, not just conversions.',
      sum:'You care about the whole customer journey and the brand behind it. You build steady, consistent systems that keep customers coming back.',
      str:['Consistent brand voice across campaigns','Retention, CRM and lifetime value thinking','Long-term planning and client trust'],
      blind:['Can be slow to cut ads or offers that are not working','May undervalue aggressive testing and scaling'],
      roles:['Brand & Performance Strategist','Retention / CRM Marketer','Client Strategy Lead'],
      plan:['Set kill rules: cut any ad that misses target CPA by 30% after enough spend','Run a structured creative test every two weeks','Learn budget scaling with the Scale Planner','Connect brand work to numbers: report repeat rate and LTV monthly'],
      mods:'M03, M07, M08'}
  };
  const quiz=$('#quiz'); let qi=0, ans=[];
  const esc=s=>s.replace(/[&<>"]/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;'}[c]));
  function qIntro(){
    quiz.innerHTML=`<div class="q-intro"><div class="l">
      <div class="q-badges"><span>14 questions</span><span>3 minutes</span><span>No sign-up</span></div>
      <h3 style="font-size:clamp(1.6rem,3.4vw,2.2rem)">Media Buying Personality Test</h3>
      <p style="color:var(--muted)">Built on the idea behind type indicators: two preferences shape how you work. How you <b>decide</b> (data or creative) and how you <b>move</b> (explore or optimise). Pick the answer that sounds most like you, not the one that sounds best.</p>
      <div><button class="btn btn-dark" type="button" id="qStart">Start the test <svg><use href="#i-arrow"/></svg></button></div>
      <p class="fnote">Inspired by type-indicator thinking. A self-reflection tool, not a clinical or official Myers-Briggs assessment.</p>
    </div><div class="r">
      <p class="eyebrow" style="color:var(--lime)">The 4 personalities</p>
      <div class="types4">
        <div class="t4"><i>DATA · OPTIMIZER</i><b>The Analyst</b><span>Clean data, steady profit</span></div>
        <div class="t4"><i>DATA · EXPLORER</i><b>The Scaler</b><span>Finds signal, pushes budget</span></div>
        <div class="t4"><i>CREATIVE · EXPLORER</i><b>The Creative Strategist</b><span>Hooks, angles, fast tests</span></div>
        <div class="t4"><i>CREATIVE · OPTIMIZER</i><b>The Brand Builder</b><span>Journeys, retention, trust</span></div>
      </div>
      <p class="q-axes">No type is better. Each one wins in a different role.</p>
    </div></div>`;
    $('#qStart').addEventListener('click',()=>{qi=0;ans=[];qShow()});
  }
  function qShow(){
    const Q=QS[qi], pct=Math.round(qi/QS.length*100);
    quiz.innerHTML=`<div class="q-run">
      <div class="q-top"><span>Question ${qi+1} of ${QS.length}</span><span>${pct}%</span></div>
      <div class="q-bar"><i style="width:${pct}%"></i></div>
      <p class="q-text">${esc(Q.q)}</p>
      <div class="q-opts">${Q.a.map((t,k)=>`<button class="q-opt${ans[qi]===k?' sel':''}" type="button" data-k="${k}"><span class="k">${k?'B':'A'}</span><span>${esc(t)}</span></button>`).join('')}</div>
      <div class="q-nav"><button class="q-back" type="button" id="qBack" ${qi?'':'disabled'}>← Back</button><span class="fnote">Pick the one closest to you</span></div>
    </div>`;
    quiz.querySelectorAll('.q-opt').forEach(b=>b.addEventListener('click',()=>{
      ans[qi]=+b.dataset.k;b.classList.add('sel');
      setTimeout(()=>{qi++;qi<QS.length?qShow():qLoad()},200);
    }));
    $('#qBack').addEventListener('click',()=>{if(qi>0){qi--;qShow()}});
  }
  function qLoad(){
    quiz.innerHTML=`<div class="q-load"><div class="spin"></div><p>Matching your answers to a media buying personality…</p></div>`;
    setTimeout(qResult,reduced()?0:900);
  }
  function qResult(){
    let d=0,x=0,dn=0,xn=0;
    QS.forEach((Q,i)=>{if(Q.ax==='DC'){dn++;if(ans[i]===0)d++}else{xn++;if(ans[i]===0)x++}});
    const dp=Math.round(d/dn*100), xp=Math.round(x/xn*100);
    const key=(dp>=50?'D':'C')+(xp>=50?'X':'O'), T=TYPES[key];
    const bar=(left,right,lp)=>{const lead=lp>=50;const w=Math.abs(lp-50);return `<div class="axis"><div class="lbls"><span>${left}</span><span>${right}</span></div>
      <div class="trk"><i style="${lead?'right:50%':'left:50%'};width:${w}%"></i><span style="position:absolute;left:50%;top:-3px;bottom:-3px;width:2px;background:rgba(238,240,226,.5)"></span></div>
      <div class="pct"><span>${lp}%</span><span>${100-lp}%</span></div></div>`};
    const share=`My media buying personality: ${T.name} (${T.code.join(' + ')}). ${T.tag} Took the MediaBuyers Lab test by Mahmud Hasan Asif.`;
    quiz.innerHTML=`<div class="q-res">
      <div class="res-head"><div>
        <p class="eyebrow">Your media buying personality</p>
        <p class="res-name">${T.name}</p>
        <span class="res-code"><b>${T.code[0]}</b><b>${T.code[1]}</b></span>
        <p class="res-tag">${T.tag}</p>
        <p class="res-sum">${T.sum}</p>
      </div><div class="axes">
        ${bar('Data-led','Creative-led',dp)}
        ${bar('Explorer','Optimizer',xp)}
      </div></div>
      <div class="res-body">
        <div class="rb"><h4>Your strengths</h4><ul>${T.str.map(s=>`<li>${s}</li>`).join('')}</ul></div>
        <div class="rb"><h4>Watch out for</h4><ul>${T.blind.map(s=>`<li>${s}</li>`).join('')}</ul></div>
        <div class="rb"><h4>Roles that fit you best</h4><div class="roles">${T.roles.map(s=>`<span>${s}</span>`).join('')}</div><p class="fnote">Start with these Lab modules: <b>${T.mods}</b></p></div>
        <div class="rb plan"><h4>Your improvement plan</h4><ol>${T.plan.map(s=>`<li>${s}</li>`).join('')}</ol></div>
      </div>
      <div class="res-foot">
        <a class="btn btn-wa" href="https://wa.me/${WA}?text=${encodeURIComponent('Hi Mahmud, I got "'+T.name+'" on the MediaBuyers Lab test. I want to know which track fits me.')}" target="_blank" rel="noopener"><svg><use href="#i-wa"/></svg>Ask which track fits me</a>
        <button class="btn btn-line" type="button" id="qShare">Copy my result</button>
        <button class="btn btn-line" type="button" id="qRetake">Retake test</button>
        <p class="fnote">A self-reflection tool inspired by type indicators, not a clinical or official Myers-Briggs assessment.</p>
      </div></div>`;
    $('#qRetake').addEventListener('click',()=>{qi=0;ans=[];qShow()});
    $('#qShare').addEventListener('click',e=>{const t=document.createElement('span');t.textContent=share;copy(share,t)});
    quiz.scrollIntoView({block:'start'});
  }
  qIntro();

  /* ---------- scale planner ---------- */
  const inp={cur:$('#p-cur'),goal:$('#p-goal'),step:$('#p-step'),days:$('#p-days'),cpa:$('#p-cpa')};
  const fmt=n=>'$'+(n>=100?Math.round(n).toLocaleString('en-US'):(Math.round(n*100)/100).toString());
  function plan(cur,goal,pct,hold){
    const st=[{i:0,day:1,b:cur,ch:null}];
    if(!(cur>0)||!(goal>cur))return st;
    let b=cur,d=1,i=0;
    while(b<goal&&i<60){const nb=Math.min(goal,b*(1+pct/100));d+=hold;i++;st.push({i,day:d,b:nb,ch:(nb/b-1)*100});b=nb}
    return st;
  }
  function draw(st,hold){
    const svg=$('#planChart'),W=560,H=220,p={l:54,r:16,t:16,b:30};
    const last=st[st.length-1].day+hold-1, maxB=Math.max(...st.map(s=>s.b));
    const m=Math.pow(10,Math.floor(Math.log10(maxB))),nm=(maxB/m<=2?2:maxB/m<=5?5:10)*m;
    const x=d=>p.l+(d-1)/Math.max(1,last-1)*(W-p.l-p.r), y=v=>H-p.b-(v/nm)*(H-p.t-p.b);
    let g='';
    for(let k=0;k<=4;k++){const v=nm*k/4,yy=y(v);g+=`<line x1="${p.l}" x2="${W-p.r}" y1="${yy}" y2="${yy}" stroke="rgba(16,24,18,.1)"/><text x="${p.l-8}" y="${yy+4}" text-anchor="end" font-size="11" fill="#5B6559" font-family="JetBrains Mono, monospace">$${Math.round(v)}</text>`}
    [1,Math.round((1+last)/2),last].filter((v,i,a)=>a.indexOf(v)===i).forEach(t=>{g+=`<text x="${x(t)}" y="${H-9}" text-anchor="middle" font-size="11" fill="#5B6559" font-family="JetBrains Mono, monospace">Day ${t}</text>`});
    let d=`M${x(1)},${y(st[0].b)}`;
    st.forEach((s,i)=>{const e=i<st.length-1?st[i+1].day:last;d+=` L${x(s.day)},${y(s.b)} L${x(e)},${y(s.b)}`});
    const area=d+` L${x(last)},${y(0)} L${x(1)},${y(0)} Z`;
    let dots=st.map(s=>`<circle cx="${x(s.day)}" cy="${y(s.b)}" r="3.5" fill="#1C8443"/>`).join('');
    dots+=`<circle cx="${x(last)}" cy="${y(st[st.length-1].b)}" r="5.5" fill="#D3EC4A" stroke="#0F2A1B" stroke-width="1.5"/>`;
    svg.innerHTML=g+`<path d="${area}" fill="#1C8443" opacity=".1"/><path d="${d}" fill="none" stroke="#1C8443" stroke-width="2.2" stroke-linejoin="round"/>`+dots;
  }
  function update(){
    const cur=parseFloat(inp.cur.value),goal=parseFloat(inp.goal.value),pct=+inp.step.value,hold=+inp.days.value,cpa=parseFloat(inp.cpa.value);
    $('#p-step-o').textContent=pct+'%';$('#p-days-o').textContent=hold+(hold===1?' day':' days');
    $('#p-warn').classList.toggle('show',pct>20);
    const st=plan(cur,goal,pct,hold),n=st.length-1;
    $('#k-steps').textContent=n;$('#k-days').textContent=n?st[n].day:0;
    $('#k-orders').textContent=(cpa>0&&goal>0)?Math.floor(goal/cpa):'n/a';
    $('#p-rows').innerHTML=st.map(s=>`<tr><td class="mono">${s.i===0?'Now':s.i}</td><td class="mono">Day ${s.day}</td><td class="mono"><strong>${fmt(s.b)}</strong></td><td class="up">${s.ch==null?'Start':'+'+s.ch.toFixed(0)+'%'}</td></tr>`).join('');
    if(cur>0)draw(st,hold);
  }
  Object.values(inp).forEach(el=>el.addEventListener('input',update));update();
})();
