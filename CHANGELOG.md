# Changelog

Every release, newest first. Release Please writes this file from the Conventional Commits
on `main`: a pull request is squash merged, so its title is the line that appears here.
A change that alters what the generator writes says so in its title, with the new
generator version.

## [0.6.1](https://github.com/jimmykurian/redact-bench/compare/v0.6.0...v0.6.1) (2027-01-02)


### Documentation

* decide what redact-bench/browser exports (record 0030) ([#121](https://github.com/jimmykurian/redact-bench/issues/121)) ([213ac31](https://github.com/jimmykurian/redact-bench/commit/213ac3139ed8d735d3e820b00947c7d046e506da))

## [0.6.0](https://github.com/jimmykurian/redact-bench/compare/v0.5.0...v0.6.0) (2027-01-02)


### Features

* **cli:** run copies of a redactor with --concurrency ([#119](https://github.com/jimmykurian/redact-bench/issues/119)) ([2afdb96](https://github.com/jimmykurian/redact-bench/commit/2afdb969062a4d6bd7d78189d8788f3ce94daa90))


### Documentation

* decide --concurrency as copies of the redactor (record 0029) ([#118](https://github.com/jimmykurian/redact-bench/issues/118)) ([68337bc](https://github.com/jimmykurian/redact-bench/commit/68337bc714329ca723540481d9a1b16310b2473f))
* say what a library needs to get a built-in adapter ([#116](https://github.com/jimmykurian/redact-bench/issues/116)) ([03fa9cd](https://github.com/jimmykurian/redact-bench/commit/03fa9cd6c3463735f4807ac5c630447d90f6214c))

## [0.5.0](https://github.com/jimmykurian/redact-bench/compare/v0.4.0...v0.5.0) (2027-01-02)


### Features

* **domain:** align redacted text with its input by a word diff ([#113](https://github.com/jimmykurian/redact-bench/issues/113)) ([8839e71](https://github.com/jimmykurian/redact-bench/commit/8839e711af01edba7c7693479ee968e55041ce0b))
* score redacted text without a sentinel through the diff ([#114](https://github.com/jimmykurian/redact-bench/issues/114)) ([5aa2151](https://github.com/jimmykurian/redact-bench/commit/5aa21513597de19ceeed0c10a9672de9a7746908))


### Documentation

* decide diff alignment for redacted text without a sentinel (record 0028) ([#111](https://github.com/jimmykurian/redact-bench/issues/111)) ([021ac5c](https://github.com/jimmykurian/redact-bench/commit/021ac5c7d57e427204de5a7295b970f9963a87a3))

## [0.4.0](https://github.com/jimmykurian/redact-bench/compare/v0.3.0...v0.4.0) (2026-12-31)


### Features

* **cli:** add the ocr command, which draws a corpus as pages and reads them back with Tesseract ([#109](https://github.com/jimmykurian/redact-bench/issues/109)) ([db878de](https://github.com/jimmykurian/redact-bench/commit/db878de89c333b21e1d0c7dafecf67d81cb42179))
* **corpus:** add the case and diacritics noise models, off by default ([#106](https://github.com/jimmykurian/redact-bench/issues/106)) ([c4edfe6](https://github.com/jimmykurian/redact-bench/commit/c4edfe6e02cde5e92d2ee75cbe99b640fb007d23))
* **corpus:** add the columns noise model, off by default ([#107](https://github.com/jimmykurian/redact-bench/issues/107)) ([1ed6a93](https://github.com/jimmykurian/redact-bench/commit/1ed6a932f30aed07f935efdc53a360ff33cbf640))
* **corpus:** add the space-drop and space-insert noise models, off by default ([#105](https://github.com/jimmykurian/redact-bench/issues/105)) ([8eaed07](https://github.com/jimmykurian/redact-bench/commit/8eaed0729c1df66d3b4c4ae64b97b41d16c02260))


### Documentation

* decide five more noise models, off by default (record 0026) ([#103](https://github.com/jimmykurian/redact-bench/issues/103)) ([6c094c9](https://github.com/jimmykurian/redact-bench/commit/6c094c99727efd8e522409e1575a7f0c82d21d5d))
* decide the OCR pass, a command that runs an installed Tesseract (record 0027) ([#108](https://github.com/jimmykurian/redact-bench/issues/108)) ([aaab99a](https://github.com/jimmykurian/redact-bench/commit/aaab99a5ae41e45c97d4c454242557837da51777))

## [0.3.0](https://github.com/jimmykurian/redact-bench/compare/v0.2.0...v0.3.0) (2026-12-31)


### Features

* **cli:** add --profile generic to generate, with its pinned digests and label maps ([#101](https://github.com/jimmykurian/redact-bench/issues/101)) ([9ba78c0](https://github.com/jimmykurian/redact-bench/commit/9ba78c04a0d98b1232bdecd4abdb98e45d708a1b))
* **corpus:** add the letter, form and ticket templates of the generic profile ([#100](https://github.com/jimmykurian/redact-bench/issues/100)) ([eafe2df](https://github.com/jimmykurian/redact-bench/commit/eafe2df372f35c3621e2ee89c611934ba911cc18))
* **corpus:** add the value generators and word lists of the generic profile ([#99](https://github.com/jimmykurian/redact-bench/issues/99)) ([818190a](https://github.com/jimmykurian/redact-bench/commit/818190a224b9aa2d78be070d2e29fdfddd57b207))
* **release:** add the GitHub Action, which benches and writes the job summary ([#94](https://github.com/jimmykurian/redact-bench/issues/94)) ([0d2a368](https://github.com/jimmykurian/redact-bench/commit/0d2a3682cd08db754e65cc550005e80f40f5e06b))
* **release:** post the action's report as one pull request comment, edited on each push ([#95](https://github.com/jimmykurian/redact-bench/issues/95)) ([1e64868](https://github.com/jimmykurian/redact-bench/commit/1e6486830ed88f020b5716491a7f64a502f602a3))


### Documentation

* accept record 0024, the GitHub Action ([#93](https://github.com/jimmykurian/redact-bench/issues/93)) ([edbae3c](https://github.com/jimmykurian/redact-bench/commit/edbae3c62babd736a8de8d0019f1e3b547b6963e))
* accept record 0025, the generic profile ([#98](https://github.com/jimmykurian/redact-bench/issues/98)) ([5560c86](https://github.com/jimmykurian/redact-bench/commit/5560c86802e88196f8af2bac8691aeed54b1dc09))
* add the action to the CI guide, and run its example on every pull request ([#96](https://github.com/jimmykurian/redact-bench/issues/96)) ([e0cbf8a](https://github.com/jimmykurian/redact-bench/commit/e0cbf8a9845d05d1565833ce215ca6d094a40012))
* describe the generic profile, and add a hand-checked generic corpus ([#102](https://github.com/jimmykurian/redact-bench/issues/102)) ([60f3699](https://github.com/jimmykurian/redact-bench/commit/60f3699538ba32101facd93da96ed9a5d1a75a4e))
* propose the generic profile (record 0025) ([#97](https://github.com/jimmykurian/redact-bench/issues/97)) ([d4990a0](https://github.com/jimmykurian/redact-bench/commit/d4990a0f5b80463ccb9890ebe642408d6e667e24))
* propose the GitHub Action (record 0024) ([#91](https://github.com/jimmykurian/redact-bench/issues/91)) ([3a3de61](https://github.com/jimmykurian/redact-bench/commit/3a3de61473e77cd5fe8fd972d56c488930611d70))

## [0.2.0](https://github.com/jimmykurian/redact-bench/compare/v0.1.4...v0.2.0) (2026-12-12)


### Features

* **domain:** built-in label maps, and regex-baseline labels its spans ([#87](https://github.com/jimmykurian/redact-bench/issues/87)) ([31f197a](https://github.com/jimmykurian/redact-bench/commit/31f197a9b78a7ad78f0bce2b408692d2621c3d0e))
* **domain:** score label agreement and show it in every report format ([#89](https://github.com/jimmykurian/redact-bench/issues/89)) ([300e3aa](https://github.com/jimmykurian/redact-bench/commit/300e3aa6bac3eafea1afe4dd2f479233d200e9cf))
* **scoreboard:** show label agreement after precision on the scoreboard ([#90](https://github.com/jimmykurian/redact-bench/issues/90)) ([4b198db](https://github.com/jimmykurian/redact-bench/commit/4b198db039b3705e85b57bd0abfb1652b59d01be))

## [0.1.4](https://github.com/jimmykurian/redact-bench/compare/v0.1.3...v0.1.4) (2026-12-09)


### Documentation

* accept record 0023, label agreement ([#86](https://github.com/jimmykurian/redact-bench/issues/86)) ([a3219d2](https://github.com/jimmykurian/redact-bench/commit/a3219d24d60d45deb60cf9a452f92409bb4d81dc))
* propose label maps and label agreement (record 0023) ([#84](https://github.com/jimmykurian/redact-bench/issues/84)) ([329ead9](https://github.com/jimmykurian/redact-bench/commit/329ead995d106e5ecd09fa5e767809999373cdfe))

## [0.1.3](https://github.com/jimmykurian/redact-bench/compare/v0.1.2...v0.1.3) (2026-12-08)


### Documentation

* say Dependabot covers the npm dependencies, not the SHA-pinned actions ([#81](https://github.com/jimmykurian/redact-bench/issues/81)) ([0dcffc5](https://github.com/jimmykurian/redact-bench/commit/0dcffc5230bccabe76cd00676c3ed66bbb948273))

## [0.1.2](https://github.com/jimmykurian/redact-bench/compare/v0.1.1...v0.1.2) (2026-12-08)


### Documentation

* record the admin bypass of the main ruleset and auto-merge ([#32](https://github.com/jimmykurian/redact-bench/issues/32)) ([1a1c6ad](https://github.com/jimmykurian/redact-bench/commit/1a1c6adb7c5889867f1b30c42d50d5608a81a4b4))
* **release:** describe publishing through the trusted publisher, and which commits release ([#30](https://github.com/jimmykurian/redact-bench/issues/30)) ([e8da4fc](https://github.com/jimmykurian/redact-bench/commit/e8da4fc75620778266419d7cb7527a24946b2462))

## [0.1.1](https://github.com/jimmykurian/redact-bench/compare/v0.1.0...v0.1.1) (2026-12-08)


### Bug Fixes

* **release:** publish with an npm that supports trusted publishing ([#28](https://github.com/jimmykurian/redact-bench/issues/28)) ([956dff1](https://github.com/jimmykurian/redact-bench/commit/956dff17b312fb6daf5c0adb7b89dbe6daa03c9c))


### Documentation

* fix the changelog's layout and record that macOS no longer blocks a merge ([#27](https://github.com/jimmykurian/redact-bench/issues/27)) ([d1c7290](https://github.com/jimmykurian/redact-bench/commit/d1c7290b6c0d830574ddbaab987994775cf37876))

## 0.1.0 (2026-12-07)


### Features

* add markdown reports, the config file, the full gate, the baseline, compare and explain ([#8](https://github.com/jimmykurian/redact-bench/issues/8)) ([ac68885](https://github.com/jimmykurian/redact-bench/commit/ac68885e223fc51ff23b25e29ffafbd4582f0ad6))
* add redactors, the process protocol, run, bench and doctor ([#5](https://github.com/jimmykurian/redact-bench/issues/5)) ([f24b621](https://github.com/jimmykurian/redact-bench/commit/f24b621e47d5fd243cc58e479c9cf66f83683dd0))
* add text and offsets, the corpus format, scoring, validate and score ([#4](https://github.com/jimmykurian/redact-bench/issues/4)) ([14c5794](https://github.com/jimmykurian/redact-bench/commit/14c5794a6304c5e8790dd70ef1474ea44420797f))
* add the generator and the generate command ([#6](https://github.com/jimmykurian/redact-bench/issues/6)) ([69292e1](https://github.com/jimmykurian/redact-bench/commit/69292e15d9080a6271b2f5bae93088c8833436e5))
* freeze us-medical-v1 and add the scoreboard ([#9](https://github.com/jimmykurian/redact-bench/issues/9)) ([8c02185](https://github.com/jimmykurian/redact-bench/commit/8c02185eea14ab8611ad4c4eb87e9d56efb841d6))
* graduate the spec into docs, add release plumbing and set version 0.1.0 ([#10](https://github.com/jimmykurian/redact-bench/issues/10)) ([9f41e8e](https://github.com/jimmykurian/redact-bench/commit/9f41e8e0c961ca33a2dfe14dd7bc6139fd98ca40))
* scaffold the package, the CLI and the repo plumbing ([#2](https://github.com/jimmykurian/redact-bench/issues/2)) ([892d351](https://github.com/jimmykurian/redact-bench/commit/892d351ae93c7d18a25dbab7219bbfcd7e70cb09))


### Bug Fixes

* **corpus:** make a document's dates, copays and addresses agree (generator version 2) ([#7](https://github.com/jimmykurian/redact-bench/issues/7)) ([170614b](https://github.com/jimmykurian/redact-bench/commit/170614b8199952449e1995f6fd59150018293ffa))
* **release:** give npm publish a path it reads as a file, not a GitHub repository ([#25](https://github.com/jimmykurian/redact-bench/issues/25)) ([16f6597](https://github.com/jimmykurian/redact-bench/commit/16f659704b7c539632473745e2f1670807ac4fb9))
* **release:** start releases at 0.1.0 ([#11](https://github.com/jimmykurian/redact-bench/issues/11)) ([5b2e85d](https://github.com/jimmykurian/redact-bench/commit/5b2e85d736f6b3cd2c180cfafcb5ee8b5a763016))
