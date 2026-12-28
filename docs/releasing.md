# Making a release

A release is a `v<version>` tag and a GitHub release with notes from [CHANGELOG.md](../CHANGELOG.md).
The website does not wait for one: it updates on every merge to `master`.

1. In a pull request, set the version with `npm version <version> --no-git-tag-version` and rename
   `## Unreleased` in `CHANGELOG.md` to `## <version>`. Version 1.0.0 is already prepared.
2. Merge it.
3. Open **Actions → Release → Run workflow**, keep the branch on `master`, and run it.

The workflow runs every check first, and stops if the version has no notes or was already released.

Raise the last number for fixes, the middle one for new features, and the first one when something
people rely on stops working the same way. Do not call a release validated until it meets
[these requirements](stable-release.md).
