# Professional Notebook for WordPress

**Professional Notebook** is a branded, private notebook a business hosts on its own WordPress site for its clients. The business shares view-only workspaces with clients, and each client can create workspaces of their own. It runs as a React app inside a normal WordPress page, works on phones, tablets and desktops, and can be installed on a home screen like a native app.

> **Status: early development (0.1.0).** This version is a fork of [Family Notebook](https://github.com/qrussell/family-notebook) 1.2.6 under its own names, so both plugins can run on the same site. The owner portal, business profile, client roles and onboarding come next. See the [design plan](https://claude.ai/artifact/EKvE8htpZvPLNmpvDvtaZi).

## Quick start

1. Install and activate the plugin (upload the release zip under **Plugins > Add New > Upload Plugin**).
2. Create a page with the `[professional_notebook_app]` shortcode and publish it.
3. Under **Professional Notebook** in the admin menu, paste that page's address into **App Login URL**.
4. Open the page, create a workspace and invite people from **Manage Access**.

If Family Notebook runs on the same site, put each app on its own page.

## Developer guide

* **Stack:** React (via `@wordpress/scripts`), the WordPress REST API (`professional-notebook/v1`), two custom tables (`pronb_workspaces`, `pronb_workspace_members`) and two custom post types (`pronb_note_page`, `pronb_template`).
* **Build:** `npm ci && npm run build`. Release zip: `bin/build-zip.sh` (`--wporg` for the WordPress.org build).
* **Releasing:** see [docs/RELEASING.md](docs/RELEASING.md). GitLab (`lab/professional-notebook`) is the primary repository and push-mirrors `main` and `v*` tags to GitHub.
* **Carrying changes over from Family Notebook:** the file layout matches Family Notebook's, so its commits can be cherry-picked. Add it as a remote (`git remote add family https://gitlab.cielocloud.dev/lab/family-notebook.git`), fetch, cherry-pick, then rename `famnb`/`family-notebook` in the picked changes.

## License

GPLv2 or later. See [LICENSE](LICENSE).
