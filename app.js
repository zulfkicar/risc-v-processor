'use strict';

const $ = id => document.getElementById(id);
const {assemble, hex} = RV;
let source = Machine.example;
let program = assemble(source);
let run = Machine.timeline(program);
const breakpoints = new Set();
const pageSize = 8;
let pageStart = 0;

function element(tag, text, cls) {
  const el = document.createElement(tag);
  el.textContent = text;
  if (cls) el.className = cls;
  return el;
}

const rs1 = ['rs1', 5], rs2 = ['rs2', 5], fn = ['funct3', 3], rd = ['rd', 5], opcode = ['opcode', 7];
const fields = {
  R: [['funct7', 7], rs2, rs1, fn, rd, opcode],
  I: [['imm[11:0]', 12], rs1, fn, rd, opcode],
  shift: [['funct7',7], ['shamt',5], rs1, fn, rd, opcode],
  U: [['imm[31:12]',20],rd,opcode],
  J: [['imm[20]',1],['imm[10:1]',10],['imm[11]',1],['imm[19:12]',8],rd,opcode],
  S: [['imm[11:5]', 7], rs2, rs1, fn, ['imm[4:0]', 5], opcode],
  B: [['imm[12]', 1], ['imm[10:5]', 6], rs2, rs1, fn, ['imm[4:1]', 4], ['imm[11]', 1], opcode]
};

function showWord(inst) {
  $('decoded').textContent = inst.text;
  $('word').textContent = hex(inst.word);
  $('format').textContent = inst.format + '-type';
  const binary = inst.word.toString(2).padStart(32, '0');
  let offset = 0;
  $('bits').replaceChildren();
  const shift = ['slli','srli','srai'].includes(inst.op);
  for (const [label, width] of fields[shift ? 'shift' : inst.format]) {
    const field = element('div', '', label === 'shamt' ? 'imm' : label.split('[')[0]);
    field.style.flexGrow = width;
    const high = 31 - offset;
    const meaning = ['rd','rs1','rs2'].includes(label) ? label + ' · x' + inst[label] : label;
    field.append(element('small', width === 1 ? 'Bit ' + high : 'Bits ' + high + '–' + (high - width + 1)),
      element('code', binary.slice(offset, offset + width)), element('b', meaning));
    $('bits').append(field);
    offset += width;
  }
  const branch = inst.format === 'B' || inst.format === 'J';
  const width = inst.format === 'J' ? 21 : branch ? 13 : 12;
  const raw = (inst.imm & ((1 << width) - 1)).toString(2).padStart(width, '0');
  $('sign').textContent = inst.format === 'R' ? 'Read rs1 and rs2. The destination rd receives the 32-bit result unless it is x0.' :
    shift ? 'Shift amount · ' + inst.imm + ' bits. The upper seven bits select the operation.' :
    inst.format === 'U' ? 'Upper 20 bits with twelve low zeros · ' + hex(inst.imm << 12) :
    (branch ? 'Offset with implicit low 0' : 'Immediate') + ' · ' + raw +
    ' → sign-extended ' + hex(inst.imm) + ' (' + inst.imm + (branch ? ' bytes)' : ')');
}

function showProgram(inst, done) {
  const list = $('listing');
  list.replaceChildren();
  for (const row of program) {
    const current = row.pc === inst.pc;
    const line = element('div', '', current ? 'active' : '');
    if (current) line.setAttribute('aria-current', 'step');
    const toggle = element('button', String(row.pc).padStart(3,'0'), 'address');
    toggle.dataset.pc = row.pc;
    toggle.setAttribute('aria-label', 'Breakpoint at PC ' + row.pc);
    toggle.setAttribute('aria-pressed', breakpoints.has(row.pc));
    toggle.onclick = () => {
      if (!breakpoints.delete(row.pc)) breakpoints.add(row.pc);
      toggle.setAttribute('aria-pressed', breakpoints.has(row.pc));
      showStop(breakpoints.size ? 'Breakpoints at PC ' + [...breakpoints].sort((a,b) => a-b).join(', ') + '.' :
        'All breakpoints cleared.');
    };
    line.append(element('span', current ? (done ? '✓' : '→') : ''), toggle, element('code', row.original));
    list.append(line);
  }
  if (program.at(-1).endLabels) {
    const end = element('div','');
    end.append(element('span',''),element('span',program.length * 4),element('code',program.at(-1).endLabels + ' (end)'));
    list.append(end);
  }
  const active = list.querySelector('.active');
  list.scrollTop = active.offsetTop - Math.max(0, (list.clientHeight - active.offsetHeight) / 2);
}

function showState({before, after, inst, address}) {
  $('values').replaceChildren();
  function add(name, a, b) {
    const changed = after && a !== b;
    const row = element('tr', '', changed ? 'change' : '');
    const key = element('th', name);
    key.scope = 'row';
    row.append(key, element('td', a), element('td', after ? (changed ? '→ ' : '') + b : '—'));
    $('values').append(row);
  }
  add('PC', before.pc, after?.pc);
  const registers = new Set([0, inst.rs1, inst.rs2, inst.rd]);
  before.regs.forEach((value, i) => {
    if (value || registers.has(i)) add('x' + i + (useABI ? ' ' + RV.abi[i] : ''), value, after?.regs[i]);
  });
  before.mem.forEach((value, i) => {
    if (value || address === i * 4) add('Mem[' + i * 4 + ']', value, after?.mem[i]);
  });
}

