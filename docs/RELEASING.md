# Releasing Professional Notebook

GitLab (`gitlab.cielocloud.dev/lab/professional-notebook`) is the main repository. A push mirror copies `main` and `v*` tags to GitHub (`qrussell/professional-notebook`). Each site builds its own release from the same tag:

| Where  | What runs                         | Result                                                           |
|--------|-----------------------------------|------------------------------------------------------------------|
| GitLab | `.gitlab-ci.yml`                  | GitLab release, zip in the project's package registry            |
| GitHub | `.github/workflows/release.yml`   | GitHub release with `professional-notebook.zip` (used by the auto-updater) |

Both run `bin/build-zip.sh`, so the zips have the same contents.

## Cutting a release

1. Bump the version in three places:
   - `Version:` in `professional-notebook.php`
   - `Stable tag:` in `readme.txt`
   - `version` in `package.json`
   - then run `bin/make-pot.sh` and commit `languages/professional-notebook.pot` (its header names the version; CI fails while it is out of date)
2. Write the release notes in two places, with the same changes in each:
   - a `## x.y.z (YYYY-MM-DD)` section at the top of `CHANGELOG.md`. This section becomes the release notes on **both** GitLab and GitHub, word for word, so use full links (not `docs/...` paths).
   - a short `= x.y.z =` entry under `== Changelog ==` in `readme.txt`, for WordPress.

   `bin/release-notes.sh x.y.z` prints exactly what the release pages will show. If you later edit an old CHANGELOG section, run the **Sync release notes** workflow on GitHub (Actions tab) to update the GitHub release pages.
3. Commit, then tag and push:

   ```bash
   git tag -a v0.1.0 -m "Professional Notebook 0.1.0"
   git push origin main
   git push origin v0.1.0
   ```

The build fails if the tag doesn't match the `Version:` header. It also fails if the GitHub/GitLab zip would leave out the updater (`includes/github-updater.php`, `includes/license.php`, `cielo-license.json` and the `cielo-license/` folder): every release must keep the **Check for updates** and **View details** links on the Plugins row. After a release, open the Plugins screen on a test site with the new zip and check that **Check for updates** is there.

To build a zip locally, run `bin/build-zip.sh` on Linux, macOS or Git Bash, or `build-zip.ps1` on Windows.

## Beta and release candidate versions

Use `X.Y.Z-beta.N` or `X.Y.Z-rc.N` in every version place, give it its own CHANGELOG section, and tag it `vX.Y.Z-beta.N`. Never use `-preview`: PHP's `version_compare()` treats it as newer than the final version. The GitHub workflow publishes a tag that says beta or rc as a prerelease, so `releases/latest` and the plugin's updater never offer it to sites on stable versions. Any other tag is published as a normal release. Don't put a beta or rc on WordPress.org: leave `Stable tag` in SVN `trunk/readme.txt` on the last stable version.

## WordPress.org

Professional Notebook is published in two ways from the same code:

- **GitHub and GitLab releases** (`dist/professional-notebook.zip`): include `includes/github-updater.php`, so those sites update from GitHub Releases.
- **WordPress.org** (`dist/wporg/professional-notebook.zip`, built by `bin/build-zip.sh --wporg`, also a CI job artifact): the same files without the GitHub updater and `readme.md`. WordPress.org does not allow plugins to update from anywhere else.

Keep `readme.txt` within the directory rules: `Tested up to` is the latest major WordPress version tested (for example `7.1`), `Stable tag` equals `Version:`, short description under 150 characters, at most 5 tags, and the **External services** section lists every outside request the plugin makes.

### First submission (once)

1. Sign in at wordpress.org as `qrussell`, open <https://wordpress.org/plugins/developers/add/>, upload `dist/wporg/professional-notebook.zip` and submit. The slug requested is `professional-notebook`.
2. Answer the review team's email (from `plugins@wordpress.org`) by fixing the code via a merge request here and uploading a new zip on the same page.
3. After approval you get an SVN repository at `https://plugins.svn.wordpress.org/professional-notebook/`.

### Publishing a version to WordPress.org (after each release)

Use your WordPress.org username and the SVN password from your wordpress.org profile (**Account & Security**).

```bash
svn co https://plugins.svn.wordpress.org/professional-notebook svn-fn && cd svn-fn
# trunk = the unzipped WordPress.org build
rm -rf trunk/* && unzip -q ../dist/wporg/professional-notebook.zip -d /tmp/fn && cp -R /tmp/fn/professional-notebook/. trunk/
# directory artwork (icon, banner, screenshots) goes in /assets, not in the plugin
cp ../.wordpress-org/* assets/
svn add --force trunk assets
svn status | grep '^!' | awk '{print $2}' | xargs -r svn rm
svn cp trunk tags/X.Y.Z
svn ci -m "Release X.Y.Z" --username qrussell
```

`Stable tag` in `trunk/readme.txt` decides which tag WordPress.org offers; it must match the folder under `tags/`.

## One-time setup

### GitLab runner (on the GitLab server)

The jobs use the Docker executor with the `node:22-bookworm` image.

1. Install Docker on the server, or on any machine that can reach the GitLab server.
2. Install the runner:

   ```bash
   curl -L https://packages.gitlab.com/install/repositories/runner/gitlab-runner/script.deb.sh | sudo bash
   sudo apt-get install gitlab-runner
   ```

3. In GitLab, open the project and go to **Settings → CI/CD → Runners → New project runner**. Tick **Run untagged jobs**, create the runner and copy its `glrt-…` token.
4. Register the runner:

   ```bash
   sudo gitlab-runner register \
     --url https://gitlab.cielocloud.dev \
     --token glrt-XXXXXXXX \
     --executor docker \
     --docker-image node:22-bookworm
   ```

5. The runner needs outbound HTTPS to `registry.npmjs.org`, Docker Hub and `registry.gitlab.com` (for the release-cli image).
6. Optional but recommended: under **Settings → Repository → Protected tags**, protect `v*` so only maintainers can publish releases.

### Push mirror to GitHub

Set this up under **Settings → Repository → Mirroring repositories**:

- URL: `https://github.com/qrussell/professional-notebook.git`
- Direction: Push
- Password: a GitHub fine-grained token for that repo with **Contents: Read and write** and **Workflows: Read and write**. Without the Workflows permission, GitHub rejects pushes that change `.github/workflows/`.

On GitHub, make sure Actions are enabled for the repository (**Settings → Actions → General**). The workflow uses the built-in `GITHUB_TOKEN`, so it needs no secrets.
