'use strict';

const Datapath = (() => {
  const colors = ['#63efc2','#ffbe69','#86bdff','#ec9eff','#ff8994','#c1ed76','#6be3fb'];
  const names = ['IF','ID','EX','MEM','WB'];
  const titles = ['Fetch','Decode','Execute','Memory','Write-back'];
  const dim = '#425568';
  const color = item => item ? colors[(item.id-1)%colors.length] : dim;
  function single(frame,program,last) {
    const t = frame.fault ? null : last ?? frame.transition;
    const item = {inst:t?.inst ?? program[frame.current.pc/4],id:1};
    return {slots:Array(5).fill(item),bad:frame.fault && item};
  }

  function draw(state,pipe) {
    return names.map((name,k)=>{
      const item = state.slots[k];
      const flushed = item && k < state.cut;
      const i = flushed ? null : item?.inst;
      const active = i && item;
      const status = flushed ? 'Flushed' : i ? '#'+item.id+' '+i.op.toUpperCase() :
        k===2 && state.bubble ? 'Bubble' : '—';
      function block(title,used) {
        const on = active && used;
        return '<div class="unit'+(on?' lit':'')+'" aria-label="'+title+(on?' active':' idle')+'">'+title+'</div>';
      }
      let units;
      switch(k) {
        case 0: units = block('Instruction memory',true); break;
        case 1:
          units = block('Control unit',true)+block('Registers',i?.rs1!=null || i?.rs2!=null);
          break;
        case 2: {
          const branch = i?.format==='B' || i?.op==='jal' || i?.op==='jalr';
          const system = ['ecall','ebreak','fence'].includes(i?.op);
          units = block('ALU',!system && (!branch || i?.op==='jalr'))+
            block(system ? (i.op==='fence'?'Fence':'Trap') : 'Branch / jump',branch || system);
          break;
        }
        case 3: units = block('Data memory',Machine.widths[i?.op]); break;
        case 4: units = block('Register write',i?.rd && item!==state.bad); break;
      }
      return '<div class="stage" style="--light:'+color(active)+'"><div class="stageTitle">'+
        (pipe ? name+' · '+titles[k] : titles[k])+'</div><div class="units">'+units+'</div>'+
        (pipe ? '<code>'+status+'</code>' : '')+'</div>';
    }).join('');
  }
  return {draw,single};
})();
