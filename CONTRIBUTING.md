# Contributing to CitySync

Thank you for helping. Code is welcome, and so are people who know Jaipur, open data or official alert feeds. Everyone follows the [code of conduct](CODE_OF_CONDUCT.md).

**Never present made-up or estimated data as live.** Every value says where it came from and how real it is. Leave a gap rather than fill it with a guess.

## Your first contribution

1. Pick a [good first issue](https://github.com/mitarthpathak/CitySync/labels/good%20first%20issue). Each one names the files to open and
   how to check the result.
2. Comment on it to say you are working on it. If someone else said so and two weeks have passed
   without news, ask whether you can take over.
3. Fork the repository and set it up. You need Node.js 20.19 or newer; CI uses 22.

   ```bash
   git clone https://github.com/<your-username>/CitySync.git
   cd CitySync
   npm install
   npm --prefix frontend install
   npm run start:mock
   ```

   This starts the API with demo data and no network calls. In a second terminal run `npm --prefix frontend run dev`, then open http://localhost:5173.
4. Make the change on a new branch and open a pull request. A draft with questions is fine.

The [developer guide](docs/development.md) explains how the code fits together. For an idea without
an issue, [open one](https://github.com/mitarthpathak/CitySync/issues/new/choose) before writing much code. Report security problems
[privately](SECURITY.md).

## Add a data source

1. Check that its terms allow this use, and that it works without a key or stays off without one.
2. Write an adapter in `adapters/` that returns events in the [event schema](docs/reference.md#event-schema), and register it in `lib/sources.js` with its attribution.
3. Add a test that needs no network.
4. List bundled data in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md).

## Before you open a pull request

1. Keep it to one topic, and branch from `master`.
2. Add or update a test when behaviour changes.
3. Run `npm run format`, then `npm run check`. It covers formatting, lint, all tests and the build. Lint shows
   3 known warnings; do not add new ones.
4. If you changed the interface, look at it at phone width and add screenshots.
5. Add a line under `## Unreleased` in [CHANGELOG.md](CHANGELOG.md) if users would notice the change.

One commit reformatted all the code. To keep it out of `git blame`, run
`git config blame.ignoreRevsFile .git-blame-ignore-revs` once.

Contributions are published under the project's [MIT License](LICENSE).