function showStop(message) {
  $('stop').hidden = !message;
  $('stop').textContent = message;
}

function showTrace(follow = true) {
  const cursor = run.frame.current.steps;
  const filter = $('filter').value;
  const matches = [];
  for (let index = 0; index < run.length; index++) {
    const {inst, address} = run.at(index);
    const control = inst.format === 'B' || inst.op === 'jal' || inst.op === 'jalr';
    if (filter === 'all' || (filter === 'bne' && control) || (filter === 'memory' && address !== undefined)) matches.push(index);
  }
  if (follow) {
    const next = matches.findIndex(index => index >= cursor);
    pageStart = Math.floor(Math.max(0, next < 0 ? matches.length - 1 : next) / pageSize) * pageSize;
  }
  $('position').textContent = cursor + ' / ' + run.length;
  $('latest').disabled = cursor === run.length;
  $('download').disabled = !cursor && !run.frame.fault;
  $('traceHint').textContent = !run.length && run.frame.fault ? 'Blocked before the first step. Export the fault or edit the source.' :
    !run.length ? 'Step or run to record the first instruction.' :
    !matches.length ? 'No recorded steps match this filter.' :
    'Select a step to inspect its inputs. Redo marks steps ahead of your position.';
  $('events').replaceChildren();
  for (const index of matches.slice(pageStart, pageStart + pageSize)) {
    const {inst,before,after,note} = run.at(index);
    const button = element('button','', 'event');
    button.dataset.step = index + 1;
    if (index === cursor) button.setAttribute('aria-current', 'step');
    button.append(element('strong', '#' + (index + 1)), element('code', 'PC ' + before.pc + ' → ' + after.pc),
      element('code',inst.text), element('span',note), element('small',index < cursor ? 'Done' : 'Redo'));
    button.onclick = () => {
      run.seek(index);
      render('Before step ' + (index + 1) + '. Redo or run to advance.');
      $('step').focus();
      $('phase').scrollIntoView({block:'center'});
    };
    $('events').append(button);
  }
  $('pager').hidden = matches.length <= pageSize;
  $('earlier').disabled = !pageStart;
  $('later').disabled = pageStart + pageSize >= matches.length;
  $('range').textContent = (pageStart+1) + '–' + Math.min(pageStart+pageSize,matches.length) + ' of ' + matches.length;
}

$('filter').onchange = () => showTrace();
$('earlier').onclick = () => { pageStart -= pageSize; showTrace(false); };
$('later').onclick = () => { pageStart += pageSize; showTrace(false); };
$('latest').onclick = () => {
  run.seek(run.length);
  render('Returned to the latest recorded state.');
  $('phase').focus();
};
function download(name, contents, type) {
  const blob = new Blob([contents], {type});
  const link = document.createElement('a');
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 30000);
}
$('download').onclick = () => download('rv32i-trace.json', JSON.stringify(run.exportTrace(), null, 2) + '\n', 'application/json');

function render(message = '') {
  const {current, transition, done, redo, fault} = run.frame;
  const inst = transition?.inst ?? program[current.pc / 4];
  const example = Machine.examples.find(item => item.source === source);
  $('title').textContent = example?.title ?? 'Custom program';
  $('subtitle').textContent = example ? example.lesson :
    'Assembled · ' + program.length + (program.length === 1 ? ' instruction' : ' instructions');
  const phase = done ? 'Last instruction' : fault ? 'Blocked instruction' : redo ? 'Replay instruction' : 'Next instruction';
  $('phase').textContent = phase + ' · PC ' + inst.pc;
  $('stateTitle').textContent = done ? 'Final step' : fault ? 'Step blocked' : redo ? 'Redo preview' : 'Step preview';
  $('count').textContent = (done ? 'Finished · ' : '') + current.steps + (current.steps === 1 ? ' step' : ' steps');
  showProgram(inst, done);
  showWord(inst);
  $('fault').hidden = !fault;
  $('note').hidden = Boolean(fault);
  $('note').textContent = transition?.note ?? '';
  $('fault').textContent = fault ? 'Line ' + inst.line + ' · ' + fault +
    ' State unchanged. Edit the source' + (current.steps ? ' or step back.' : '.') : '';
  showState(transition ?? {before:current, inst});
  $('hint').textContent = fault ? 'Before shows the current state. A dash means there is no result.' :
    done && source === Machine.example ? 'Compare the sum in x2 with Mem[64] and x3. The final write leaves x0 at zero.' :
    done ? 'The program has ended. Step back to review the last instruction.' :
    redo ? 'Redo restores this saved step, including memory.' :
    inst.format === 'B' ? 'The branch offset starts at this instruction’s PC. A false comparison advances by four bytes.' :
    inst.op === 'jalr' ? 'JALR clears bit zero of the target. The return address is the current PC plus four.' :
    'Before is the current state. Step commits the values under After.';
  $('forward').textContent = redo ? 'Redo' : 'Step';
  $('back').disabled = current.steps === 0;
  $('step').disabled = Boolean(done || fault);
  $('run').disabled = $('step').disabled;
  showStop(message);
  showTrace();
  $('live').textContent = $('count').textContent + '. PC ' + current.pc + '. ' +
    $('phase').textContent + ' ' + inst.text + '. ' + ($('note').hidden ? '' : $('note').textContent);
}

