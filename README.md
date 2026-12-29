# Simulation of a Single-Cycle and a Five-Stage RISC-V Processor

**Semester Project · CE-222 Computer Organization and Assembly Language**

Consider two instructions in a row: the first loads a number from memory and the second immediately uses it. On a single-cycle processor the load is finished before the second instruction starts. In a pipeline, the second instruction can reach the execution stage before the number is available.

I built a simulator to run the same RISC-V assembly program on both processors. It shows how each instruction is encoded, when a result reaches a register and why the pipeline sometimes has to wait.

[Open the simulator](https://zulfkicar.github.io/risc-v-processor/) or download the repository and open [index.html](index.html) offline.

## One program, two processors

The built-in countdown runs **13 instructions**. A single-cycle processor finishes one instruction each cycle. A five-stage pipeline overlaps their work, but it sometimes has to wait for a value or discard instructions after a branch. This example takes **22 cycles** in the pipeline. Both compute 3 + 2 + 1, store 6 at byte address 64 and load it into register `x3`.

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

The numbers in the cycle diagram are instruction addresses from the [countdown](examples/countdown.json). Read each column from top to bottom to see which instructions are in flight. The diagram shows two sections of the [pipeline trace](src/pipeline.js). For a similar view of how instructions overlap, see [Ripes](https://github.com/mortbopet/Ripes).

Watch the countdown at three points.

- **Cycle 5** — The next calculation needs `x1`. The processor passes it straight to the arithmetic unit instead of waiting another cycle.
- **Cycle 6** — The loop jumps back to the start. The processor discards the two instructions it had already fetched from the wrong path.
- **Cycle 18** — An instruction needs a value that is still being loaded from memory. The pipeline waits one cycle.

Switching modes resets the processor and keeps the assembled program.

## Writing programs

The simulator supports the 32-bit RISC-V base integer instruction set. Programs can contain up to 64 machine instructions and use 256 bytes of data memory. Execution starts at address zero with all registers cleared.

Try the [greatest common divisor example](examples/gcd.s). It starts with 48 and 18, repeatedly subtracts the smaller number from the larger, and stores the result, 6, at address zero.

See the [assembly guide](docs/assembly.md) for supported instructions, labels, aliases and memory alignment.
