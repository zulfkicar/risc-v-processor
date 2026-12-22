# Testing

Run these commands from the repository root with Node.js 24. The automated tests and trace replay use only Node.js built-ins.

```sh
node --test
node tools/replay.js examples/countdown.json
```

The countdown should finish after 13 instructions at PC 28.

The differential suite runs 512 deterministic programs against a separate model with BigInt registers and byte-addressed memory. It covers 31 operations and checks the pipeline registers and program counter at retirement, then memory after the pipeline drains. Additional tests cover byte and halfword accesses, fences, traps, forwarding, stalls and branch recovery.

## Browser checks

Install Playwright and have Google Chrome available. The simulator itself runs without either dependency.

```sh
npm install --no-save --no-package-lock playwright@1.62.1
node tests/browser/check-simple.js
node tests/browser/check-ui.js
node tests/browser/check-datapath.js
```

These checks exercise the layout at desktop and mobile widths, assembly errors, execution limits, playback and processor highlights. Add `--capture` to a browser command to refresh its screenshots in `docs/screenshots/`.

## Encoding fixtures

Six numerical test vectors come from [LLVM MC 18.1.8](https://github.com/llvm/llvm-project/blob/llvmorg-18.1.8/llvm/test/MC/RISCV/rv32i-valid.s). They use numeric register names and little-endian bytes converted to words. See the [LLVM license](https://github.com/llvm/llvm-project/blob/llvmorg-18.1.8/llvm/LICENSE.TXT).