let useABI = false;
function restart() {
  useABI = program.some(row => row.code.toLowerCase().split(/[\s,()]+/).some(token =>
    token === 'fp' || RV.abi.includes(token)));
  run = Machine.timeline(program);
  $('filter').value = 'all';
  render();
}

$('run').onclick = () => {
  const reason = run.runUntil(breakpoints);
  const {current} = run.frame;
  const messages = {
    breakpoint:'Breakpoint at PC ' + current.pc + '. Run again to continue past it.',
    limit:'Paused after ' + Machine.runLimit + ' steps. Check the loop or run another batch.',
    fault:'Blocked at PC ' + current.pc + '. The failing instruction did not run.',
    finished:'Finished at PC ' + current.pc + '. Inspect the execution trace below.'
  };
  render(messages[reason]);
  if ($('run').disabled) $('phase').focus({preventScroll:true});
};
$('step').onclick = () => {
  if (!run.step()) return;
  render();
  if ($('step').disabled) $('phase').focus({preventScroll:true});
};
$('back').onclick = () => {
  if (!run.back()) return;
  render();
  if ($('back').disabled) $('phase').focus({preventScroll:true});
};
$('reset').onclick = restart;
function updateDraft() {
  $('error').textContent = '';
  $('source').removeAttribute('aria-invalid');
  $('saveSource').disabled = !$('source').value;
  $('editEffect').textContent = $('source').value === source ? 'Unchanged source keeps your run.' :
    'Assembling changed source clears registers, memory, breakpoints and history.';
}
Machine.examples.forEach((item,index) => $('examples').add(new Option(item.title,index)));
$('source').oninput = updateDraft;
function openEditor(blank) {
  $('editTitle').textContent = blank ? 'New program' : 'Edit source';
  $('source').value = blank ? '' : source;
  $('editor').querySelector('details').open = false;
  $('examples').selectedIndex = 0;
  updateDraft();
  $('editor').parentElement.showModal();
  $('source').setSelectionRange(0,0);
  $('source').scrollTop = 0;
}
$('edit').onclick = () => openEditor(false);
$('new').onclick = () => openEditor(true);
$('saveSource').onclick = () => download('program.s',$('source').value,'text/plain;charset=utf-8');
$('openSource').onclick = () => $('sourceFile').click();
let readId = 0;
$('editor').parentElement.addEventListener('close', () => { readId++; });
$('sourceFile').onchange = async () => {
  const file = $('sourceFile').files[0];
  if (!file) return;
  $('sourceFile').value = '';
  const request = ++readId;
  const original = $('source').value;
  try {
    if (file.size > 32768) throw new Error('File exceeds 32 KiB. Open a smaller UTF-8 source file.');
    const text = new TextDecoder('utf-8',{fatal:true}).decode(await file.arrayBuffer());
    if (request !== readId || !$('editor').parentElement.open) return;
    if (original !== $('source').value) throw new Error('Draft changed while opening. Open the file again.');
    if (text.includes('\0')) throw new Error('Expected UTF-8 source text, not a binary file.');
    $('source').value = text;
    updateDraft();
    $('source').focus();
    $('source').setSelectionRange(0,0);
    $('source').scrollTop = 0;
  } catch (error) {
    if (request === readId) $('error').textContent = error instanceof TypeError ?
      'Cannot decode this file. Choose UTF-8 assembly source.' : error.message;
  }
};
$('cancel').onclick = () => $('editor').parentElement.close();
$('example').onclick = () => {
  $('source').value = Machine.examples[$('examples').selectedIndex].source;
  updateDraft();
  $('source').focus();
  $('source').setSelectionRange(0,0);
  $('source').scrollTop = 0;
};
$('editor').onsubmit = e => {
  e.preventDefault();
  const draft = $('source').value;
  if (draft === source) {
    $('editor').parentElement.close();
    return;
  }
  try {
    program = assemble(draft);
  } catch (error) {
    $('error').textContent = error.message;
    $('source').setAttribute('aria-invalid', 'true');
    $('source').focus();
    const match = /^Line (\d+)/.exec(error.message);
    if (match) {
      const lines = draft.split(/[\n\u2028\u2029]/);
      const index = Number(match[1]) - 1;
      const start = lines.slice(0,index).reduce((sum,line) => sum + line.length + 1,0);
      $('source').setSelectionRange(start,start + lines[index].length);
      $('source').scrollTop = Math.max(0,(index - 2) * parseFloat(getComputedStyle($('source')).lineHeight));
    }
    return;
  }
  source = draft;
  breakpoints.clear();
  $('editor').parentElement.close();
  restart();
  ($('step').disabled ? $('edit') : $('step')).focus();
};
render();
