'use strict';

const $ = id => document.getElementById(id);
const {assemble, hex} = RV;
let pipeline, piped = false, timer;
let source = Machine.example;
let program = assemble(source);
let run = Machine.timeline(program);
function element(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

function showStop(message) {
  $('stop').textContent = message;
  $('stop').hidden = !message;
}

function render() {
  showStop('');
  renderBoard();
  refreshWorkspace();
}

function restart() {
  pause();
  pipeline = piped ? Pipeline.create(program) : null;
  run = pipeline?.trace ?? Machine.timeline(program);
  render();
}

$('reset').onclick = restart;
$('step').onclick = () => {
  pause();
  (pipeline ?? run).step();
  render();
};
$('run').onclick = () => {
  pause();
  for (let n=0; n<Machine.runLimit; n++) {
    if (!(pipeline ?? run).step()) break;
  }
  render();
  if (!$('step').disabled) showStop('Paused after '+Machine.runLimit+(piped?' cycles.':' steps.'));
};

function pause() {
  clearTimeout(timer);
  timer = null;
  $('play').textContent = '▶ Play';
}

$('play').onclick = () => {
  if (timer) return pause();
  let remaining = Machine.runLimit;
  $('play').textContent = 'Ⅱ Pause';
  function advance() {
    (pipeline ?? run).step();
    render();
    if ($('step').disabled || !--remaining) {
      pause();
      if (!$('step').disabled) showStop('Playback limit reached.');
    } else timer = setTimeout(advance,Number($('speed').value));
  }
  advance();
};
for(const mode of ['single','pipe']) $(mode).onclick = () => {
  if (piped === (mode==='pipe')) return;
  piped = !piped;
  restart();
};

function renderBoard() {
  const {current,done,fault,transition} = run.frame;
  const lastStep = current.steps ? run.at(current.steps-1) : null;
  const state = pipeline?.state ?? Datapath.single(run.frame,program,lastStep);
  const n = piped ? state.cycle : current.steps;
  $('single').setAttribute('aria-pressed',!piped);
  $('pipe').setAttribute('aria-pressed',piped);
  if (!$('processor').hidden) $('drawing').innerHTML = Datapath.draw(state,piped);
  $('metrics').textContent = 'Cycle '+n+'   ·   '+current.steps+' retired   ·   CPI '+(current.steps?(n/current.steps).toFixed(2):'—');
  $('forward').textContent = piped ? 'Cycle' : 'Execute next';
  const stopped = piped ? pipeline.stopped : done || !!fault;
  $('step').disabled = $('run').disabled = $('play').disabled = stopped;
  if(piped) {
    $('signal').textContent = state.stalls+' stalls  ·  '+state.flushed+' flushed  /  '+ (state.events.join('  ·  ') || state.pending ||
      (pipeline.stopped?'Pipeline drained':!n?'Ready · Cycle fetches the first instruction.':state.slots[4]?'Retired '+state.slots[4].inst.text:'No retirement this cycle'));
  } else {
    $('signal').textContent = (fault?'Blocked':lastStep?'Executed':'Next')+'  /  '+state.slots[0].inst.text+'  /  '+(fault || (lastStep ?? transition).note);
  }
}

$('draft').value = source;
Machine.examples.forEach((item,i)=>$('presets').add(new Option(item.title,i)));

function refreshWorkspace() {
  const {current,done,fault,transition} = run.frame;
  const state = pipeline?.state ?? current;
  const changed = $('draft').value !== source;
  const stopped = piped ? pipeline.stopped : done || fault;
  const last = current.steps ? run.at(current.steps-1) : null;
  const hexMode = $('base').value==='hex';
  const number = value => hexMode ? hex(value) : String(value);
  const feedback = $('feedback');
  feedback.classList.toggle('invalid',!!(fault && stopped));
  feedback.textContent = changed ? 'Assemble to run your changes.' :
    fault && stopped ? fault : done ? 'Finished · '+current.steps+' instructions executed.' :
    piped ? 'Cycle '+state.cycle+' · '+current.steps+' retired · '+(state.events.join(' · ')||'Pipeline') :
    current.steps ? last.note : 'Assembled · '+program.length+' instructions';
  $('pc').textContent = 'PC '+current.pc;
  $('words').replaceChildren();
  for(const row of program) {
    const line = element('div','',row.pc===(done?transition.inst.pc:current.pc)?'selected':'');
    line.append(element('span',String(row.pc).padStart(3,'0')),element('b',hex(row.word)),element('span',row.text));
    $('words').append(line);
  }
  const active = $('words').querySelector('.selected');
  if(active) $('words').scrollTop = active.offsetTop - $('words').clientHeight/2 + 14;
  for (const [id,values] of [['registers',state.regs],['ram',state.mem]]) {
    const target = $(id);
    target.replaceChildren();
    const store = piped ? state.slots[3] : last;
    const dest = piped ? state.slots[4]?.inst.rd : last?.inst.rd;
    values.forEach((v,i)=>{
      const reg = id==='registers';
      const focus = reg ? i && i===dest : store?.inst.format==='S' && (store.address>>>2)===i && store!==state.bad;
      const line = element('div','',focus?'selected':'');
      line.append(element('span',reg?'x'+i:String(i*4).padStart(3,'0')));
      if(reg) line.append(element('span',RV.abi[i]));
      line.append(element('b',number(v)));
      target.append(line);
      if(focus) target.scrollTop = line.offsetTop-target.clientHeight/2;
    });
  }
  if(changed) $('step').disabled = $('run').disabled = $('play').disabled = true;
}
function setProcessor(visible) {
  pause();
  $('processor').hidden = !visible;
  $('blocks').setAttribute('aria-expanded',visible);
  $('blocks').textContent = visible ? 'Hide processor' : 'Show processor';
  if (visible) render();
}
$('blocks').onclick = ()=>setProcessor($('processor').hidden);
document.addEventListener('keydown',event=>{
  if(event.shiftKey && event.key.toLowerCase()==='t' && !event.repeat && !event.target.matches('textarea,input,select')) $('blocks').click();
});
$('base').onchange = refreshWorkspace;
$('draft').oninput = ()=>{ pause(); render(); };
$('presets').onchange = ()=>{
  if (!$('presets').value) return;
  $('draft').value = Machine.examples[Number($('presets').value)].source;
  $('presets').value = '';
  assembleDraft();
};
function assembleDraft() {
  pause();
  const text = $('draft').value;
  try { program = assemble(text); }
  catch(error) {
    $('feedback').textContent = error.message;
    $('feedback').classList.add('invalid');
    const n = Number(/^Line (\d+)/.exec(error.message)?.[1]||1)-1;
    const lines = text.split('\n');
    const start = lines.slice(0,n).reduce((sum,line)=>sum+line.length+1,0);
    $('draft').focus();
    $('draft').setSelectionRange(start,start+lines[n].length);
    return false;
  }
  source = text;
  restart();
  return true;
}
$('assembleNow').onclick = assembleDraft;
render();
