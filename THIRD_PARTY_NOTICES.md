# Third-Party Notices

The `pi-extension-utils/transport` entry point has runtime dependencies on `proxy-agent` and `undici`, both distributed under the MIT License. The `pi-extension-utils/private-inquiry` entry point optionally uses `private-inquiry-subagents-runtime` when a consumer installs it.

## Transport implementation provenance (MIT)

`src/transport` and `test/transport` incorporate the standalone `ai-transport` implementation and contract tests. The `ai-transport` README records that its compression, transport-label, abort, and hash implementation and contract tests were derived from `xz-dev/pi` commit `072847a42b0e8e7dc15df923e8874a4eeb6a5792` (`@earendil-works/pi-ai` 1.8.0). The package's MIT copyright notice is preserved:

```text
MIT License

Copyright (c) 2026 Earendil Inc.

Permission is hereby granted, free of charge, to any person obtaining a copy
of this software and associated documentation files (the "Software"), to deal
in the Software without restriction, including without limitation the rights
to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
copies of the Software, and to permit persons to whom the Software is
furnished to do so, subject to the following conditions:

The above copyright notice and this permission notice shall be included in all
copies or substantial portions of the Software.

THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
SOFTWARE.
```

## pi-subagents (MIT)

`private-inquiry-subagents-runtime` is `pi-subagents` 0.83.1 by Nico Bailon (https://github.com/nicobailon/pi-subagents), pinned to commit `312082429bda07714fe0fe7729fe8d4935de4c5a`. It is distributed under the MIT License, a copy of which is included in the installed dependency. The reviewed modifications applied at install time are in `patches/pi-subagents-0.83.1`.

## AGPL/MIT duality in this repository

This package as a whole is distributed under AGPL-3.0-only; see `LICENSE`. Code contributed before commit `0aae12b` remains available under the MIT License notice in `LICENSE-MIT`. The transport code notice above is separate from that earlier MIT-licensed code.
