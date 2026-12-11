# Professional Notebook: working notes for agents

Read this first, then [docs/ROADMAP.md](docs/ROADMAP.md) (what to build, in what order, with acceptance criteria). This file is how to work here. It was written on 2026-12-09 when development moved from the Family Notebook project to its own project.

## What this is

A WordPress plugin: a branded, private notebook a business hosts on its own site for its clients. React single-page app inside a WordPress page (shortcode `[professional_notebook_app]`), WordPress REST API backend, one main PHP file. Forked from Family Notebook 1.2.6; current version 0.1.0 (on `main`, not released).

Owner and decision-maker: Quentin (GitHub `qrussell`, WordPress.org `qrussell`). He is the developer who installs it for businesses. Talk to him in plain language, lead with the outcome, keep replies short.

## Repositories

| | |
| --- | --- |
| Primary | GitLab `https://gitlab.cielocloud.dev/lab/professional-notebook` (project id **17**, private). Fallback host when GitLab answers 502: `gitlab-cf.cielocloud.dev`, same paths. |
| Mirror | GitHub `qrussell/professional-notebook` (private). GitLab push mirror (id 21) copies **only protected refs**: `main` and `v*` tags. Feature branches never reach GitHub. Never push to GitHub directly. |
| Upstream | Family Notebook, GitLab `lab/family-notebook` (project id 3), GitHub `qrussell/family-notebook`. |

In Quentin's cloud environment the proxy injects the GitLab token: plain `git clone https://gitlab.cielocloud.dev/lab/professional-notebook.git` and `curl https://gitlab.cielocloud.dev/api/v4/...` work with no credentials. Clone from GitLab, not GitHub.

`main` is protected (push: no one; merge: Maintainers; no force push). Tags `v*` are protected (create: Maintainers).

## How work flows

1. Branch from `main`: `feature/…`, `fix/…`, `docs/…`, `release/X.Y.Z`.
2. Commit as `Quentin <34384024+qrussell@users.noreply.github.com>` (`git -c user.name=Quentin -c user.email=34384024+qrussell@users.noreply.github.com commit …`), sentence-case messages.
3. Push the branch and open a merge request through the API:
   ```bash
   curl -s -X POST "https://gitlab.cielocloud.dev/api/v4/projects/17/merge_requests" \
     --form-string source_branch=feature/x --form-string target_branch=main \
     --form-string title="…" --form-string description="…" --form-string remove_source_branch=true
   ```
   Watch the pipeline (`/projects/17/merge_requests/<iid>/pipelines`, then `/pipelines/<id>/jobs`). CI runs `build` (node:22, `bin/build-zip.sh` and the `--wporg` build).
4. **Merge only when Quentin says so** (`curl -X PUT …/merge_requests/<iid>/merge --form-string should_remove_source_branch=true`). A merged MR is not permission to tag.
5. After a merge, check the mirror: `curl -s …/projects/17/remote_mirrors | jq '.[]|{update_status,last_error}'`.

## Releasing (only on Quentin's explicit go, e.g. "release 1.0.0")

Full steps: [docs/RELEASING.md](docs/RELEASING.md). Summary:

