// Conventional Commits, checked on pull request titles (.github/workflows/pr-title.yml).
// Pull requests are squash-merged: the title feeds the changelog and the version bump
// (see "Contributing" in readme.md).
export default {
  extends: ['@commitlint/config-conventional'],
};
