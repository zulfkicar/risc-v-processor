# Assembly guide

| Group | Operations |
|---|---|
| Register arithmetic and logic | ADD SUB SLL SLT SLTU XOR SRL SRA OR AND |
| Immediate and upper bits | ADDI SLLI SLTI SLTIU XORI SRLI SRAI ORI ANDI LUI AUIPC |
| Memory and control | LB LH LW LBU LHU SB SH SW BEQ BNE BLT BGE BLTU BGEU JAL JALR |
| Ordering and environment | FENCE ECALL EBREAK |

Use x0–x31 or integer ABI names, including fp for s0. Mnemonics are case-insensitive. Use one instruction per line, commas, `#` comments and case-sensitive labels such as `.Ltest:`. Numeric labels can repeat. Use `1b` for the previous 1 and `1f` for the next. A standalone word such as `0xFFF08093` is decoded as machine code.

- Supported aliases are li, mv, neg, not, nop, j, jr, ret, beqz, bnez, bltz, bgez, bgtz, blez, bgt, ble, bgtu and bleu. One-operand JAL and JALR use ra. JALR accepts `rd, offset(base)` or `rd, base, offset`.
- Use decimal, 0x or 0b integers. Ordinary immediates are −2048…2047, shifts 0…31, LUI/AUIPC fields 0…1048575. LI accepts −2147483648…4294967295 and expands to one or two instructions. Branch and JAL offsets are even signed 13-bit and 21-bit byte counts relative to the current PC.
- Limits are 8192 source characters and 64 machine words after expansion. Execution starts at PC 0 with zeroed registers, including sp and ra. Initialise sp yourself for stack exercises. The 256-byte little-endian data memory accepts bytes at 0…255, aligned halfwords at 0…254 and aligned words at 0…252. Partial stores preserve adjacent bytes. Taken targets require four-byte alignment. One word past the program is the end. Other external targets fault.
- FENCE accepts no arguments or two sets such as `fence rw, rw` in iorw order. Accesses are already ordered on this single core. ECALL and EBREAK raise synchronous traps at the instruction PC with no retirement. There is no OS or privileged trap handler. Only .text and single-symbol .globl/.global metadata are accepted. They do not set an entry point or link symbols. No .data, relocations, MUL/DIV or compressed instructions.

## Further reading

[RISC-V base integer specification](https://docs.riscv.org/reference/isa/v20260120/unpriv/rv32.html), [assembly manual](https://github.com/riscv-non-isa/riscv-asm-manual/blob/main/src/asm-manual.adoc), [ABI register convention](https://riscv-non-isa.github.io/riscv-elf-psabi-doc/) and [riscv-opcodes](https://github.com/riscv/riscv-opcodes/blob/master/extensions/rv_i).
