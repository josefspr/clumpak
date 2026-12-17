# CLUMPAK browser pipeline v4

Copy the entire extracted directory contents to the GitHub Pages publishing root. Keep wasm/ and source/ in place. For local testing run `python3 -m http.server 8000` here and visit http://localhost:8000/. MCL requires HTTP or HTTPS for workers and WebAssembly. No external CDN is used.

## Main pipeline

Choose the original STRUCTURE ZIP and run CLUMPP + MCL. The download includes the extracted input, per-K CLUMPP output, pairwise matrices, MCL files and summary.tsv. Each K uses a fresh CLUMPP instance with the original time-based randomization. Results can vary by run. K=1 uses the first table and a matrix of ones. A single replicate is passed through as one mode with mean 0. No validation, per-mode second CLUMPP pass, cross-K alignment or DISTRUCT rendering is included yet.

CLUMPP 1.1.2 by Mattias Jakobsson and Noah Rosenberg. Only compiled runtime files are included. Confirm redistribution permission before public deployment. For private testing run python3 -m http.server 8000 --bind 127.0.0.1 from this directory.

## MCL only

This independent tab accepts a completed server ZIP with K=<number>/CLUMPP.files/ClumppPairMatrix entries, or one plain square whitespace-separated similarity matrix. It does not run CLUMPP. The preparation ZIP lacks these matrices. For a smoke test choose two-modes.tsv and expect groups of six and four. A single plain file is labelled Matrix since K is unknown.

The worker uses mcxarray, mcx query and mcl from MCL 14-137. Each command gets a fresh memory filesystem. Default dynamic threshold, inflation 2, and floor(0.1 times run count) for minor groups follow MCLAccessor.pm. The download contains the input matrices, normalized files, threshold tables, raw MCL output, MCL.clusters and summary.tsv. Run indices refer to CLUMPP order. The raw command header uses temporary filenames. No subsequent alignment or graphics are performed.

MCL by Stijn van Dongen. See source/COPYING for its GPL license, source/mcl-14-137.tar.gz for source and source/build.sh for rebuild commands (Linux, GCC, GNU Make, Node and Emscripten, run bash build.sh wasm inside source/). Program home https://micans.org/mcl/

## Prepare CLUMPP inputs

Select one STRUCTURE output, a headerless STRUCTURE individual table, or a ZIP containing runs. Choose **Prepare files**, then **Download prepared ZIP**. No scientific validation or CLUMPP execution is performed. Use trusted archives that fit in browser memory.

The archive includes extracted data in input.files and one K=<number>/CLUMPP.files directory per group. FilesToIndex uses zero-based archive order within each K. ClumppIndFile combines the transformed individual tables. K=1 skips native execution and stops before the Perl mock outputs.

For K>1, ClumppCommands.sh records the native command. It uses local paths instead of the server's temporary job directory and assumes CLUMPP on PATH. The browser never executes it. Defaults are LargeKGreedy, random order and 2000 repeats. The original CLUMPP/paramfile is embedded in pipeline.js. As in the Perl implementation, only GREEDY_OPTION and REPEATS are rewritten. The arabid filenames and K, C and R placeholders are intentional. Use the command in ClumppCommands.sh to supply the actual paths and dimensions. See https://rosenberglab.stanford.edu/software/CLUMPP_Manual.pdf section 5.

zip.js bundles JSZip and pako for offline use. See licenses.txt.
