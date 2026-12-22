# RISC-V Processor

[Open the simulator](https://zulfkicar.github.io/risc-v-processor/)

RISC-V Processor is a browser-based simulator for exploring how a 32-bit processor runs assembly code. It assembles each instruction into machine code and shows which parts of the processor it uses, which registers change and what gets written to memory.

You can run the same program on a single-cycle processor and a five-stage pipeline. The built-in countdown illustrates why the distinction matters. Both processors compute the same sum, but the pipeline takes 22 clock cycles to complete 13 instructions. Stepping through the loop shows where the extra cycles go.

*Semester project for CE-222 · Computer Organization and Assembly Language*

![Assembly editor, machine code, registers and memory](docs/screenshots/simple.png)

## Getting started

Download or clone the repository and open [index.html](index.html) in a browser. The simulator runs offline without a build step or web server.

1. Start with the countdown, choose an example or enter your own assembly.
2. Select **Assemble** to see each instruction’s address and machine code.
3. Select **Execute next** to step through the program or **Execute all** to run it. Switch to **Decimal** to read signed values.
4. Select **Show processor** or press **Shift+T** outside the editor to see the active blocks.

## Watching the pipeline

Choose **Five-stage pipeline** and press **Cycle** to advance one clock. Each instruction keeps its colour as it moves through fetch, decode, execute, memory and write-back.

![Five instructions in flight during the countdown](docs/screenshots/pipeline.png)

Watch the countdown at three points.

- **Cycle 5** — The write-back stage forwards the value of `x1` directly to the ALU.
- **Cycle 6** — A taken branch sends execution back to the loop. The processor discards two instructions it fetched in advance.
- **Cycle 18** — An instruction needs a value that is still being loaded from memory. The pipeline waits one cycle.

Switching modes resets the processor and keeps the assembled program.

## Writing programs

The simulator supports the 32-bit RISC-V base integer instruction set. Programs can contain up to 64 machine instructions and use 256 bytes of data memory. Execution starts at address zero with all registers cleared.

Try the [greatest common divisor example](examples/gcd.s). It starts with 48 and 18, repeatedly subtracts the smaller number from the larger, and stores the result, 6, at address zero.

See the [assembly guide](docs/assembly.md) for supported instructions, labels, aliases and memory alignment.
