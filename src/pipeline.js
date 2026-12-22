'use strict';

const Pipeline = (() => {
  const cpu = typeof module === 'undefined' ? Machine : require('./machine');
  const load = i => i && cpu.widths[i.op] && i.format === 'I';
  const reads = (i,r) => r && i && (i.rs1 === r || i.rs2 === r);

  // Each snapshot contains the work done during this cycle and the inputs
  // latched for the next one. Stores reach RAM in MEM, retirement is in WB.
  function create(program) {
    const trace = cpu.timeline(program);
    const history = [{cycle:0, slots:[], next:[], fetch:0, serial:0,
      ...cpu.initial(), stalls:0, flushed:0, events:[], forwards:[]}];
    let cursor = 0;
    function tick(prev) {
      const [id,ex,mem,wb] = prev.next;
      const state = {...prev,cycle:prev.cycle+1,events:[],forwards:[],held:false,bubble:prev.held,regs:prev.regs.slice()};
      const inst = program[prev.fetch/4];
      const front = inst && {inst,id:prev.serial+1};
      const slots = state.slots = [front,id,ex,mem,wb];
      const next = state.next = [];
      const event = msg => state.events.push(msg);
      if (wb) {
        const {rd} = wb.inst;
        if (rd) state.regs[rd] = wb.value;
        state.steps++;
        state.pc = wb.target;
        // Check the independently timed result against architectural replay.
        if (trace.frame.current.pc !== wb.inst.pc || !trace.step() ||
            trace.frame.current.pc !== state.pc ||
            (rd && trace.frame.current.regs[rd] !== state.regs[rd])) {
          throw new Error('Retirement mismatch at clock ' + state.cycle);
        }
      }
      function trap(item,error,cut) {
        if (!(error instanceof cpu.StepFault)) throw error;
        state.pending = error.message;
        state.bad = item;
        event(error.message);
        state.cut = cut;
        state.fetch = program.length*4;
      }
      state.cut = 0;
      if (mem) {
        try {
          if (mem.address !== undefined) {
            if (!load(mem.inst)) state.mem = state.mem.slice();
            const value = cpu.access(state.mem,mem.inst.op,mem.address,mem.b);
            slots[3] = next[3] = {...mem,value};
          } else next[3] = mem;
        } catch (e) { trap(mem,e,3); }
      }
      if (state.pending) return state;
      if (prev.held) event('Bubble in EX');

      if (ex) {
        const i = ex.inst;
        function operand(key) {
          const r = i[key];
          if (r) {
            for (const [writer,path] of [[mem,'MEM'],[wb,'WB']]) {
              if (writer?.inst.rd === r) {
                if (path === 'MEM' && load(writer.inst)) throw new Error('Missing interlock');
                state.forwards.push({key,path});
                event(path + ' → EX · x' + r + ' = ' + writer.value);
                return writer.value;
              }
            }
          }
          return ex[key];
        }
        const a = operand('rs1'), b = operand('rs2');
        const out = slots[2] = {...ex,a,b,target:i.pc+4};
        try {
          if (cpu.widths[i.op]) out.address = (a+i.imm)>>>0;
          else {
            const regs = state.regs.slice();
            if (i.rs1) regs[i.rs1] = a;
            if (i.rs2) regs[i.rs2] = b;
            const t = cpu.preview(program,{...state,regs,pc:i.pc});
            out.value = t.value;
            out.target = t.after.pc;
            out.taken = t.taken;
          }
        } catch (e) { trap(out,e,2); return state; }
        next[2] = out;
        if (out.taken || i.op === 'jal' || i.op === 'jalr') {
          state.fetch = out.target;
          state.cut = 2;
          const count = Number(!!front)+Number(!!id);
          state.flushed += count;
          state.serial += Number(!!front);
          event('Redirect to PC ' + out.target + ' · flush ' + count);
          return state;
        }
        if (load(i) && reads(id?.inst,i.rd)) {
          state.held = true;
          state.stalls++;
          event('Load-use stall · hold IF and ID for x' + i.rd);
          next[0] = id;
          return state;
        }
      }
      if (id) next[1] = {...id,rs1:state.regs[id.inst.rs1],rs2:state.regs[id.inst.rs2]};
      if (front) {
        next[0] = front;
        state.fetch += 4;
        state.serial++;
      }
      return state;
    }
    function seek(n) {
      if (!history[n]) return false;
      cursor = n;
      trace.seek(history[n].steps);
      return true;
    }
    return {
      history,trace,seek,
      get state(){return history[cursor]},
      get stopped(){return cursor > 0 && !this.state.next.some(Boolean)},
      step(){
        if (this.stopped) return false;
        if (!history[cursor+1]) history.push(tick(this.state));
        return seek(cursor+1);
      }
    };
  }
  return {create};
})();
if (typeof module !== 'undefined') module.exports = Pipeline;
