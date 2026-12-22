# RISC-V instruction lab

**Semester Project · CE-222 Computer Organization and Assembly Language**

When a loop gives the wrong answer, the final register values rarely tell you where it went wrong. This lab lets you step through a short RISC-V program and see how each instruction changes the program counter, registers and memory.

Set a breakpoint, step backward through a function call or save a trace to replay offline.

## Run your own assembly

Extract the whole ZIP, then open [index.html](index.html) directly in a modern browser. Keep the scripts and stylesheet beside it. No build, account, package install or network connection is needed. For an optional local web server, run the following from the project directory with Python 3 and open the [loopback page](http://127.0.0.1:8913/).

```sh
python -m http.server 8913 --bind 127.0.0.1
```

Select **Write a program**, paste this example or use **Open file** for UTF-8 source, then **Assemble** and **Run**.

```asm
    li a0, 0
    li t0, 5
1:  add a0, a0, t0
    addi t0, t0, -1
    bnez t0, 1b
    sw a0, 64(zero)
```

Expect **15** in x10 (a0) and Mem[64]. Change 5 to 10 in **Edit & examples** and predict the new sum. **Save .s** downloads the current draft, including comments, with LF line endings. Opening another file or loading an example replaces the draft. Cancel drops edits and keeps the run. Changed source starts a new run only after successful assembly. Errors select the offending line when available.

![Inspecting gcd.s. Both arguments are now 6, so BEQ at byte 8 jumps to byte 32.](docs/design/source-gcd-1280.png)

## Investigate a branch

Open [gcd.s](gcd.s), assemble it and select **008** in Program. Each **Run** advances past the current instruction, then stops before the next breakpoint, at a fault, at the end or after 256 steps. When a0 and a1 both reach 6, the branch leads to byte 32. The final store writes 6 at address zero.

- **Before** is the current state and **After** previews the next step. At completion the table shows the last committed change. A failed step leaves the machine untouched.
- Filter the execution trace to **Branches & jumps** or **Memory**. Select a row to see its inputs. **Redo** restores the saved step. **Latest** returns to the last recorded state. **Reset** clears history while retaining breakpoints.
- **Export JSON** includes the program words and committed steps up to the cursor, regardless of filter. Comments and labels stay out, but the words reveal your program. No input is sent to a service. History grows in memory and disappears on reload.

## Accepted source

| Group | Operations |
|---|---|
| Register arithmetic and logic | ADD SUB SLL SLT SLTU XOR SRL SRA OR AND |
| Immediate and upper bits | ADDI SLLI SLTI SLTIU XORI SRLI SRAI ORI ANDI LUI AUIPC |
| Memory and control | LW SW BEQ BNE BLT BGE BLTU BGEU JAL JALR |

Use x0–x31 or integer ABI names, including fp for s0. Mnemonics are case-insensitive. Use one instruction per line, commas, # comments and case-sensitive labels such as `.Ltest:`. Numeric labels can repeat. Use `1b` for the previous 1 and `1f` for the next. A standalone word such as `0xFFF08093` is decoded as machine code.

- Supported aliases are li, mv, neg, not, nop, j, jr, ret, beqz, bnez, bltz, bgez, bgtz, blez, bgt, ble, bgtu and bleu. One-operand JAL and JALR use ra. JALR accepts `rd, offset(base)` or `rd, base, offset`.
- Use decimal, 0x or 0b integers. Ordinary immediates are −2048…2047, shifts 0…31, LUI/AUIPC fields 0…1048575. LI accepts −2147483648…4294967295 and emits one or two labelled machine steps. Branch and JAL offsets are even signed 13-bit and 21-bit byte counts relative to the current PC.
- Limits are 8192 source characters, 32 KiB per opened file and 64 machine words after expansion. Execution starts at PC 0 with zeroed registers, including sp and ra. Initialise sp yourself for stack exercises. Separate 256-byte data memory allows aligned word addresses 0…252. Taken targets require four-byte alignment. One word past the program is the end. Other external targets fault.
- This is a teaching subset. Only .text and single-symbol .globl/.global metadata are accepted. They do not set an entry point or link symbols. No .data, relocations, MUL/DIV, ECALL, operating system or compressed instructions.

## Reproduce and verify

```sh
node --test
node replay.js countdown.json
```

Node 24.22.1, built-ins only. The second command matches the original 13-step countdown at PC 28. Substitute an exported JSON file to verify it with the same engine. Optional `node check-ui.js` uses locally installed Playwright 1.62.1 and Chrome (tested with 158.0.8127.108).

[Independent test model](reference.js) uses field strings, BigInt registers and byte memory. [512 deterministic bounded programs](differential.test.js) compare all 31 operations, every committed PC, all registers and all data words. These synthetic cases supplement [fixed execution traces](traces.test.js), [source scenarios](student.test.js) and [encoding vectors](vectors.test.js). They do not establish full ISA compatibility, external simulator agreement or student usability.

## Instruction references

References include the [RV32I specification](https://docs.riscv.org/reference/isa/v20260120/unpriv/rv32.html), [assembly manual](https://github.com/riscv-non-isa/riscv-asm-manual/blob/main/src/asm-manual.adoc), [ABI register convention](https://riscv-non-isa.github.io/riscv-elf-psabi-doc/) and [riscv-opcodes](https://github.com/riscv/riscv-opcodes/blob/master/extensions/rv_i). Six numerical expectations from [LLVM MC 18.1.8](https://github.com/llvm/llvm-project/blob/llvmorg-18.1.8/llvm/test/MC/RISCV/rv32i-valid.s) use numeric register names and little-endian bytes converted to words. [LLVM terms](https://github.com/llvm/llvm-project/blob/llvmorg-18.1.8/llvm/LICENSE.TXT) specify Apache 2.0 with LLVM exceptions. No LLVM code, reference diagrams or third-party UI assets are bundled.
