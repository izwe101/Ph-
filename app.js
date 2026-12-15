/* Looproom | app.js
   Keep beside index.html. No package manager, network service or build step.
   The HTML is the course database. Code is read as text, never evaluated
   in the study page. See "Runner" for the isolated execution environments. */
(() => {
  'use strict';

  const $ = id => document.getElementById(id);
  const all = (selector, root = document) => Array.from(root.querySelectorAll(selector));
  const find = (root, selector) => root.querySelector(selector);
  const read = (root, selector) => find(root, selector).textContent.trim();
  function make(tag, text, name) {
    const node = document.createElement(tag);
    if (text != null) node.textContent = text;
    if (name) node.className = name;
    return node;
  }
  function button(label, action) {
    const b = make('button', label);
    b.type = 'button';
    b.onclick = action;
    return b;
  }
  function link(id, text) {
    const a = make('a', text);
    a.href = '#' + id;
    return a;
  }
  const lessons = all('.lesson');
  const bugs = all('.bug');
  const recalls = all('.recall');
  const editor = $('editor');
  const lessonIDs = lessons.map(l => l.id);
  const bugIDs = bugs.map(b => b.id);
  const title = lesson => read(lesson, 'h2');
  const byLesson = new Map(lessons.map(l => [l.id, l]));
  const courseLinks = all('#course a');
  const searchIndex = lessons.map(l => l.textContent.toLowerCase());
  const bugOutputs = ['12','Hi','18','2\n4\n6','6','16','4','Hi, Wana','Empty','15'];
  const work = new Map();
  work.set('scratch', {
    id: 'course', label: 'Free practice', source: '', mode: 'worker',
    task: 'Try your own program. Use console.log() to print the result.'
  });
  for (const l of lessons) {
    const common = { id:l.id, label:title(l), mode:l.dataset.mode, source:read(l,'.example') };
    work.set('example-' + l.id, {
      ...common, target:read(l,'.expected'), task:'Predict the output before you run the example.'
    });
    work.set('challenge-' + l.id, {
      ...common, target:read(l,'.target'), task:read(l,'.challenge p'),
      hint:read(l,'.hint p'), challenge:true
    });
  }
  bugs.forEach((b,i) => work.set(b.id, {
    id:b.id, label:'Bug hunt ' + (i+1), task:read(b,'h4'), source:read(b,'.broken'),
    target:bugOutputs[i], hint:read(b,'details p'), mode:'worker', bug:true
  }));

  // Only restore known fields. Imported drafts are text until the learner presses Run.
  const KEY = 'looproom.v1';
  const limit = 100000;
  const flags = ['done','bookmarks','solved','fixed','missed','passed'];
  const blank = () => ({
    version:1, last:'lesson-1', sheet:'scratch', theme:'auto',
    done:[], bookmarks:[], solved:[], fixed:[], missed:[], passed:[],
    notes:{}, attempts:{}, drafts:{}, modes:{}, history:{}
  });
  const record = x => x !== null && typeof x === 'object' && !Array.isArray(x);
  function parseSave(raw) {
    const obj = JSON.parse(raw);
    const clean = blank();
    const requireValid = test => { if (!test) throw Error('Invalid Looproom backup'); };
    requireValid(record(obj) && obj.version === 1 && work.has(obj.sheet) &&
      byLesson.has(obj.last) && ['auto','dark','light'].includes(obj.theme));
    for (const field of ['last','sheet','theme']) clean[field] = obj[field];
    for (const key of flags) {
      const valid = key === 'fixed' ? bugIDs : lessonIDs;
      requireValid(Array.isArray(obj[key]) && obj[key].every(v => valid.includes(v)));
      clean[key] = [...new Set(obj[key])];
    }
    const strings = [
      ['notes',lessonIDs,5000], ['attempts',recalls.map(r=>r.id),5000],
      ['drafts',[...work.keys()],limit], ['modes',[...work.keys()],10]
    ];
    for (const [key,valid,max] of strings) {
      requireValid(record(obj[key]));
      for (const [id,v] of Object.entries(obj[key])) {
        requireValid(valid.includes(id) && typeof v === 'string' && v.length <= max);
        if (key === 'modes') requireValid(['worker','dom'].includes(v));
        clean[key][id] = v;
      }
    }
    requireValid(record(obj.history));
    for (const [id,stats] of Object.entries(obj.history)) {
      requireValid(byLesson.has(id) && record(stats));
      const {tries,hits,due,streak} = stats;
      requireValid([tries,hits,due,streak].every(n=>Number.isSafeInteger(n) && n>=0)
        && hits<=tries && streak<=hits);
      clean.history[id] = {tries,hits,due,streak};
    }
    return clean;
  }
  let state = blank();
  let blocked = false;
  let pending;
  let dirty = false;
  const saveNotice = make('p','','save-warning');
  saveNotice.setAttribute('role','alert');
  saveNotice.hidden = true;
  find(document,'header.masthead').after(saveNotice);
  function warn(message) {
    saveNotice.textContent = message;
    saveNotice.hidden = !message;
    $('save-status').textContent = message ? 'Backup recommended' : 'Saved on this device';
  }
  try {
    const raw = localStorage.getItem(KEY);
    if (raw !== null) {
      try { state = parseSave(raw); }
      catch {
        blocked = true;
        warn('Unreadable save. Changes are temporary. Export your progress before importing a backup or resetting.');
      }
    }
  } catch {
    warn('Storage unavailable. Use Progress → Export before closing the page.');
  }
  function flush() {
    clearTimeout(pending);
    if (blocked || !dirty) return;
    try {
      localStorage.setItem(KEY,JSON.stringify(state));
      dirty = false;
      warn('');
    } catch {
      warn('Could not save to this browser. Export a backup from Progress before closing.');
    }
  }
  function save(later = false) {
    dirty = true;
    clearTimeout(pending);
    if (!later) return flush();
    pending = setTimeout(flush,220);
  }
  addEventListener('pagehide',flush);
  document.addEventListener('visibilitychange',()=>{ if (document.hidden) flush(); });
  addEventListener('storage',e=>{
    if (e.key !== KEY && e.key !== null) return;
    blocked = true;
    warn('Progress changed in another tab. Export any unsaved work here, then reload to use the latest save.');
  });
  function flag(key,id,on) {
    const values = new Set(state[key]);
    if (on) values.add(id);
    else values.delete(id);
    state[key] = [...values];
  }
  function ask(message,action,yes) {
    const dialog = $('confirm');
    $('confirm-message').textContent = message;
    $('confirm-action').textContent = action;
    dialog.returnValue = 'cancel';
    dialog.onclose = () => {
      dialog.onclose = null;
      if (dialog.returnValue === 'confirm') yes();
    };
    dialog.showModal();
  }
  $('export').onclick = () => {
    const data = new Blob([JSON.stringify(state,null,2)],{type:'application/json'});
    const a = make('a');
    a.href = URL.createObjectURL(data);
    a.download = 'looproom-' + new Date().toISOString().slice(0,10) + '.json';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
    $('backup-status').textContent = 'Backup requested. Keep the JSON file with your private notes.';
  };
  $('import').onchange = async e => {
    const file = e.target.files[0];
    e.target.value = '';
    if (!file) return;
    try {
      if (file.size > 64*1024*1024) throw Error();
      const restored = parseSave(await file.text());
      ask('Replace current notes, code and progress with this backup of '+restored.done.length+' completed lessons?',
        'Import backup',()=>replaceState(restored));
    } catch {
      $('backup-status').textContent = 'Choose a valid Looproom JSON backup. Your work has been kept.';
    }
  };
  $('reset').onclick = () => ask('Remove all Looproom progress, notes and drafts in this browser? Export first to keep a copy.',
    'Reset Looproom',()=>replaceState(blank()));
  function replaceState(next) {
    stopRun();
    state = next;
    blocked = false;
    save();
    all('details').forEach(d=>d.open=false);
    all('.quiz input').forEach(r=>r.checked=false);
    all('.feedback').forEach(p=>p.replaceChildren());
    $('review').replaceChildren();
    $('search').value = '';
    search();
    restoreFields();
    openSheet(state.sheet,false);
    refresh();
    $('backup-status').textContent = dirty ? 'Loaded for this session. Export to keep a copy.' : 'Progress updated.';
  }

  // Progress and navigation. A completed lesson, a passed quiz and a solved
  // programming task are tracked independently.
  const practiceStats = make('p','','practice-stats');
  $('practice-heading').after(practiceStats);
  const dueButton = button('Daily review',()=>quizSession(dueLessons()));
  $('retry').after(' ',dueButton);
  const dueLessons = () => lessons.filter(l=>state.history[l.id]?.due <= Date.now());
  function showList(id,items,empty) {
    const list = $(id);
    list.replaceChildren();
    for (const key of items) {
      const li = make('li');
      li.append(link(key,title($(key))));
      list.append(li);
    }
    if (!items.length) list.append(make('li',empty));
  }
  function theme() {
    const dark = state.theme === 'dark' || (state.theme === 'auto' &&
      matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.dataset.theme = dark ? 'dark':'light';
    document.documentElement.style.colorScheme = dark ? 'dark':'light';
    $('theme').textContent = dark ? 'Light mode':'Dark mode';
  }
  $('theme').onclick = ()=>{
    state.theme = document.documentElement.dataset.theme === 'dark' ? 'light':'dark';
    theme();
    save();
  };
  function refresh() {
    theme();
    const total = lessons.length;
    const completed = state.done.length;
    $('completion').max = total;
    $('completion').value = completed;
    $('completion-label').textContent = completed+' of '+total+' lessons complete';
    for (const [id,key] of [['done','done'],['quiz','passed'],['challenge','solved']]) {
      $(id+'-count').textContent = state[key].length+' / '+total;
    }
    const start = lessonIDs.indexOf(state.last);
    const next = lessonIDs.slice(start).concat(lessonIDs.slice(0,start)).find(id=>!state.done.includes(id));
    $('resume').href = '#' + (next || 'practice');
    $('resume').textContent = next ? 'Continue · '+title($(next)) : 'Review your skills';
    showList('bookmarks',state.bookmarks,'Bookmark a lesson to keep it here.');
    showList('mistakes',state.missed,'No missed questions waiting.');
    const due = dueLessons().length;
    dueButton.textContent = 'Daily review ('+due+')';
    practiceStats.textContent = state.fixed.length+' of '+bugs.length+' bugs fixed · '+state.missed.length+
      ' questions to retry · Correct answers return after 1, 3, 7, 14 and 30 days.';
    lessons.forEach((l,i)=>{
      const marked = state.bookmarks.includes(l.id);
      const done = state.done.includes(l.id);
      for (const [name,on,text] of [
        ['bookmark',marked,marked?'Bookmarked':'Bookmark'],
        ['complete',done,done?'Completed ✓':'Mark complete']
      ]) {
        const b = find(l,'[data-action="'+name+'"]');
        b.textContent = text;
        b.setAttribute('aria-pressed',String(on));
      }
      courseLinks[i].textContent = (done?'✓ ':'')+title(l)+(marked?' ★':'');
      courseLinks[i].classList.toggle('done',done);
      find(l,'.lesson-status').textContent = [
        state.passed.includes(l.id)?'Quiz passed':'',
        state.solved.includes(l.id)?'Challenge solved':'',
        state.missed.includes(l.id)?'Quiz due for review':''
      ].filter(Boolean).join(' · ');
    });
    bugs.forEach(b=>find(b,'button').textContent = state.fixed.includes(b.id)?'Fixed ✓ · Try again':'Debug in editor');
  }
  function search() {
    const terms = $('search').value.toLowerCase().trim().split(/\s+/);
    let count = 0;
    courseLinks.forEach((a,i)=>{
      const matches = terms.every(t=>searchIndex[i].includes(t) || String(i+1) === t);
      a.parentElement.hidden = !matches;
      if (matches) count++;
    });
    all('.chapter').forEach(ch=>ch.hidden=all('li',ch).every(li=>li.hidden));
    $('search-count').textContent = count ? count+' lessons found' : 'No matches. Try a shorter keyword.';
  }
  $('search').oninput = search;
  $('search').onkeydown = e=>{
    if (e.key==='Enter') courseLinks.find(a=>!a.parentElement.hidden)?.click();
    if (e.key==='Escape') { $('search').value=''; search(); }
  };
  function route() {
    const key = location.hash.slice(1);
    const lesson = byLesson.get(key);
    const drill = [...bugs,...recalls].find(d=>d.id===key);
    const view = lesson ? 'lessons' : drill ? 'practice' :
      ['course','lab','practice','progress','reference'].includes(key) ? key : 'home';
    if (view !== 'lab') stopRun();
    document.body.dataset.view = view;
    for (const id of ['home','course','lessons','lab','practice','progress','reference']) $(id).hidden = id!==view;
    find(document,'.study-layout').hidden = !['course','lessons','lab'].includes(view);
    lessons.forEach(l=>l.hidden=l!==lesson);
    if (lesson) {
      state.last = key;
      save();
      refresh();
    }
    if (view==='practice') refresh();
    if (view==='lab') numbers();
    for (const a of all('.masthead nav a')) {
      if (a.hash==='#'+(lesson?'course':view)) a.setAttribute('aria-current','page');
      else a.removeAttribute('aria-current');
    }
    document.title = (lesson ? title(lesson) : read($(view),'h1,h2'))+' · Looproom';
    const target = drill || lesson || $(view);
    if (drill?.matches('details')) drill.open=true;
    target.tabIndex = -1;
    target.focus({preventScroll:true});
    if (drill) drill.scrollIntoView({block:'start'});
    else window.scrollTo(0,0);
  }
  function go(id) {
    if (location.hash==='#'+id) route();
    else location.hash=id;
  }
  addEventListener('hashchange',route);

  // Practice: the answer key lives in each lesson. Mixed quizzes include the
  // original code so that questions like "What happens on line 2?" stand alone.
  function mark(l,choice) {
    const correct = choice===find(l,'.quiz').dataset.correct;
    const stats = state.history[l.id] ||= { tries:0,hits:0,streak:0,due:0 };
    stats.tries++;
    if (correct) {
      stats.hits++;
      stats.streak++;
      flag('passed',l.id,true);
    } else stats.streak=0;
    flag('missed',l.id,!correct);
    stats.due = Date.now() + (correct?[1,3,7,14,30][Math.min(stats.streak-1,4)]*86400000:0);
    save();
    refresh();
    return correct;
  }
  function feedback(l,ok) {
    return (ok?'Correct. ':'Review this one. ')+read(l,'.explanation p');
  }
  function shuffle(items) {
    const copy = [...items];
    for (let i=copy.length-1;i>0;i--) {
      const j = Math.floor(Math.random()*(i+1));
      [copy[i],copy[j]]=[copy[j],copy[i]];
    }
    return copy;
  }
  function quizSession(pool) {
    const area = $('review');
    const queue = shuffle(pool).slice(0,10);
    let index = 0;
    const missed = [];
    if (!queue.length) {
      area.textContent = 'Nothing waiting for review. Try a mixed quiz to practise new questions.';
      return;
    }
    function render() {
      area.replaceChildren();
      if (index === queue.length) {
        area.append(make('h3','Score · '+(index-missed.length)+' / '+index));
        if (missed.length) {
          area.append(make('p','Revisit these lessons or try the missed questions again.'));
          missed.forEach(l=>area.append(link(l.id,title(l)),make('br')));
          area.append(button('Retry this set',()=>quizSession(missed)));
        } else area.append(make('p','All correct. Try rebuilding one example from memory.'));
        area.append(button('Finish',()=>area.replaceChildren()));
        return;
      }
      const l = queue[index];
      const field = find(l,'fieldset').cloneNode(true);
      all('input',field).forEach(input=>{
        input.name = 'review-question';
        input.checked = false;
      });
      const message = make('p');
      const check = button('Check answer',()=>{
        const picked = find(field,'input:checked');
        if (!picked) { message.textContent='Choose an answer first.'; return; }
        const ok = mark(l,picked.value);
        if (!ok) missed.push(l);
        message.textContent = feedback(l,ok);
        field.disabled = true;
        const next = button(index+1===queue.length?'See results':'Next question',()=>{index++;render();});
        check.replaceWith(next);
        next.focus();
      });
      area.append(make('h3','Question '+(index+1)+' of '+queue.length+' · '+title(l)),
        make('pre',read(l,'.example')),field,message,check,
        button('End quiz',()=>area.replaceChildren()));
    }
    render();
    area.scrollIntoView({block:'nearest'});
  }
  $('random-quiz').onclick = ()=>quizSession(lessons);
  $('retry').onclick = ()=>quizSession(state.missed.map(id=>$(id)));
  $('random-drill').onclick = ()=>go(shuffle([...bugs,...recalls])[0].id);

  for (const l of lessons) {
    find(l,'header').append(make('p','','lesson-status'));
    const feedbackBox = find(l,'.feedback');
    const check = find(l,'[data-action="check"]');
    let graded = false;
    find(l,'fieldset').onchange = ()=>{
      graded = false;
      feedbackBox.textContent='';
      find(l,'.explanation').open=false;
    };
    check.onclick = ()=>{
      const selected = find(l,'input:checked');
      if (!selected) { feedbackBox.textContent='Pick an answer first.'; return; }
      if (graded) return;
      graded=true;
      const ok=mark(l,selected.value);
      feedbackBox.textContent=feedback(l,ok);
      feedbackBox.dataset.result=ok?'pass':'retry';
    };
    for (const [action,key] of [['complete','done'],['bookmark','bookmarks']]) {
      find(l,'[data-action="'+action+'"]').onclick = ()=>{
        flag(key,l.id,!state[key].includes(l.id));
        save();
        refresh();
      };
    }
    find(l,'[data-action="load"]').onclick = ()=>openSheet('example-'+l.id);
    find(l,'[data-action="challenge"]').onclick = ()=>openSheet('challenge-'+l.id);
    find(l,'textarea').oninput = e=>{state.notes[l.id]=e.target.value;save(true);};
  }
  for (const b of bugs) find(b,'button').onclick = ()=>openSheet(b.id);
  for (const r of recalls) {
    const box=find(r,'textarea');
    box.maxLength=5000;
    box.oninput=()=>{state.attempts[r.id]=box.value;save(true);};
    const comparison=make('p');
    const compare=button('Compare from memory',()=>{
      const sample = read(r,'.pattern');
      const simplify = text=>text.trim().replace(/\r\n/g,'\n').split('\n').map(s=>s.trim()).join('\n');
      const input = simplify(box.value);
      if (!input) { comparison.textContent='Write your attempt first.'; return; }
      if (simplify(sample)===input) comparison.textContent='Exact match. Try a different variable name next.';
      else {
        const lines = input.split('\n');
        const model = simplify(sample).split('\n');
        let n=0;
        while (lines[n]===model[n] && n<Math.max(lines.length,model.length)) n++;
        comparison.textContent='First difference on line '+(n+1)+'. Another solution may work too. Compare the syntax below.';
      }
    });
    box.after(compare,comparison);
  }
  function restoreFields() {
    for (const l of lessons) find(l,'textarea').value = state.notes[l.id] ?? '';
    for (const r of recalls) find(r,'textarea').value = state.attempts[r.id] ?? '';
  }

  // Hand-traced examples explain state changes that the console cannot show.
  // Each frame holds the source line, the current values and a short explanation.
  const walkthroughs = {
    11: [
      [1,'i = 0','Start once. Is 0 smaller than 3? Yes, so enter the body.'],
      [2,'i = 0 · output 0','Print the current value before increasing it.'],
      [1,'i = 1','i++ adds one. The second test is 1 < 3.'],
      [2,'i = 1 · output 0, 1','This is the second pass even though the counter reads 1.'],
      [1,'i = 2','Update again. Is 2 smaller than 3?'],
      [2,'i = 2 · output 0, 1, 2','Print 2. Predict what happens after the next update.'],
      [1,'i = 3 · test false','3 < 3 is false. Four tests produced three passes.']
    ],
    12: [
      [1,'left = 3','Set the starting value once.'],
      ...[3,2,1].flatMap(n=>[
        [2,'left = '+n,n+' > 0 is true, so run the body.'],
        [3,'output '+n,'Read the value before subtracting one.'],
        [4,'left = '+(n-1),'Subtract one and go back to the condition.']
      ]),
      [2,'left = 0','The test fails. Skip the body and leave the loop.'],
      [6,'output Go','This line is outside the loop, so it runs once.']
    ],
    13: [
      [1,'shifts = [4, 6, 8]','Three values will move through the same instructions.'],
      [2,'total = 0','Create the running total once, before the first pass.'],
      [3,'hours = 4','Pick the first value.'],
      [4,'total = 0 + 4 = 4','Keep this result for the next pass.'],
      [3,'hours = 6','The next hours value is 6. The total still holds 4.'],
      [4,'total = 4 + 6 = 10','The left side is replaced by the sum.'],
      [3,'hours = 8','Pick the final value.'],
      [4,'total = 10 + 8 = 18','No more values remain.'],
      [6,'output 18','The log is outside the loop. You see only the final sum.']
    ],
    15: [
      [1,'minutes is a function','The definition stores instructions for later.'],
      [4,'minutes(4)','The inner call must finish before console.log can use its result.'],
      [2,'hours = 4','Multiply 4 by 60 and send 240 back to line 4.'],
      [4,'output 240','The caller receives 240 and prints it.'],
      [5,'minutes(1)','Start a fresh call with a new argument.'],
      [2,'hours = 1','Return 1 × 60. The previous call has already ended.'],
      [5,'output 60','Each call has its own value of hours.']
    ],
    16: [
      [4,'double(6)','Pause the assignment until the call finishes.'],
      [2,'n = 6 · expression = 12','The multiplication works. Which keyword would send the result back?'],
      [3,'return value = undefined','The function ends without an explicit return.'],
      [4,'answer = undefined','The caller stores the value it received.'],
      [5,'output undefined','Try adding return before the expression in the challenge.']
    ],
    21: [
      [8,'list = [6, 8, 10]','The first call supplies three shifts.'],
      [2,'count = 0','Start with no matches.'],
      [4,'h = 6 · count = 0','Six is too small. Skip the increment.'],
      [4,'h = 8 · count = 1','Exactly eight qualifies because of the equals sign.'],
      [4,'h = 10 · count = 2','Ten qualifies too. What would happen if return were inside this loop?'],
      [6,'return 2','The loop has finished. Send the total to the first caller.'],
      [9,'list = []','The second call gets an empty array.'],
      [2,'count = 0','The new call creates a new counter.'],
      [6,'return 0','There are no values to visit, so the initial count survives.']
    ]
  };
  for (const [id,steps] of Object.entries(walkthroughs)) {
    const lesson=$('lesson-'+id);
    const lines=read(lesson,'.example').split('\n');
    const panel=make('details',null,'walkthrough');
    const code=make('pre');
    const note=make('p');
    const stateLine=make('strong');
    const counter=make('p',null,'eyebrow');
    const live=make('div');
    live.setAttribute('aria-live','polite');
    live.append(counter,code,stateLine,note);
    let step=0;
    const prev=button('Previous step',()=>{step--;paint();});
    const next=button('Next step',()=>{step=(step+1)%steps.length;paint();});
    function paint() {
      const [line,values,why]=steps[step];
      counter.textContent='Step '+(step+1)+' of '+steps.length+' · Line '+line;
      code.replaceChildren();
      lines.forEach((text,i)=>code.append(make(i+1===line?'mark':'span',(i+1)+'  '+text),'\n'));
      stateLine.textContent=values;
      note.textContent=why;
      prev.disabled=step===0;
      next.textContent=step===steps.length-1?'Trace again':'Next step';
    }
    panel.append(make('summary','Trace this example step by step'),live,prev,' ',next);
    find(lesson,'.reveal').before(panel);
    paint();
  }

  // Editor. Each exercise gets its own version of the original snippet.
  const env=$('environment');
  const result=$('console');
  const status=$('run-status');
  const hintBox=make('details',null,'editor-hint');
  hintBox.append(make('summary','Hint'),make('p'));
  $('lab-task').after(hintBox);
  const saveDraft=button('Download code',()=>{
    const a=make('a');
    a.href=URL.createObjectURL(new Blob([editor.value],{type:'text/javascript'}));
    a.download=state.sheet+'.js';
    document.body.append(a);
    a.click();
    a.remove();
    setTimeout(()=>URL.revokeObjectURL(a.href),30000);
  });
  $('restore').after(' ',saveDraft);
  const warning=make('p','Use JavaScript mode for loops. Browser preview runs page code and a loop that never stops can freeze the tab. Use only your own trusted code.','runner-warning');
  $('editor-help').after(warning);
  // With only the HTML and JS installed, avoid a column of numbers above the editor.
  function updateGutter() {
    $('line-numbers').hidden = !Array.from(document.styleSheets).some(sheet=>sheet.href?.split('?')[0].endsWith('/style.css'));
  }
  updateGutter();
  addEventListener('load',updateGutter);
  editor.maxLength=limit;
  function numbers() {
    const n=editor.value.split('\n').length;
    $('line-numbers').textContent=Array.from({length:n},(_,i)=>i+1).join('\n');
    $('line-numbers').scrollTop=editor.scrollTop;
  }
  editor.onscroll=()=>$('line-numbers').scrollTop=editor.scrollTop;
  function clearConsole() {
    result.replaceChildren();
    status.textContent='';
    status.removeAttribute('data-result');
    $('diagnosis').hidden=true;
  }
  function openSheet(key,navigate=true) {
    stopRun();
    clearConsole();
    state.sheet=key;
    const item=work.get(key);
    $('back-to-lesson').href='#'+item.id;
    $('back-to-lesson').textContent=item.bug?'Back to bug hunt':key==='scratch'?'Course map':'Back to lesson';
    $('lab-title').textContent=item.label;
    $('lab-task').textContent=(item.challenge?'Challenge · ':'')+item.task;
    hintBox.hidden=!item.hint;
    hintBox.open=false;
    find(hintBox,'p').textContent=item.hint || '';
    $('test').disabled=item.target===undefined;
    $('restore').textContent=key==='scratch'?'Clear draft':'Restore example';
    editor.value=state.drafts[key] ?? item.source;
    env.value=state.modes[key] || item.mode;
    warning.hidden=env.value!=='dom';
    numbers();
    if (navigate) {save();go('lab');}
  }
  $('scratch').textContent='Free practice';
  $('scratch').onclick=()=>openSheet('scratch');
  $('restore').onclick=()=>{
    const key=state.sheet;
    ask('Replace this draft with its starting code? Other drafts will stay as they are.',
      key==='scratch'?'Clear':'Restore',()=>{
        delete state.drafts[key];
        delete state.modes[key];
        openSheet(key);
      });
  };
  env.onchange=()=>{
    stopRun();
    clearConsole();
    state.modes[state.sheet]=env.value;
    warning.hidden=env.value!=='dom';
    save();
  };
  editor.oninput=()=>{
    if (active) stopRun();
    status.textContent='Edited · Run again to update the console.';
    status.removeAttribute('data-result');
    $('diagnosis').hidden=true;
    state.drafts[state.sheet]=editor.value;
    numbers();
    save(true);
  };
  editor.onkeydown=e=>{
    if (e.isComposing) return;
    if ((e.ctrlKey || e.metaKey) && e.key==='Enter') {
      e.preventDefault();
      run(e.shiftKey && !$('test').disabled);
    } else if (e.key==='Enter' && !e.shiftKey && !e.altKey) {
      const before=editor.value.slice(0,editor.selectionStart).split('\n').pop();
      const indent=before.match(/^\s*/)[0]+(/[{[(]\s*$/.test(before)?'  ':'');
      if (indent && typeof document.execCommand==='function') {
        e.preventDefault();
        if (!document.execCommand('insertText',false,'\n'+indent)) {
          editor.setRangeText('\n'+indent,editor.selectionStart,editor.selectionEnd,'end');
          editor.oninput();
        }
      }
    }
  };
  function advice(error) {
    if (/document is not defined|window is not defined|Can't find variable: (document|window)/i.test(error))
      return 'Switch the environment to Browser preview. The JavaScript worker has no page or window.';
    if (/ReferenceError/i.test(error)) return 'Check the name letter by letter. Was it declared earlier in this scope? Text needs quotes.';
    if (/SyntaxError|Unexpected token/i.test(error)) return 'Match each quote, bracket and brace. Check the previous line too. A missing closing symbol often shows up one line later.';
    if (/is not a function/i.test(error)) return 'Log typeof for the value before the call. Check its spelling and whether that type has this method.';
    if (/null|undefined/i.test(error)) return 'Log the value just before this line. Check your selector, array position and whether the function returned a result.';
    if (/RangeError/i.test(error)) return 'Look for a call that repeats itself without reaching a stopping case, or a number outside the allowed range.';
    if (/timed out|limit/i.test(error)) return 'Trace the first three passes on paper. Does the counter change towards the stopping condition? Try fewer iterations.';
    return 'Reduce the program to the first failing line, log its inputs, then change one thing at a time.';
  }

  // Runner. A new sandboxed, opaque-origin iframe owns each execution.
  // Ordinary JS runs in its own disposable worker. Browser exercises run
  // in the frame itself so buttons and canvases remain interactive.
  // This is for personal exercises, not a hostile-code execution service.
  function monitor(send) {
    let count=0;
    let bytes=0;
    const describe = value => {
      if (typeof value==='bigint') return String(value)+'n';
      if (typeof value!=='object' || value===null) return String(value);
      if (value instanceof Error) return String(value);
      if (value instanceof Date) return value.toISOString();
      if (value instanceof Set || value instanceof Map) return value.constructor.name+' '+describe([...value]);
      if (value.nodeType===1) return value.outerHTML;
      const seen=new WeakSet();
      try {
        return JSON.stringify(value,(_,x)=>{
          if (typeof x==='bigint') return String(x)+'n';
          if (x && typeof x==='object') {
            if (seen.has(x)) return '[Repeated reference]';
            seen.add(x);
          }
          return x;
        }) ?? String(value);
      } catch { return '[Object]'; }
    };
    for (const level of ['log','info','debug','warn','error','table','dir']) {
      console[level]=(...args)=>{
        if (count>=300 || bytes>=60000) throw new Error('Console limit reached. Try a shorter loop.');
        const line=args.map(describe).join(' ').slice(0,4000);
        count++;
        bytes+=line.length;
        send({kind:'line',line,level});
      };
    }
    addEventListener('error',event=>{
      const line=event.lineno?'Line '+event.lineno+' · ':'';
      send({kind:'failure',message:line+(event.message || String(event.error))});
      event.preventDefault();
    });
    addEventListener('unhandledrejection',event=>{
      send({kind:'failure',message:'Promise rejected · '+String(event.reason)});
      event.preventDefault();
    });
    // Wait for learner timers before grading asynchronous output.
    const timers=new Set();
    const later=self.setTimeout.bind(self);
    const cancel=self.clearTimeout.bind(self);
    const repeat=self.setInterval.bind(self);
    const report=()=>send({kind:'timers',pending:timers.size});
    self.setTimeout=(fn,delay,...args)=>{
      const id=later(()=>{
        timers.delete(id);
        try {fn(...args);} finally {report();}
      },delay);
      timers.add(id);
      report();
      return id;
    };
    self.setInterval=(fn,delay,...args)=>{
      const id=repeat(fn,delay,...args);
      timers.add(id);
      report();
      return id;
    };
    self.clearInterval=self.clearTimeout=id=>{
      cancel(id);
      timers.delete(id);
      report();
    };
  }
  // This function is serialised into the iframe. It must not capture
  // any application variables or pass application storage into the frame.
  function bridge(token,mode,source,setup) {
    const send=data=>parent.postMessage({token,data},'*');
    const blob=text=>URL.createObjectURL(new Blob([text],{type:'text/javascript'}));
    try {
      if (mode==='worker') {
        const url=blob(source);
        const bootstrap='('+setup.toString()+')(data=>self.postMessage(data));\n'+
          'try { importScripts('+JSON.stringify(url)+'); self.postMessage({kind:"ready"}); }'+
          'catch(e) { const loc=String(e.stack||"").match(/blob:[^\\s]+?:(\\d+):\\d+/);'+
          'self.postMessage({kind:"failure",message:(loc?"Line "+loc[1]+" · ":"")+String(e)}); }';
        const worker=new Worker(blob(bootstrap));
        worker.onmessage=e=>send(e.data);
        worker.onerror=e=>send({kind:'failure',message:e.message || 'Worker failed to start.'});
        addEventListener('pagehide',()=>worker.terminate());
      } else {
        setup(send);
        const script=document.createElement('script');
        script.textContent=source;
        document.head.append(script);
        send({kind:'ready'});
      }
    } catch (err) { send({kind:'failure',message:String(err)}); }
  }
  let active=null;
  function stopRun() {
    if (!active) return;
    clearTimeout(active.deadline);
    clearTimeout(active.quiet);
    active=null;
    const fresh=$('frame').cloneNode(false);
    fresh.removeAttribute('srcdoc');
    $('frame').replaceWith(fresh);
    $('preview').hidden=true;
    $('stop').disabled=true;
  }
  function failure(message) {
    stopRun();
    status.dataset.result='retry';
    status.textContent='Run stopped · '+message;
    $('diagnosis').hidden=false;
    $('error-hint').textContent=advice(message);
  }
  function compare(job) {
    const normalise=text=>text.replace(/\r\n?/g,'\n').trim().split('\n').map(x=>x.trimEnd());
    const got=normalise(job.lines.join('\n'));
    const expected=normalise(job.item.target);
    const n=Math.max(got.length,expected.length);
    for (let i=0;i<n;i++) {
      if (got[i]!==expected[i]) {
        status.dataset.result='retry';
        status.textContent='Check output line '+(i+1)+'. Expected '+JSON.stringify(expected[i]??'(no line)')+
          ' and got '+JSON.stringify(got[i]??'(no line)')+'.';
        $('diagnosis').hidden=false;
        $('error-hint').textContent=job.item.hint || 'Trace each value up to the first difference.';
        return;
      }
    }
    status.dataset.result='pass';
    status.textContent='Output matches ✓ · Try explaining why it works without looking at the solution.';
    if (job.item.challenge || job.item.bug) {
      flag(job.item.bug?'fixed':'solved',job.item.id,true);
      save();
      refresh();
    }
  }
  function settle(job) {
    clearTimeout(job.quiet);
    if (!job.ready || job.pending) return;
    job.quiet=setTimeout(()=>{
      if (active!==job) return;
      if (job.check) compare(job);
      else status.textContent=job.lines.length?'Run complete · '+job.lines.length+' console entries.':
        'No console output yet. Use console.log() to inspect a value.';
      if (job.mode==='worker') stopRun();
      else {
        clearTimeout(job.deadline);
        job.check=false;
        job.interactive=true;
      }
    },job.lines.length?350:1000);
  }
  addEventListener('message',event=>{
    const job=active;
    if (!job || event.source!==$('frame').contentWindow || event.data?.token!==job.token) return;
    const data=event.data.data;
    if (!record(data)) return;
    if (data.kind==='failure') return failure(String(data.message).slice(0,1000));
    if (data.kind==='ready') job.ready=true;
    else if (data.kind==='timers') {
      job.pending=Number(data.pending);
      if (job.pending) status.textContent='Waiting for timers…';
    } else if (data.kind==='line' && typeof data.line==='string') {
      if (job.lines.length>=300) return failure('Console limit reached.');
      const line=data.line.slice(0,4000);
      job.lines.push(line);
      result.append(make('span',line+'\n',data.level==='error'?'log-error':data.level==='warn'?'log-warn':'log-entry'));
      result.scrollTop=result.scrollHeight;
    } else return;
    if (!job.interactive) settle(job);
  });
  function run(check=false) {
    stopRun();
    clearConsole();
    save();
    const source=editor.value;
    if (!source.trim()) { status.textContent='Type some JavaScript first.'; return; }
    const mode=env.value;
    const token=Array.from(crypto.getRandomValues(new Uint32Array(4))).join('-');
    const job=active={token,mode,item:work.get(state.sheet),lines:[],check,ready:false,pending:0};
    $('stop').disabled=false;
    $('preview').hidden=mode!=='dom';
    status.textContent=check?'Checking your output…':'Running…';
    job.deadline=setTimeout(()=>{
      if (job===active) failure('Run timed out after 12 seconds. Check your loop or timer.');
    },12000);
    // Escape '<' so even HTML strings in the editor cannot end the bootstrap script.
    const input=JSON.stringify(source).replace(/</g,'\\u003c');
    const policy="default-src 'none'; script-src 'unsafe-inline' blob: data:; worker-src blob:; "+
      "connect-src data: blob:; style-src 'unsafe-inline'; img-src data: blob:; form-action 'none'; base-uri 'none'";
    const frame=$('frame');
    frame.setAttribute('sandbox','allow-scripts');
    frame.srcdoc='<!doctype html><html><head><meta charset="utf-8">'+
      '<meta http-equiv="Content-Security-Policy" content="'+policy+'"></head><body>'+
      '<script>('+bridge.toString()+')("'+token+'","'+mode+'",'+input+','+monitor.toString()+');<\/script></body></html>';
  }
  $('run').onclick=()=>run();
  $('test').onclick=()=>run(true);
  $('stop').onclick=()=>{stopRun();status.textContent='Stopped.';};
  $('clear').onclick=()=>{clearConsole();if (active) status.textContent='Console cleared. Run still active.';};
  addEventListener('pagehide',stopRun);

  // Initialise only after all handlers exist. Without this script the same
  // document still works as a readable, offline course.
  all('[data-live]').forEach(node=>node.hidden=false);
  $('reader-note').hidden=true;
  restoreFields();
  openSheet(state.sheet,false);
  refresh();
  route();
  if (!blocked && saveNotice.hidden) save();
  document.documentElement.classList.add('js');
})();
