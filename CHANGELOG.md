# Changelog

## [0.9.0](https://github.com/wmaethner/pr-radar/compare/v0.8.0...v0.9.0) (2026-12-03)


### Features

* clearer PR rows with severity colours, aligned columns and compact statuses ([#68](https://github.com/wmaethner/pr-radar/issues/68)) ([a938089](https://github.com/wmaethner/pr-radar/commit/a938089259227f0157daf97d60b4d7b078db6bb9))
* show release notes after the app updates ([#64](https://github.com/wmaethner/pr-radar/issues/64)) ([1a2ce68](https://github.com/wmaethner/pr-radar/commit/1a2ce68828c17cfdce3763c67ebc2210360f595a))
* show what stops a PR from merging ([#65](https://github.com/wmaethner/pr-radar/issues/65)) ([560af02](https://github.com/wmaethner/pr-radar/commit/560af02183b60c9b372ea914d70d71a0aed8e20c))

## [0.8.0](https://github.com/wmaethner/pr-radar/compare/v0.7.0...v0.8.0) (2026-12-01)


### Features

* check out a PR's branch and open it in VS Code ([#57](https://github.com/wmaethner/pr-radar/issues/57)) ([9b3f1cc](https://github.com/wmaethner/pr-radar/commit/9b3f1cc4db5efe815c4b1591ca51d88af5dfadf5))
* show every status that applies to a PR ([#61](https://github.com/wmaethner/pr-radar/issues/61)) ([c505194](https://github.com/wmaethner/pr-radar/commit/c5051941e2fe1a54937b78940e4262ffa337766c))
* show other people's reviews on PRs you're reviewing ([#60](https://github.com/wmaethner/pr-radar/issues/60)) ([2c78b54](https://github.com/wmaethner/pr-radar/commit/2c78b54168bc83b5caebc043c89f5c19c11610d9))


### Bug Fixes

* open repos in a new VS Code window ([#55](https://github.com/wmaethner/pr-radar/issues/55)) ([a662f08](https://github.com/wmaethner/pr-radar/commit/a662f08e196ee2a95384cde45ce19eb4bdf1aaae))

## [0.7.0](https://github.com/wmaethner/pr-radar/compare/v0.6.0...v0.7.0) (2026-11-19)


### Features

* check for updates every 2 hours while the app is open ([#50](https://github.com/wmaethner/pr-radar/issues/50)) ([2675198](https://github.com/wmaethner/pr-radar/commit/2675198eda5ac1ba6afde85b073e9ed87c97e781))
* move settings into a tabbed modal and show the version in a footer ([#54](https://github.com/wmaethner/pr-radar/issues/54)) ([1078e37](https://github.com/wmaethner/pr-radar/commit/1078e37ff2bd66c404d392115ce31f7d1262bce1))
* show how long each PR has been in its current state ([#52](https://github.com/wmaethner/pr-radar/issues/52)) ([07f5d22](https://github.com/wmaethner/pr-radar/commit/07f5d22af2dbfc9d689c9eed212c44d131a77c26))

## [0.6.0](https://github.com/wmaethner/pr-radar/compare/v0.5.0...v0.6.0) (2026-11-17)


### Features

* open a repo's local clone in VS Code ([#49](https://github.com/wmaethner/pr-radar/issues/49)) ([d299268](https://github.com/wmaethner/pr-radar/commit/d299268196a2a0e466e8359997e13caab280514f))
* show stack status on PRs ([#45](https://github.com/wmaethner/pr-radar/issues/45)) ([cc7a4cc](https://github.com/wmaethner/pr-radar/commit/cc7a4cc5d9d14572279065ce24251a563d27c53f))


### Bug Fixes

* show org repos in the repo picker ([#41](https://github.com/wmaethner/pr-radar/issues/41)) ([3f4d327](https://github.com/wmaethner/pr-radar/commit/3f4d32787c8c2ee48a0c98acb53a20bec9c0d855))

## [0.5.0](https://github.com/wmaethner/pr-radar/compare/v0.4.0...v0.5.0) (2026-11-06)


### Features

* add a custom app icon ([#37](https://github.com/wmaethner/pr-radar/issues/37)) ([8008301](https://github.com/wmaethner/pr-radar/commit/8008301734340aa1449b39c1f5e07859cc449420))
* pick repos from the signed-in account's list ([#40](https://github.com/wmaethner/pr-radar/issues/40)) ([f2385c3](https://github.com/wmaethner/pr-radar/commit/f2385c3a812d6a1c5d27f7dbcd6d224b5f43eaf2))


### Bug Fixes

* add publisher and description metadata to Windows builds ([#36](https://github.com/wmaethner/pr-radar/issues/36)) ([6a61288](https://github.com/wmaethner/pr-radar/commit/6a612883b6eec17e9cecf8cf23cf6da19c9ceb29))

## [0.4.0](https://github.com/wmaethner/pr-radar/compare/v0.3.0...v0.4.0) (2026-10-30)


### Features

* add a sign-in panel to settings ([#30](https://github.com/wmaethner/pr-radar/issues/30)) ([4c779dd](https://github.com/wmaethner/pr-radar/commit/4c779dd9f9bb5f42579c9fe5898a151c783a2955))


### Bug Fixes

* don't flag top-level comments from bots as needing action ([#33](https://github.com/wmaethner/pr-radar/issues/33)) ([9ed108f](https://github.com/wmaethner/pr-radar/commit/9ed108f8535958f61784fd889cdaa7f775affa13))
* run gh commands off the main thread so refresh doesn't freeze the UI ([#31](https://github.com/wmaethner/pr-radar/issues/31)) ([0ea1b98](https://github.com/wmaethner/pr-radar/commit/0ea1b98cb1d0734a59fdd7080d12f3f79b3c1dc9))

## [0.3.0](https://github.com/wmaethner/pr-radar/compare/v0.2.0...v0.3.0) (2026-10-27)


### Features

* add a Backlog view with PRs needing review and open issues ([#20](https://github.com/wmaethner/pr-radar/issues/20)) ([50525a8](https://github.com/wmaethner/pr-radar/commit/50525a8808c67ec28d43c66adabdfe0039088cc6))
* redesign the header with a settings popover and panelled layout ([#22](https://github.com/wmaethner/pr-radar/issues/22)) ([fd0766a](https://github.com/wmaethner/pr-radar/commit/fd0766a3f3db476478a1ba25c65596314d53b232))
* show each repo's results as soon as it refreshes ([#16](https://github.com/wmaethner/pr-radar/issues/16)) ([818346d](https://github.com/wmaethner/pr-radar/commit/818346d74a364d816305db950c86e3d141fd2216))

## [0.2.0](https://github.com/wmaethner/pr-radar/compare/v0.1.2...v0.2.0) (2026-10-26)


### Features

* add Windows support ([#10](https://github.com/wmaethner/pr-radar/issues/10)) ([8166250](https://github.com/wmaethner/pr-radar/commit/8166250f2984547ab4fe6cf9c299ac7ff83cda38))