- Version in three places, identical: ` * Version:` in `professional-notebook.php`, `Stable tag:` in `readme.txt`, `"version"` in `package.json` (and `package-lock.json`: `npm version X.Y.Z --no-git-tag-version`).
- `CHANGELOG.md`: new `## X.Y.Z (YYYY-MM-DD)` section at the top, one-line summary, then `### New`, `### Fixes`, `### Security`, `### Under the hood`, `### Upgrading` as needed, bold lead phrases, written for site owners, **full URLs only**. This section is published word for word as the release notes on **both** GitLab and GitHub (`bin/release-notes.sh X.Y.Z` prints it). Never hand-edit one site's release text.
- `readme.txt`: short matching `= X.Y.Z =` entry under `== Changelog ==`.
- Do the bump on a `release/X.Y.Z` branch via MR. After merge, tag the merge commit: `git tag -a vX.Y.Z -m "Professional Notebook X.Y.Z" && git push origin vX.Y.Z`. The build fails if the tag differs from `Version:`.
- GitLab CI creates the GitLab release (zip in the package registry); the mirrored tag triggers `.github/workflows/release.yml`, which creates the GitHub release with `professional-notebook.zip` as its only asset (the plugin's updater downloads `assets[0]` of `releases/latest`).
- Previews: `X.Y.Z-beta.N` / `-rc.N` everywhere, tag `vX.Y.Z-beta.N`; published as GitHub prereleases. Never `-preview` (PHP `version_compare` treats it as newer than the final).
- Version numbers: patch (`1.0.x`) for fix-mostly releases and small features, minor (`1.x.0`) for real feature releases. Ask Quentin if unsure.
- WordPress.org: `bin/build-zip.sh --wporg` builds `dist/wporg/professional-notebook.zip` without the GitHub updater. Run Plugin Check on it (0 errors expected). Not submitted yet; Quentin uploads it himself at wordpress.org/plugins/developers/add/. Once listed, keep GitHub and WordPress.org versions in sync.

Plugin header conventions (Quentin's standard): `Author: Cielo Cloud Plugins` (two words), `Author URI: https://cielocloud.org/`, `Plugin URI:` the plugin's own site (currently `https://professional-notebook.cielocloud.org/`, not live yet); keep the two URIs different. `Contributors: qrussell` in readme.txt. Prefix must stay 4+ characters (`pronb_`).

## Code map

| Path | What it is |
| --- | --- |
| `professional-notebook.php` | Everything server-side (~1,900 lines), in numbered sections: 1 toolbar rules on the app page; 2 post types `pronb_note_page`, `pronb_template`; 3 security helpers (`pronb_get_workspace_role`, `pronb_user_can_edit_workspace`, `pronb_user_can_manage_workspace`, `pronb_forbidden`, `pronb_sanitize_note_content`, `pronb_encode_note_content`); 4 enqueue the app (`build/index.js`, settings passed to JS); 5 REST routes and their callbacks; then emails/invites, admin settings page (`pronb_render_admin_settings`), join codes, manifest and service worker routes, app name/icon helpers, login card, activation (`pronb_plugin_activation`, `pronb_create_custom_tables`, bundled starter kit), export/import, recipe importer (`/scrape-recipe`). |
| `includes/roles.php` | Site roles `pronb_owner`, `pronb_staff`, `pronb_member` (`pronb_add_roles`), notebook owner (`pronb_owner_user_id`, `pronb_is_notebook_owner`), wp-admin redirect for notebook-only users, `pronb_app_url()`, `GET /me`. Professional-only. |
| `includes/invites.php` | Email invitations (`pronb_invites` table): tokens, emails, accept, sign-up card on the app page for signed-out visitors (`?pronb_invite=<token>`), `/portal/invites*`, `/workspaces/<id>/invites*`, `/invites/<token>[/accept]`, rate limits (`pronb_rate_limit`). Professional-only. |
| `includes/template-packs.php` | Template packs from `templates/*.json` (Real estate, Household): `pronb_template_packs()`, `pronb_apply_pack_template()`, `GET /template-packs`; `POST /workspaces/create` takes `pack` + `template` (or `template: "blank"`). Professional-only. |
| `includes/announcements.php` | Announcements (1.1.0): post type `pronb_announcement`, meta `_pronb_audience` (`all` or shared workspace ids), `_pronb_starts_at`, `_pronb_ends_at`, `_pronb_link`; `/portal/announcements[/<id>]` (owner), `/announcements`, `/announcements/<id>/dismiss` (user meta `pronb_dismissed`). Professional-only. |
| `includes/consent.php` | Marketing consent (1.1.0): user meta `pronb_marketing_consent` `{granted, at, text}` + `pronb_marketing_consent_history`, option `pronb_consent_text`, box on the invite sign-up form (actions `pronb_invite_signup_fields` / `pronb_invite_signup_created`), `/me/consent`, `/portal/consent`, `/portal/consent.csv`, action `pronb_marketing_consent`. Professional-only. |
| `includes/usage.php` | Last seen (user meta `pronb_last_seen`, once a day), `pronb_count_active_members()`, `pronb_portal_summary` filter items, "Provided by" footer (option `pronb_footer` `hideable`, user meta `pronb_hide_footer`), `GET /home`, `/me/footer`, `/portal/footer`, privacy exporter/eraser `professional-notebook-stay-in-touch`. Professional-only. |
| `src/components/StayInTouch.js` | Announcement cards, "Provided by" line, Account sheet (news by email), template picker. |
| `src/components/portal/AnnouncementsPage.js`, `StayInTouchPage.js` | Owner portal pages Announcements and Stay in touch (registered in `src/components/portal/pages.js`). |
| `templates/` | Template pack JSON (shipped in the zip). Short block forms: `{"text": "<p>…</p>"}`, `{"checklist": [["Category","Item"],…]}`. |
| `includes/owner-handoff.php` | WordPress admin **Notebook owner** box (`pronb_render_owner_box`, at the top of the settings page): `pronb_set_notebook_owner()`, "Set up your notebook" email, Resend / Copy link. Setup link `?pronb_setup=<token>` on the app page (sha256 in user meta `pronb_setup_token`, 7 days, single use) shows a choose-password card, then signs the owner in. Professional-only. |
| `includes/portal.php` | Owner portal server side: `pronb_business` (business profile = owner card, `pronb_sanitize_business`), `pronb_setup` (wizard steps), `/portal/brand`, `/portal/business`, `/portal/setup`, `/portal/summary` (filter `pronb_portal_summary` for extra counts), `/portal/workspaces` (POST takes optional `pack`/`template`, applied by `pronb_apply_pack_template()` when the 1.1.0 template packs exist). Images from the app must be the user's own uploads (`pronb_user_can_use_image`). Step d adds `PATCH /portal/workspaces/<id>` (name, colour, logo, cover, contact, archived; archived shared workspaces drop out of clients' lists), `/portal/members` (GET; PATCH sets Viewer/Contributor/removed per shared workspace; DELETE, owner only, removes a client from the notebook), `/portal/email` (+ `/test`; texts with `{name}` `{workspace}` `{inviter}` `{app}` `{business}`, sent through `pronb_send_mail()`), and the privacy exporter/eraser `professional-notebook-profile` and `professional-notebook-memberships`. |
| `includes/github-updater.php` | Updates from GitHub Releases (GitHub build only; the `--wporg` build leaves it out). Constant `PRONB_GITHUB_REPO`. |
| `includes/class-pronb-update-details.php` | "View details" popup content for GitHub updates. |
| `uninstall.php` | Deletes `pronb_` posts, tables and options only. Must never touch `famnb_` or `fn_` data. |
| `src/index.js`, `src/App.js` | App entry: REST nonce middleware, offline setup, workspace list vs workspace view, app header. |
| `src/nav.js` | Hash navigation `#/w/<ws>/f/<folder>/n/<note>` with pushState, so Back works on phones; leave guard for unsaved layout edits. Add portal routes here (`#/portal/...`). |
| `src/components/WorkspaceList.js` | Workspace list (shared first, then own) and create form ("Share with clients" for owner and staff). |
| `src/components/portal/` | Owner portal (`#/portal/<page>`): `pages.js` (the page list: append an entry to add a page), `Portal.js` (menu), `HomePage.js`, `SetupWizard.js`, `WorkspacesPage.js`, `MembersPage.js`, `BrandingPage.js`, `BusinessPage.js`, `EmailPage.js` (six steps, phone preview), `common.js` (api, image upload to `/wp/v2/media`, fields, ContactCard, PhonePreview). |
| `src/components/InviteCard.js` | Accept card for a signed-in person who opens an invitation link. |
| `src/components/WorkspaceView.js` | Folders, notes, quick add, Manage Access (members, roles, invites), templates, export/import, install prompt, service worker registration. |
| `src/components/NoteEditor.js` | A note: title, pages (tabs), blocks, Edit Layout mode, autosave and 3-way merge on conflicts. |
| `src/components/Blocks.js` | Checklist, Chore Chart, Recipe blocks (re-exports the text block). |
| `src/blocks/` | Block registry (`index.js`: label, icon, Add Block group, component, list key), `LinksBlock.js` (with bookmark import: `bookmarkImport.js` reads browser bookmark files in the browser, `urls.js` keeps only http/https), `ContactsBlock.js`, `TableBlock.js` (columns of kind text/number/checkbox/date/choice, rows with `cells` keyed by column id), `BoardBlock.js` (columns and `items` cards with `col`, `assignee` user id, `due`; due cards feed Upcoming in `includes/dates.php`; people come from `/workspaces/<id>/card`), `MealPlanBlock.js` (`meals` shown, `items` with `day` 0 = Sunday, `meal`, `text`, `noteId` recipe link). A new block type = one registry entry + a schema in `includes/blocks.php`. |
| `includes/blocks.php` | Per-type note sanitizer, search index and `GET /search`, template kinds (`note`, `page`, `snippet`; meta `_pronb_template_kind`, `_pronb_template_info`), built-in templates (`pronb_builtin_templates( $kind )` from the note template packs) and snippets. Block type settings (from FN !62): `pronb_block_types()` (keep in step with `src/blocks/index.js`), option `pronb_disabled_blocks` (filter of the same name; Settings > Blocks), `GET /templates` hides note/page templates that use an off type; app config `disabledBlocks`, `isBlockEnabled()` in the registry. Shared with Family Notebook. |
| `includes/dates.php` | Dates: `pronb_next_occurrence` (weekly, monthly, yearly), `pronb_note_dates` (Dates blocks and `<time class="pn-date">` chips), `GET /upcoming?workspace_id=&days=` for members. `src/blocks/DatesBlock.js`, `src/components/UpcomingSheet.js`. |
| `includes/comments.php` | Comments with @mentions on notes (from FN !52): WordPress comments of type `pronb_comment` on note posts (`src/components/Comments.js`), kept out of core comment lists; `GET|POST /notes/<id>/comments`, `PUT|DELETE /comments/<id>`; `pronb_user_can_comment()` (filter `pronb_user_can_comment`). |
| `includes/comment-settings.php` | Professional-only: option `pronb_comments` (`contributors` default, or `everyone`) chosen in the portal Members page; in shared workspaces Viewers may comment only when it is `everyone`; personal workspaces keep Family Notebook's rule. `GET|POST /portal/comments` (notebook owner). |
| `includes/email-alerts.php` | Email alerts (from FN !53): per-person choices (user meta `pronb_email_prefs`: mentions, comments, reminders, digest; `GET|PUT /me/email-prefs`, `src/components/EmailPrefs.js` in the workspace menu), comment and mention alerts via a single WP-Cron event (`pronb_send_comment_alerts`), daily job `pronb_daily_emails` at 7:00 site time (reminders, weekly summary on the site's first day of the week; user meta `pronb_reminders_sent`, `pronb_digest_sent`). Mail through `pronb_send_mail()` with the brand accent. Site switch: option `pronb_email_alerts` (Settings, or `alerts` on `/portal/email`). Archived shared workspaces are skipped. |
| `includes/invite-links.php` | Invite links (from FN !54): option `pronb_join_links` (workspace id => `viewer`/`contributor`/`user`; absent = link off), code in the `join_code` column (new code whenever the link is turned on or reset), `GET|PUT /workspaces/<id>/invite` (`enabled`, `role`), `POST /workspaces/<id>/invite/reset`, `POST /join` (10 wrong codes an hour, transient `pronb_rl_joinfail_<user>`). Links open the app with `?pronb_join=<code>`: `src/components/Invite.js` shows a prefilled Join card (never joins without a tap); the login card keeps the code. QR code drawn locally with `qrcode-generator`. Archived workspaces can't be joined; the notebook owner can't join personal workspaces. |
| `includes/workspace-card.php` | Workspace card (from FN !55): option `pronb_ws_card_<id>` (`logo` emoji or checked PNG/JPEG/WebP data URL up to 512 px, `about`, `pinned` note ids, max 6), `GET|PUT /workspaces/<id>/card` (members read; owner and Managers write), `logo` on `/workspaces` rows (`pronb_workspace_list_logo`). Shared workspaces add `contact` (workspace contact column, else `pronb_business_card()`) and `brand_logo` (portal `logo_id`); there Viewers and Contributors see only owner/Manager/Editor members. `src/components/WorkspaceCard.js`. Exported with backups; removed on delete, privacy erase and uninstall. |
| `includes/media.php` | Private Photos and Files (from FN !57): post type `pronb_media` (meta `_pronb_workspace_id`, `_pronb_file`, `_pronb_thumb`, `_pronb_mime`, `_pronb_size`), files in `uploads/professional-notebook/<ws>/` (random names, deny-all .htaccess), served by `?pronb_media=<id>&size=thumb|full[&dl=1]` after a membership check; `POST /media` (Editors and up), `GET /media/usage`; options `pronb_media_enabled` (`1` default; `0` = storage off: `POST /media` answers 403 `pronb_media_off`, app config `mediaEnabled` hides Photos and Files in Add Block and the upload buttons, existing files still served), `pronb_media_quota_mb` (default 1000) and `pronb_media_file_mb` (15); note meta `_pronb_media_ref` and weekly `pronb_media_cleanup` (30 days); Site Health check for Nginx. Blocks `src/blocks/PhotosBlock.js`, `FilesBlock.js`, helpers `src/blocks/media.js`. |
| `includes/note-templates.php` | Built-in note and page template packs for the template gallery (`pronb_note_template_packs`, filter of the same name; Clients first, then Family Notebook's Household, School, Health, Travel, Kitchen). Not the workspace packs of `includes/template-packs.php`. |
| `src/components/FirstRunWizard.js` | First-run wizard (from FN !56): for people with no workspaces who can't run shared workspaces (not the owner or staff): name/colour/emoji, ready-made notes (built-in note templates minus the Clients pack, pinned to the card), invite link. Skip stored in localStorage `pronb-wizard-skipped`; "Use guided setup" on the empty list reopens it. |
| `src/components/TemplateGallery.js` | Template gallery (search, categories, preview), save-as-template sheet, page templates. |
| `src/components/RichTextEditor.js` | OneNote-style text block (contenteditable, toolbar, Markdown shortcuts, paste cleaning, `/` insert menu). |
| `src/components/Snippets.js` | Text templates (template posts with meta `_pronb_template_kind` = `snippet`; `GET /templates?kind=snippet`), placeholders `{{date}} {{time}} {{me}} {{note}} {{workspace}}`. Built-in set: `pronb_builtin_snippets()` (filter), business-themed. |
| `src/components/TextInserts.js` | Insert menu items and helpers: divider, callouts, collapsible sections, code, links to notes, date chips (`<time>`, allowed by `pronb_kses_note_html()`). |
| `src/components/PageTabs.js` | Note page tabs (tap opens, long press for options). |
| `src/components/ui.js` | Shared styles (CSS variables `--pn-accent`), Sheet (bottom sheet on phones), ActionMenu, icons. CSS classes, CSS variables, keyframes and small JS helpers use the `pn-` / `pn*` prefix (Family Notebook's are `fn-` / `fn*`). |
| `src/offline/` | Offline mode: apiFetch middleware, IndexedDB outbox/cache (`idb.js`), shared 3-way merge (`merge.js`). |
| `assets/js/sw.js` | Service worker source, served at `/pronb-sw.js` by PHP. |
| `starter-kit.json` | Folders, notes and templates cloned into new workspaces (still Family Notebook's family content). |
| `bin/build-zip.sh`, `build-zip.ps1` | Release zip (Linux / Windows). `bin/release-notes.sh` prints a CHANGELOG section. |
| `tests/site/` | Throwaway WordPress and tests (below). Not shipped. |

### Data (data version 2)

- Tables `{prefix}pronb_workspaces` (`id`, `workspace_name`, `theme_color`, `join_code` (used only while the workspace's invite link is on), `created_by`, `kind` `shared`|`personal`, `logo_id`, `cover_id`, `contact`, `archived`, `created_at`), `{prefix}pronb_workspace_members` (`workspace_id`, `user_id`, `app_role` = `owner` | `organizer` | `user` | `contributor` | `viewer`; UI labels Workspace owner, Manager, Editor, Contributor, Viewer) and `{prefix}pronb_invites` (sha256 `token_hash`, 14-day `expires_at`, single-use `accepted_at`).
- WordPress roles `pronb_owner` (`pronb_manage_notebook`, `pronb_manage_workspaces`, `upload_files`), `pronb_staff` (`pronb_manage_workspaces`), `pronb_member` (`read`); administrators get both `pronb_` caps. Uninstall removes them (users left with no role become Subscribers).
- Folders and notes are `pronb_note_page` posts (folders have `post_parent` 0), meta `_pronb_workspace_id`; templates are `pronb_template` posts (workspace 0 = global). Note content is JSON in `post_content`: `{"tabs":[{"id","title","blocks":[{"id","type",…}]}]}`; block types `rich-text`, `checklist`, `chore-chart`, `recipe-prep`, `links`, `contacts`, `dates`, `photos`, `files`, `table`, `board`, `meal-plan`, plus `schemaVersion` 1. Every block type has a field schema in `includes/blocks.php` (`pronb_block_schemas`, filterable); a new field needs a rule there or it is kept as plain text. Search text is post meta `_pronb_search_text`.
- Options: `pronb_brand` (array: app_name, short_name, icon_id, logo_id, accent, login_welcome, login_bg_id; replaced 0.1.0's `pronb_app_name` and `pronb_app_icon_id`), `pronb_owner_user_id`, `pronb_app_login_url`, `pronb_starter_workspace_id`, `pronb_offline_mode`, `pronb_offline_notice`, `pronb_toolbar_roles`, `pronb_data_version` (constant `PRONB_DATA_VERSION` = 2; raise it and add a step in `pronb_upgrade_data()`, which runs on activation and on the first request after an update). `pronb_create_custom_tables()` writes one column per line so `dbDelta` can add columns.
- REST namespace `professional-notebook/v1`: `/workspaces`, `/workspaces/create`, `/workspaces/<id>`, `/workspaces/<id>/users[/<user_id>]`, `/notes`, `/notes/create`, `/notes/<id>`, `/notes/<id>/copy`, `/templates[/<id>]`, `/export/<id>`, `/import`, `/scrape-recipe`, `/me`, `/portal/invites[/<id>[/resend]]`, `/workspaces/<id>/invites[/<invite_id>]`, `/invites/<token>[/accept]`. Contributors' note saves go through `pronb_apply_ticks()` (only ticks are kept). Permission checks go through `pronb_get_workspace_role()` and the `pronb_user_can_*_workspace()` helpers.

## Things that bite (inherited from Family Notebook)

- **Note JSON and kses.** `wp_insert_post` runs kses over `post_content` for users without `unfiltered_html`; it mangles HTML inside JSON. Always store note content through `pronb_encode_note_content()` (it uses `JSON_HEX_*` flags). HTML fields (`content`, `instructions`) are cleaned with `wp_kses_post` in `pronb_sanitize_note_content`; new fields need their own sanitizing. Colours are saved as hex because kses strips `rgb()`.
- **Note version token** = `post_modified` + `#` + `_pronb_rev` counter (`pronb_note_version`), because `post_modified` has 1-second resolution. PUT returns the stored (kses-cleaned) content so the client merges against it.
- **Offline:** newer `@wordpress/api-fetch` throws `offline_error` (not only `fetch_error`) when the browser is offline. Don't add a second nonce middleware; core's `apiFetch.nonceMiddleware` refreshes expired nonces. Only note-content PUTs are queued offline.
- **Text editor:** Chrome nests new lists inside `<p>`; `liftLists()` fixes it. While someone types, `isTextEditing()` stops the poller and offline sync from replacing the note.
- **Service worker** is registered with `scope: location.pathname`. If Family Notebook is on the same site, the two apps must be on different pages.
- **Mirror** copies protected refs only; don't expect feature branches on GitHub.
- **Quentin's Windows PC** (if you work through his folders): commits are LF but his working copy is CRLF (`git diff --ignore-cr-at-eol`); the PC's VM can't reach GitLab or GitHub, so move commits with `git bundle`; device tools can't write into `.github/`.
- **Cloud sandboxes** often block wordpress.org downloads; get WordPress from the GitHub mirror (`WordPress/WordPress`) and Plugin Check from `WordPress/plugin-check` + Composer.

## Testing

**Run everything:** `tests/site/run-all.sh` (`api`, `ui` or `all`, default `all`) builds a fresh site, runs every suite below in the right order, fails on any `FAIL`, on a suite that stops early, or on a PHP error, warning, notice or deprecation from the plugin's files in `debug.log`, then runs the uninstall check and the 0.1.0 upgrade test. Set `FN_ZIP` for the Family Notebook checks, `WP_TAG` (and `SQLITE_TAG` for WordPress below 6.4, e.g. `v2.1.11`) for another WordPress, `NODE_PATH` to where Playwright is installed (`/opt/node22/lib/node_modules` in Claude's cloud sandbox). Every suite exits non-zero on a failed check. Logs go to `LOG_DIR` (default `/tmp/pronb-test-logs`). The test server is started and stopped by `tests/site/server.sh start /tmp/pronb-site` / `stop` (PID file; restart it this way if it died between sessions).

**CI:** `.gitlab-ci.yml` runs on every merge request and push to `main`: `build` (also fails if the committed `build/` is out of date), `test-api` on PHP 7.4 + WordPress 6.2.16 (oldest supported), PHP 8.1 + 6.8.3 and PHP 8.4 + 7.2, `test-ui` (Playwright image, WordPress 7.2) and `plugin-check` (`tests/site/plugin-check.sh`: Plugin Check on the `--wporg` build, fails on any error). The test jobs install Family Notebook `main` next to it; that needs this project on Family Notebook's CI/CD job token allowlist (Family Notebook > Settings > CI/CD > Job token permissions), otherwise the side-by-side checks are skipped with a warning. Logs are job artifacts (`test-logs/`). Don't merge with a red pipeline.

`tests/site/setup-site.sh` builds a throwaway WordPress (GitHub mirror of WordPress 6.8.3 + SQLite integration v2.2.15, served by `php -S localhost:8099`), installs this plugin from `bin/build-zip.sh`, and Family Notebook too when `FN_ZIP=/path/family-notebook.zip` is set. It creates users `admin` (password `admin-pass-123`), `organizer`, `member`, `viewer`, `outsider`, and `owner` (Notebook Owner, set as `pronb_owner_user_id`), `staff`, `client`, `client2` (passwords `<name>-pass-123`) with application passwords in `/tmp/pronb-site/creds.json`, and app pages `/pro/` (and `/family/`).

| Script | Checks | Result on 2026-12-09 |
| --- | --- | --- |
| `python3 tests/site/api_test.py` | 51 REST role and security checks (who can read, edit, invite, delete, search; importer refuses internal URLs) | 51/51 (2026-12-11) |
| `python3 tests/site/side_by_side.py` | Needs FN_ZIP. Neither plugin sees the other's workspaces or notes; each page has only its own app | 9/9 |
| `python3 tests/site/roles_test.py` | 61 checks for 1.0.0-a: site roles, shared/personal workspaces, Contributor, invitations (hashed, single-use, 14 days, revoke, resend), sign-up from a link, wp-admin redirect. Reads invitation links from `wp-content/mail.log` (test mu-plugin `mail-log.php`) | 61/61 (2026-12-10) |
| `python3 tests/site/stay_in_touch_test.py` | 53 checks for 1.1.0: template packs, announcements (audience, schedule, dismiss, owner-only), consent (history, CSV only opted-in and formula-safe, sign-up box unticked), footer switch, last seen, privacy export/erase. Run on a fresh site | 53/53 (2026-12-11) |
| `python3 tests/site/owner_test.py` | 22 checks for 1.0.0-b: owner box, owner change (never another administrator), setup link (password, single use, Copy/Resend), admin-only. Run it last: it changes the owner and puts the test owner back | 22/22 (2026-12-11) |
| `python3 tests/site/portal_test.py` | Portal routes: who may use them, cleaning of brand and business fields, setup state, shared workspaces, members, archive, email texts, privacy export and erase | 52/52 (2026-12-11) |
| `FN=1 python3 tests/site/organize_test.py` | 31 checks for the Organize port: per-type sanitizer (links http/https only, unknown blocks kept), Links/Contacts by role, `/search` (members only, no cross-workspace or Family Notebook results), Bookmarks built-in template | 31/31 (2026-12-11) |
| `node tests/site/organize_ui.js` (copy outside the repo first) | Add Block sheet, Contacts and Links blocks saved, page from the template gallery, Dates in Add Block, Upcoming badge and list, Search opens the matching page (also in the note already open) | 19/19 (2026-12-11) |
| `python3 tests/site/formats_test.py` / `node tests/site/formats_ui.js` | Text formats (from FN !48): divider, callouts, sections, code, note links and `<time>` date chips survive a member's save; `/` menu inserts formats and text templates | 10/10, 8/8 (2026-12-11) |
| `python3 tests/site/snippets_test.py` | Text templates (from FN !49): business built-in set, kind `snippet` kept apart from note templates, who may save, cleaning | 10/10 (2026-12-11) |
| `python3 tests/site/templates_test.py` | Template gallery (from FN !50): built-in note/page templates (Clients pack first), page kind, template info cleaning, workspace packs unaffected | 13/13 (2026-12-11) |
| `python3 tests/site/dates_test.py` | Dates block and `/upcoming` (from FN !51): day/time/choice cleaning, repeats, date chips, members only, Clients Key dates | 15/15 (2026-12-11) |
| `python3 tests/site/comments_test.py` | Comments (from FN !52): who may read and write in shared and personal workspaces, the owner's comment setting (owner only), mentions limited to members, edit/delete rights, plain text, counts, kept out of core comment queries | 22/22 (2026-12-11) |
| `node tests/site/comments_ui.js` (copy outside the repo first) | Comments section on a note: post, reload, count; owner changes the comment setting on the portal Members page | 8/8 (2026-12-11) |
| `python3 tests/site/alerts_test.py` / `node tests/site/alerts_ui.js` | Email alerts (from FN !53): choices, mention and comment emails through WP-Cron (only members, never the author), owner's switch in the portal (staff refused), reminders once a day, weekly summary only for those who chose it, archived workspaces skipped; menu sheet and portal switch in the browser | 24/24, 7/7 (2026-12-11) |
| `python3 tests/site/invite_link_test.py` / `node tests/site/invite_link_ui.js` | Invite links (from FN !54): off by default, new code on turn-on and reset, who may see and change it, roles, old/off codes refused, archived and owner-in-personal refused, 10 wrong codes, login card keeps the code; browser: Workspace Access, QR, join from the link signed in and signed out | 27/27, 10/10 (2026-12-11) |
| `python3 tests/site/card_test.py` / `node tests/site/card_ui.js` | Workspace card (from FN !55): logo checks (SVG, fake PNG, oversize refused), about, pins limited to the workspace, who may edit, shared-workspace contact and portal logo, clients see only the business side of members, card removed with the workspace; browser: set up the card, pin and open a note, tile logo | 21/21, 6/6 (2026-12-11) |
| `node tests/site/wizard_ui.js` (copy outside the repo first) | First-run wizard (from FN !56): shown to a new member, Skip remembered, guided setup, no Clients templates, notes pinned, invite step, never for the owner | 10/10 (2026-12-11) |
| `python3 tests/site/media_test.py` / `node tests/site/media_ui.js` | Photos and Files (from FN !57): who may upload and view, type and content checks (PHP, fake images, SVG refused), private folder, CSP on downloads, file and storage limits, cleanup after 30 days, workspace delete, Family Notebook's folder untouched, storage switch off/on; browser upload, 2048 px shrink, lightbox, Files block. `node tests/site/media_off_ui.js`: Settings switch off hides uploads and the Add Block group, on again | 31/31, 8/8, 9/9 (2026-12-11) |
| `python3 tests/site/table_test.py` / `node tests/site/table_ui.js` | Table block (from FN !58): column kinds and choice options cleaned, cells kept as plain text, numbers and booleans, searchable, Viewers can't save; browser: add a table, type, add rows, sort, filter (shown past 5 rows), saved | 10/10, 8/8 (2026-12-11) |
| `python3 tests/site/board_test.py` / `node tests/site/board_ui.js` | Board block (from FN !59): field cleaning, due cards in Upcoming except in the last column, searchable, Viewers can't save, clients' person picker shows no other clients; browser: add a board, add a card with a person and due date, move it, Upcoming | 11/11, 7/7 (2026-12-11) |
| `python3 tests/site/mealplan_test.py` / `node tests/site/mealplan_ui.js` | Meal plan block (from FN !60): field cleaning, meal text searchable, Viewers can't save; browser: week starts on the site's first day (`startOfWeek` in the app config), dinner linked to a recipe note, unticked ingredients sent to a shopping list | 7/7, 7/7 (2026-12-11) |
| `node tests/site/bookmarks_ui.js` (copy outside the repo first) | Bookmark import (from FN !61): browser bookmarks file into a Links block (folders become groups, `javascript:` links and duplicates skipped), pasted addresses with names | 8/8 (2026-12-11) |
| `python3 tests/site/block_settings_test.py` / `node tests/site/block_settings_ui.js` | Block type settings (from FN !62): option cleaned, templates using an off type hidden (note and page, not text templates), existing blocks kept; browser: untick Meal Plan and Board in Settings, gone from Add Block, back when ticked | 8/8, 6/6 (2026-12-11) |
| `node tests/site/browser_check.js` | Signs in, loads each app page, registers both service workers, fails on page errors. Copy it outside the repo first (`cp … /tmp/x.js && node /tmp/x.js`) so Node uses the preinstalled Playwright, not the repo's | No errors; SW scopes `/pro/` and `/` |
| `SITE=/tmp/pronb-site/site php tests/site/uninstall_check.php` | 20 checks: uninstalls this plugin after the other suites; no pronb tables, posts, post meta, comments, options, user meta, roles, jobs or files left; users kept as Subscribers; other posts and Family Notebook data untouched (destructive: rebuild after) | 20/20 (2026-12-11) |
| `node tests/site/portal_ui.js` | Owner handoff and portal in the browser: wp-admin Notebook owner box, setup link and password card, the six wizard steps (template pack, invitations), Branding, Business profile, Email (test send), Shared workspaces (create, rename, archive), Members (invitation, client sign-up, role change), staff and client limits. Puts the test owner back | 39/39 (2026-12-11) |
| `node tests/site/stay_in_touch_ui.js` | Announcements by audience and draft, dismiss, "Provided by" line, Account sheet (news by email, hide the line), opt-in list and CSV, new workspace from a household template | 17/17 (2026-12-11) |
| `node tests/site/invite_ui.js` | Invitations: Workspace Access (existing accounts added at once, new people invited), Join card (never joins without a tap, Not now, used link), sign in from the card, sign-up with the news box unticked, cancelled link | 18/18 (2026-12-11) |
| `node tests/site/notes_ui.js` | Core editing: folder and note from the UI, Text and Checklist blocks, autosave of typing and ticks, Add Page, Viewer read-only (can't tick), Contributor ticks only, two editors at once (3-way merge keeps both and the page order), Delete Note | 18/18 (2026-12-11) |
| `tests/site/upgrade_test.sh` | 26 checks: builds 0.1.0 (data version 1, `OLD_REF` b9c3f6d) from git, adds data the old way, swaps in the current files like a WordPress update (no activation hook), then: data version 2, new columns and invites table, nothing lost, app name moved to `pronb_brand`, roles, permissions unchanged, search on old notes, old join codes refused, naming the owner makes their workspaces shared, portal works | 26/26 (2026-12-11) |
| `tests/site/plugin-check.sh` | Plugin Check (`PLUGIN_CHECK_TAG`, default 2.2.0) on the `--wporg` build; fails on any error | 0 errors (2026-12-11) |

Extend `api_test.py` for every new route and role (the 1.0.0 acceptance list in the roadmap), add a browser suite for every new screen, and add new suites to `API_SUITES` or `UI_SUITES` in `run-all.sh` so CI runs them. When a release changes the data version, add a step to `upgrade_test.py`. For upgrades by hand, install the previous release zip, create data, then install the new zip and check the data (Family Notebook's harness did this with WordPress's own `bulk_upgrade` inside the web server, against a mock GitHub release).

Plugin Check: clone `WordPress/plugin-check`, `composer install --no-dev --prefer-source`, WP-CLI via `composer require --prefer-source wp-cli/wp-cli wp-cli/core-command wp-cli/extension-command`, then `vendor/bin/wp plugin check professional-notebook --allow-root` against the `--wporg` build.

## Carrying changes over from Family Notebook

Features that suit both plugins are built in Family Notebook first (its roadmap: block registry, Links and Contacts blocks, search, text formats, templates, comments, email alerts, private media). To bring one across:

```bash
git remote add family https://gitlab.cielocloud.dev/lab/family-notebook.git   # once
git fetch family main
git checkout -b feature/from-fn-<topic> origin/main
git cherry-pick -x <sha>…            # file paths match; family-notebook.php → professional-notebook.php needs a manual apply
# then rename in the picked changes: famnb→pronb, FAMNB→PRONB, family-notebook→professional-notebook,
# family_notebook→professional_notebook, "Family Notebook"→"Professional Notebook", fn-sw.js→pronb-sw.js,
# fn-shell-→pronb-shell-, fn-offline-→pronb-offline-; then CSS/JS names fn-→pn- and fnXyz→pnXyz in src/, assets/ and the PHP
npm ci && npm run build               # commit build/ too: the zip ships the built app
```

Check the result never reads or writes `famnb_` data. Security fixes go to both plugins on the same day, each as its own patch release.

## Rules

- Merges, tags and releases need Quentin's explicit go. Anything else on a branch is fine to do and report.
- Release notes come only from `CHANGELOG.md` and are identical on GitLab and GitHub.
- No tracking, analytics or outside services; every outside request is listed in readme.txt **External services**.
- Professional-only features (owner portal, business profile, roles, announcements, marketing consent) never go into Family Notebook.
