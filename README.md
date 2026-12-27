# RISC-V Processor

*Semester project for CE-222 · Computer Organization and Assembly Language*

An assembly instruction looks like one operation, but the processor has to read it, find its inputs, do the calculation and store the result. I built a simulator to follow those steps and see what happens when several instructions need the same register.

[Open the simulator](https://zulfkicar.github.io/risc-v-processor/) or download the repository and open [index.html](index.html) offline.

## One program, two processors

The built-in countdown runs **13 instructions**. A single-cycle processor finishes one instruction each cycle. A five-stage pipeline overlaps their work, but it sometimes has to wait for a value or discard instructions after a branch. This example takes **22 cycles** in the pipeline. Both modes produce the same sum.

The cycle count tells us where the pipeline waited. It doesn’t tell us which processor would finish sooner in seconds, because their clocks could run at different speeds.

![Assembly editor, machine code, registers and memory](docs/screenshots/simple.png)

## Getting started

1. Start with the countdown, choose an example or enter your own assembly.
2. Select **Assemble** to see each instruction’s address and machine code.
3. Select **Execute next** to step through the program or **Execute all** to run it. Switch to **Decimal** to read signed values.
4. Select **Show processor** or press **Shift+T** outside the editor to see the active blocks.

## Watching the pipeline

Choose **Five-stage pipeline** and press **Cycle** to advance one clock. Each instruction keeps its colour as it moves through fetch, decode, execute, memory and write-back.

![Five instructions in flight during the countdown](docs/screenshots/pipeline.png)

![Instruction addresses by cycle. The branch discards addresses 16 and 20 at cycle 6. Address 24 stays in decode through cycle 19.](docs/countdown.svg)

The numbers are instruction addresses from the [countdown](examples/countdown.json). Read each column from top to bottom to see which instructions are in flight. The diagram shows two sections of the [pipeline trace](src/pipeline.js). For a similar view of how instructions overlap, see [Ripes](https://github.com/mortbopet/Ripes).

Watch the countdown at three points.

- **Cycle 5** — The next calculation needs `x1`. The processor passes it straight to the arithmetic unit instead of waiting another cycle.
- **Cycle 6** — The loop jumps back to the start. The processor discards the two instructions it had already fetched from the wrong path.
- **Cycle 18** — An instruction needs a value that is still being loaded from memory. The pipeline waits one cycle.

Switching modes resets the processor and keeps the assembled program.

## Writing programs

The simulator supports the 32-bit RISC-V base integer instruction set. Programs can contain up to 64 machine instructions and use 256 bytes of data memory. Execution starts at address zero with all registers cleared.

Try the [greatest common divisor example](examples/gcd.s). It starts with 48 and 18, repeatedly subtracts the smaller number from the larger, and stores the result, 6, at address zero.

See the [assembly guide](docs/assembly.md) for supported instructions, labels, aliases and memory alignment.
