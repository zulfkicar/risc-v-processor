'use strict';

// Test-only RV32I model. Input is a list of tuples, never decoded simulator output.
// Keep reference data unsigned, use BigInt arithmetic and address memory by byte.
const unsigned = value => BigInt.asUintN(32,value);
const signed = value => BigInt.asIntN(32,value);
const bits = (value,width) => BigInt.asUintN(width,BigInt(value)).toString(2).padStart(width,'0');
const regs = n => bits(n,5);
const funcs = {
  add:'000', sub:'000', sll:'001', slt:'010', sltu:'011', xor:'100', srl:'101', sra:'101', or:'110', and:'111',
  addi:'000', slli:'001', slti:'010', sltiu:'011', xori:'100', srli:'101', srai:'101', ori:'110', andi:'111',
  beq:'000', bne:'001', blt:'100', bge:'101', bltu:'110', bgeu:'111'
};

// Concatenate fields in diagram order, independently of the simulator's masks.
function referenceWord([op,d,a,k]) {
  const f = funcs[op];
  const high = ['sub','sra','srai'].includes(op) ? '0100000' : '0000000';
  if (op === 'lui' || op === 'auipc') return bits(a,20)+regs(d)+(op === 'lui' ? '0110111':'0010111');
  if (op === 'jal') {
    const n = bits(a,21);
    return n[0]+n.slice(10,20)+n[9]+n.slice(1,9)+regs(d)+'1101111';
  }
  if (op.startsWith('b')) {
    const n = bits(k,13);
    return n[0]+n.slice(2,8)+regs(a)+regs(d)+f+n.slice(8,12)+n[1]+'1100011';
  }
  const n = bits(k,12);
  if (op === 'sw') return n.slice(0,7)+regs(d)+regs(a)+'010'+n.slice(7)+'0100011';
  if (op === 'lw' || op === 'jalr') return n+regs(a)+(op === 'lw'?'010':'000')+regs(d)+(op === 'lw'?'0000011':'1100111');
  if (['slli','srli','srai'].includes(op)) return high+regs(k)+regs(a)+f+regs(d)+'0010011';
  if (op.endsWith('i') || op === 'sltiu') return n+regs(a)+f+regs(d)+'0010011';
  return high+regs(k)+regs(a)+f+regs(d)+'0110011';
}

function model(program) {
  const registers = Array(32).fill(0n);
  const bytes = new DataView(new ArrayBuffer(256));
  let index = 0;
  function snapshot() {
    return {pc:index*4, regs:registers.map(n=>Number(signed(n))),
      mem:Array.from({length:64},(_,i)=>bytes.getInt32(4*i,true))};
  }
  function advance() {
    const [op,d,a,k] = program[index];
    const pc = BigInt(index)*4n;
    let next = index + 1;
    let result, taken;
    const x = registers[a];
    const y = op.endsWith('i') || op === 'sltiu' ? unsigned(BigInt(k ?? 0)) : registers[k];
    const lhs = registers[d], rhs = registers[a];
    switch (op) {
      case 'add': case 'addi': result = x+y; break;
      case 'sub': result = x-y; break;
      case 'slt': case 'slti': result = BigInt(signed(x)<signed(y)); break;
      case 'sltu': case 'sltiu': result = BigInt(x<y); break;
      case 'and': case 'andi': result = x&y; break;
      case 'or': case 'ori': result = x|y; break;
      case 'xor': case 'xori': result = x^y; break;
      case 'sll': case 'slli': result = x * 2n**(y%32n); break;
      case 'srl': case 'srli': result = x / 2n**(y%32n); break;
      case 'sra': case 'srai': result = signed(x) >> (y%32n); break;
      case 'lui': result = BigInt(a)*4096n; break;
      case 'auipc': result = pc+BigInt(a)*4096n; break;
      case 'beq': taken = lhs === rhs; break;
      case 'bne': taken = lhs !== rhs; break;
      case 'blt': taken = signed(lhs)<signed(rhs); break;
      case 'bge': taken = signed(lhs)>=signed(rhs); break;
      case 'bltu': taken = lhs<rhs; break;
      case 'bgeu': taken = lhs>=rhs; break;
      case 'jal': result = pc+4n; next = index + a/4; break;
      case 'jalr': result = pc+4n; next = Number(unsigned(x+BigInt(k))/2n)/2; break;
      case 'lw': case 'sw': {
        const address = Number(unsigned(x+BigInt(k)));
        if (address % 4 || address > 252) throw new Error('Invalid generated address');
        if (op === 'lw') result = BigInt(bytes.getUint32(address,true));
        else bytes.setUint32(address,Number(registers[d]),true);
        break;
      }
      default: throw new Error('Unknown reference operation ' + op);
    }
    if (taken) next = index + k/4;
    if (!Number.isInteger(next) || next < 0 || next > program.length) throw new Error('Invalid generated target');
    if (d && result !== undefined) registers[d] = unsigned(result);
    index = next;
    return taken;
  }
  return {snapshot,advance};
}

module.exports = {model, referenceWord};
