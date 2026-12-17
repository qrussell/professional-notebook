# Professional Notebook roadmap

Last updated 2026-12-17. This is the working specification for Professional Notebook. Read it with [CLAUDE.md](../CLAUDE.md), which covers how to work in this repository (workflow, release, testing, code map, gotchas). The original design discussion is in [Professional Notebook: product scope and design plan](https://claude.ai/artifact/EKvE8htpZvPLNmpvDvtaZi); where the two differ, this file wins.

## 1. Product

**Professional Notebook is a branded, private notebook that a business hosts on its own WordPress site for its clients.** A web developer (Quentin, the plugin's author, in his own client work) installs it on a business's site. The business owner, called the **notebook owner**, then runs it from an **owner portal inside the app**, never from WordPress admin. The owner shares **view-only workspaces** with clients, and each client can create **their own workspaces**, fully branded with their own name, logo and contact card. That keeps clients coming back to the owner's site, and the owner can stay in touch with them (with their consent).

Worked example: a real estate agent creates a "Smith home search" workspace from the Buying a home template and invites the Smiths. They see properties, a closing checklist, key dates, documents and the agent's recommended pros (home improvement, cleaning, attorneys). After closing, the Smiths keep using the app for their own household and business workspaces, and the agent's card and announcements stay in front of them.

**Relationship to Family Notebook.** Professional Notebook was forked from [Family Notebook](https://gitlab.cielocloud.dev/lab/family-notebook) 1.2.6 on 2026-12-09. Family Notebook stays a simple notebook for family and friends, with no portal, business profile or marketing features. Block, template, media and collaboration features that suit both are built in Family Notebook first and then carried across (section 7). Both plugins must be able to run on the same site without sharing or touching each other's data.

**Industry-neutral.** Real estate is the first template pack, not hard-coded behaviour. An insurance agent, financial adviser, contractor, property manager, coach, school or church uses the same plugin with a different pack.

## 2. Where it stands (0.1.0, on `main`, not released)

0.1.0 is Family Notebook 1.2.6 under its own names (MR !1, merged 2026-12-09, `main` 9e5e0cf):

- Prefix `pronb_` (functions, options, post meta `_pronb_*`, tables `{prefix}pronb_workspaces` and `{prefix}pronb_workspace_members`, post types `pronb_note_page` and `pronb_template`), constants `PRONB_*`.
- Slug, main file, zip and text domain `professional-notebook`; REST namespace `professional-notebook/v1`; shortcode `[professional_notebook_app]`; root element `#professional-notebook-root`.
- Service worker `/pronb-sw.js` registered with `scope: window.location.pathname` (the app page only), manifest `/pronb-manifest.json`, offline cache `pronb-shell-*`, IndexedDB and localStorage keys `pronb-offline-*`, header `X-PRONB-Offline`.
- GitHub updater reads `qrussell/professional-notebook` releases.
- Family Notebook's pre-1.2 `fn_` migration, `fn_join` links and `fn_` uninstall cleanup were removed, because they would touch Family Notebook data.
- Inherited and unchanged: workspaces with Owner/Organizer/User/Viewer roles, folders, notes with pages (tabs), Text (OneNote-style editor), Checklist, Chore Chart and Recipe blocks, templates, folder export/import, starter-kit workspace, email invites with join codes, offline mode, installable app, admin-set app name and icon, toolbar settings, GitHub updater, WordPress.org build.
- Still Family Notebook content: bundled app icon (`assets/icon-*.png`), `starter-kit.json` (family lists), Plugin URI `https://professional-notebook.cielocloud.org/` (site does not exist yet).

## 3. People and roles

### Site-level (WordPress roles, created on activation, removed on uninstall)

| Role (slug) | Who | Capabilities | WordPress admin |
| --- | --- | --- | --- |
| Administrator | The developer | Everything; plugin settings page under **Professional Notebook** | Yes |
| Notebook Owner (`pronb_owner`) | The business or professional; one per site (decided 2026-12-09, section 8) | `read`, `pronb_manage_notebook`, `pronb_manage_workspaces`, `upload_files` (logo/icon/photo uploads through the portal only) | No: redirected to the app page |
| Notebook Staff (`pronb_staff`), 1.0.0 | An employee of the business, working under the owner's branding (decided 2026-12-09) | `read`, `pronb_manage_workspaces` | No |
| Notebook Member (`pronb_member`) | A client the owner invited, or someone a member invited | `read` | No |

Notes:
- Administrators also get `pronb_manage_notebook` so the developer can open the portal to help.
- Redirect rule: on `admin_init`, users without `manage_options` whose roles are only `pronb_*` (or `subscriber`) go to the app page, except for `admin-ajax.php` and `admin-post.php`. The toolbar stays hidden for them on the app page (existing toolbar logic).
- New sign-ups through an invite get `pronb_member`. Existing site users who accept an invite keep their roles and gain `pronb_member`.

### Workspace-level (stored in `pronb_workspace_members.app_role`)

Stored values stay Family Notebook's so cherry-picks keep working; the UI shows new labels.

| Stored value | UI label | Can do |
| --- | --- | --- |
| `owner` | Workspace owner | Everything, including the workspace profile (name, logo, colour, cover, contact card), members and deleting the workspace |
| `organizer` | Manager | Edit content, manage members (not the owner) |
| `user` | Editor | Edit content |
| `contributor` (new in 1.0.0) | Contributor | Tick checklists and chore charts; comment once comments arrive (1.2.0+); no other edits |
| `viewer` | Viewer | Read only |

- In **shared workspaces** (kind `shared`), the notebook owner is Workspace owner, staff are Managers, and invited clients are Viewers by default (Contributor if the owner picks it per invite).
- In a member's **own workspace** (kind `personal`), the member is Workspace owner and people they invite join as Viewers by default.
- The notebook owner is never added to members' personal workspaces and cannot list or open them.

## 4. Release plan

Fixes between feature releases ship as patch versions (1.0.1, 1.0.2); a beta can be tagged `1.0.0-beta.N`. Versions are independent of Family Notebook's. Every release follows the process in CLAUDE.md and needs Quentin's go.

### 0.1.0: Fork and rename (done, unreleased)

Acceptance (all met on 2026-12-09, see `test-site` scripts in CLAUDE.md):
- [x] Family Notebook 1.2.6 and Professional Notebook active together; each creates its own tables and starter kit.
- [x] Workspaces created in one plugin don't appear in the other.
- [x] Both app pages load with no JavaScript errors; both service workers register.
- [x] Uninstalling Professional Notebook leaves all `famnb_` data.

Decision for Quentin: release 0.1.0 as a tag, or go straight to 1.0.0 (or 1.0.0-beta.1).

### 1.0.0: Owner portal

Goal: a business can run its notebook without WordPress admin, share a workspace with a client and see the client create their own.

**1.0.0-a Roles and data (do first)**: built on branch `feature/roles-invites` (2026-12-10). Included: the three roles, data version 2 with the workspace columns and `pronb_invites`, `pronb_brand` (with the 0.1.0 migration), Contributor, and the invitation routes from 1.0.0-f (`/me`, `/portal/invites*`, `/invites/<token>[/accept]`) plus `/workspaces/<id>/invites` for Manage Access, sign-up from an invitation link, the wp-admin redirect. Not yet: `pronb_business`, `pronb_email`, `pronb_setup` (they come with the portal), the per-field profile sanitizers (with the profile routes). Defaults chosen: clients invited from the portal join as Viewer (Contributor per invite); members can invite anyone to their own workspaces (no owner limit yet); shared workspaces start empty; staff who create a shared workspace are its Manager and the notebook owner its Workspace owner; join-code links are no longer sent (0.1.0 was never released, so no old links exist).
- Create the WordPress roles in section 3 on activation (`add_role`): Notebook Owner, Notebook Staff and Notebook Member, so the business's own people (owner and staff) are kept apart from its clients from the first release. Remove them on uninstall (reassign users to `subscriber`). Extend `tests/site/api_test.py` with staff checks alongside owner and member.
- Data version 2 (`PRONB_DATA_VERSION`), migrated in `pronb_create_custom_tables()` with `dbDelta`:
  - `pronb_workspaces`: add `kind varchar(20) NOT NULL DEFAULT 'personal'` (`shared` | `personal`), `logo_id bigint(20) NOT NULL DEFAULT 0`, `cover_id bigint(20) NOT NULL DEFAULT 0`, `contact longtext NULL` (JSON: name, title, photo_id, phone, email, website, address), `archived tinyint(1) NOT NULL DEFAULT 0`, `created_at datetime NULL`.
  - New table `pronb_invites`: `id`, `workspace_id`, `email varchar(190)`, `token_hash char(64)` (sha256 of a 32-byte random token; the raw token only goes in the email), `app_role varchar(50)`, `invited_by`, `created_at`, `expires_at` (14 days), `accepted_at NULL`, `accepted_user_id NULL`.
- Options (each a single array option, autoload off except brand): `pronb_brand` (app_name, short_name, icon_id, logo_id, accent, login_welcome, login_bg_id), `pronb_business` (business_name, person_name, title, photo_id, phone, email, website, address, licence, social links), `pronb_email` (sender_name, reply_to, invite_subject, invite_body, welcome_body), `pronb_owner_user_id`, `pronb_setup` (wizard steps done). Migrate the existing `pronb_app_name` and `pronb_app_icon_id` into `pronb_brand`.
- `pronb_sanitize_note_content` stays; new profile fields are sanitized per field (`sanitize_text_field`, `sanitize_email`, `esc_url_raw` http/https only, `absint` + `wp_attachment_is_image` for media ids, `sanitize_hex_color`).

**1.0.0-b Developer handoff (WordPress admin, Administrator only)**: built on branch `feature/owner-handoff` (2026-12-11). The setup link is the plugin's own token (`?pronb_setup=`, hashed in user meta, 7 days, single use) rather than `get_password_reset_key()`, because WordPress's reset-expiry filter can't tell which user it is checking. Changing the owner moves the Notebook Owner role and makes the new owner Workspace owner of every shared workspace; the previous owner becomes a member. Storage limits and email sender settings wait for the portal Email page.
- The existing settings page gets a **Notebook owner** box: name and email. Saving creates (or upgrades) the user with `pronb_owner`, stores `pronb_owner_user_id`, and emails a "Set up your notebook" link. Use `get_password_reset_key()` with a `password_reset_expiration` filter of 7 days for that user; the link opens the app page with a setup token. Buttons: Resend link, Copy link.
- Technical settings stay here: app page URL (existing **App Login URL**), email sender address, storage limits (placeholder until media), offline mode, toolbar roles. Branding moves to the portal (the admin fields remain as a fallback, labelled "Set by the notebook owner in the portal").

**1.0.0-c Owner setup wizard (in the app, first sign-in of the owner)**: built on branch `feature/owner-wizard` (2026-12-11). Opens by itself on the owner's first visit (once per browser session) and from portal Home until finished. Step 1 sets the password through `/wp/v2/users/me`. Step 4 offers Blank plus the 1.1.0 template packs once they exist (`GET /template-packs`). "Copy invite link" and QR code in step 5 wait for open invite links (1.5.0 in Family Notebook terms).
Steps, each skippable except 1 and 2's business name, with a live phone-sized preview:
1. Set password (WordPress reset form, or skip if already signed in).
2. Your business: business name (required), app name (default "<Business> Notebook"), logo, app icon (cropped square from the logo if none; reuse `pronb_make_app_icon_sizes`), accent colour.
3. Your contact card: name (required), title, photo, phone, email, website.
4. First shared workspace: pick a template (Buying a home, Selling a home, Recommended pros, Blank; packs arrive in 1.1.0, so 1.0.0 ships Blank and Recommended pros) and name it.
5. Invite clients: emails (one per line), or copy invite link, or show QR code; or skip.
6. Land on portal Home with a checklist of skipped steps.
Acceptance: from the developer's email to a client invite sent, in under 15 minutes, without opening WordPress admin.

**1.0.0-d Owner portal** (built on branch `feature/owner-portal`, 2026-12-11; members' "last seen" shows once 1.1.0 records `pronb_last_seen`; workspace logo, cover and contact-card editing have routes but no screens yet) (hash route `#/portal/...`, visible to `pronb_manage_notebook`; `pronb_manage_workspaces` sees Workspaces and Members only)

| Page | Contents |
| --- | --- |
| Home | Setup checklist; counts: members, active in the last 30 days, pending invites |
| Branding | All `pronb_brand` fields; preview |
| Business profile | All `pronb_business` fields; this is the contact card on every shared workspace |
| Shared workspaces | List, create (from template or blank), rename, colour/logo/cover, archive/unarchive; per workspace: members and their roles |
| Members | Everyone with `pronb_member`: name, email, status (invited, active, last seen), shared workspaces; invite, resend, revoke invite, add to or remove from shared workspaces, remove member from the notebook |
| Email | `pronb_email` fields with a test-send button |

**1.0.0-e Member experience**
- Invite email (branded: logo, owner name, one-line welcome) → accept page → create account (name, email prefilled, password) or sign in → lands in the shared workspace with the owner's contact card on top, view only.
- Dismissible card "Create your own workspace": name, template (Blank, plus household templates inherited from the starter kit), optional logo, colour, cover, contact card. Creates a `personal` workspace with the member as Workspace owner.
- Workspace profile editor (workspace owner only): name, colour, logo, cover, contact card. Shown as the workspace header and as a card at the top of its home.
- Members can invite people into their personal workspaces (new users get `pronb_member` and see only what they were invited to).
- Workspace list shows shared workspaces first ("From <Business>") then the member's own.

**1.0.0-f REST endpoints** (namespace `professional-notebook/v1`; every route has a real `permission_callback`)

| Route | Method | Who | Purpose |
| --- | --- | --- | --- |
| `/me` | GET | signed in | Roles, capabilities, brand, owner card, setup state |
| `/portal/summary` | GET | `pronb_manage_notebook` | Home counts |
| `/portal/brand` | GET, POST | `pronb_manage_notebook` | Branding |
| `/portal/business` | GET, POST | `pronb_manage_notebook` | Business profile |
| `/portal/email` | GET, POST | `pronb_manage_notebook` | Email texts; `POST /portal/email/test` sends a test |
| `/portal/setup` | POST | `pronb_manage_notebook` | Mark a wizard step done or skipped |
| `/portal/workspaces` | GET, POST | `pronb_manage_workspaces` | Shared workspaces; create from template |
| `/portal/workspaces/<id>` | PATCH | `pronb_manage_workspaces` | Rename, profile, archive |
| `/portal/members` | GET | `pronb_manage_workspaces` | Members with status |
| `/portal/members/<user_id>` | PATCH, DELETE | `pronb_manage_workspaces` | Shared-workspace access; remove from notebook |
| `/portal/invites` | GET, POST | `pronb_manage_workspaces` | List, create (emails, workspace ids, role) |
| `/portal/invites/<id>` | DELETE | `pronb_manage_workspaces` | Revoke |
| `/portal/invites/<id>/resend` | POST | `pronb_manage_workspaces` | Resend |
| `/invites/<token>` | GET | anyone | Invite preview (business name, logo, workspace name; nothing else) |
| `/invites/<token>/accept` | POST | signed in | Join; marks invite used |
| `/workspaces/<id>/profile` | GET, POST | members / workspace owner | Workspace profile |

Rate-limit invite creation (for example 50 an hour per user) and the public invite preview.

**1.0.0 acceptance**
- [ ] Owner never needs WordPress admin; owner and members are redirected away from it.
- [ ] A member cannot see or reach another member's personal workspace, or any shared workspace they weren't added to (REST test like Family Notebook's 48-check `api_test.py`, extended).
- [x] The notebook owner cannot list or open members' personal workspaces through the app or REST (`roles_test.py`).
- [x] Invite tokens are single-use, expire after 14 days and are stored hashed (`roles_test.py`).
- [ ] Upgrading 0.1.0 → 1.0.0 keeps all workspaces (they become `personal` unless created by the owner, which become `shared`) and moves app name and icon into the brand settings.
- [ ] Family Notebook on the same site is unaffected (re-run the side-by-side test).
- [ ] Plugin Check on the `--wporg` build: 0 errors.

### 1.1.0: Stay in touch

- **Announcements**: post type `pronb_announcement` (title, body, optional http(s) link, for example a page on the site or a listing), written by the notebook owner only, meta `_pronb_audience` (`all` or workspace ids), `_pronb_starts_at`, `_pronb_ends_at`. Shown as a card on members' home screens, newest first, dismissible (dismissals in user meta `pronb_dismissed`). Portal page to write, schedule and expire. Routes: `/portal/announcements` (CRUD), `/announcements` (GET for the member), `/announcements/<id>/dismiss` (POST).
- **Marketing consent**: unticked box at sign-up and in account settings with owner-editable wording (`pronb_consent_text`). Stored in user meta `pronb_marketing_consent` as `{granted, at, text}`; withdrawals keep the history. Portal page lists opted-in people and exports CSV (`/portal/consent.csv`). `do_action( 'pronb_marketing_consent', $user_id, $granted )` for newsletter plugins. Every marketing email (if the owner sends any through the plugin later) carries an unsubscribe link.
- **"Provided by" footer**: one line at the bottom of the workspace list and of members' personal workspaces with the owner's business name linking to the site. Shown by default; the owner can let members hide it (portal switch, decided 2026-12-11). Not shown to the owner and staff.
- **Template packs**: JSON packs in `templates/` (shipped, no download): Real estate (Buying a home, Selling a home, Recommended pros, Market updates) and Household (from the starter kit). Shown when creating a workspace in the portal or the member's create card.
- **Usage counts**: user meta `pronb_last_seen` (date, updated at most once a day on app load); portal Home shows active members in the last 30 days. Counts only, never content.
- Personal-data exporter and eraser (`wp_privacy_personal_data_exporters` / `_erasers`) for profile, consent and memberships.

Acceptance: consent stored with date and wording; unticked by default; CSV contains only opted-in people; announcements reach only the chosen audience; no outside requests added (readme External services unchanged).

### 1.2.0 and later: Catch up with Family Notebook

Carry Family Notebook features across as they ship there (plan: [Family Notebook design plan](https://claude.ai/artifact/RHBQBTLW2QKQ6t6aocfptV)):

| Family Notebook | Brings |
| --- | --- |
| 1.3.0 Organize | Block registry, unknown-block guard, per-type sanitizer, Links block + Bookmarks template, Contacts block (base for the **Recommended pros** directory), workspace search (ported on branch `port/organize-1-3-0`, 2026-12-11; Bookmarks template pages and empty-block hints reworded for clients) |
| 1.4.0 Text and templates | Slash menu, more text formats, text snippets, template gallery, Dates + reminders |
| 1.5.0 Together | Comments and @mentions (unlocks Contributor commenting), email alerts, weekly digest, invite link + QR, workspace logo (already in 1.0.0 here) |
| 1.6.0 Private media | Photos and Files blocks, browser-side resize, membership-checked file endpoint, storage limits |

Professional-only additions in this phase: **Collections / property cards** (address, listing link, price, beds and baths, photos, status Interested / Tour booked / Offer made / Passed, client rating, comments), **Recommended pros** shown read-only in every shared workspace and editable once in the portal.

### Plan from 1.0.0-beta.3 (2026-12-17)

The 1.1.0 Stay in touch features and the Family Notebook catch-up above (through Family Notebook 1.6.0 and block settings) were merged before 1.0.0-beta.1 and ship in 1.0.0. Still open from the sections above: Collections / property cards and a read-only Recommended pros directory.

The work below comes from the [performance, mobile and features review](https://claude.ai/artifact/195CxRLpHS1QMXiYb9ysfq) and the [UI review](https://claude.ai/artifact/2dRmCA7ro1ftUgmQ3d6ydv). Each item is a GitLab issue in a milestone of the same name; within a milestone, the order below is the priority. Items marked *needs decision* wait for an answer in section 8.

**1.0.0-beta.3, quick fixes.** Small, low-risk fixes and decisions.

1. [#1](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/1) M2: Fields 16 px on phones so iPhones stop zooming in
1. [#2](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/2) UI7: Checklist and Chore Chart keep categories in their own order
1. [#3](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/3) UI6: Setup checklist ticks itself from real data
1. [#4](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/4) PF2: Indexes on workspace members, role cached per request
1. [#5](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/5) D3: Clients join shared workspaces as Contributors by default *(needs decision)*
1. [#6](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/6) D4: Block types and photo storage switches in the portal
1. [#7](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/7) D5: Beta update channel and a clear update error
1. [#8](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/8) D1: Readme: separate brands need separate sites or Multisite

**1.0.0, phone first.** The phone experience right before 1.0.0 is final.

1. [#9](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/9) M1: Own app screen and one compact header on phones
1. [#10](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/10) UI3: Workspace home instead of a second folder list
1. [#11](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/11) UI9: Workspace card as a header with Call and Email
1. [#12](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/12) UI5: Sign-in card in the owner's brand
1. [#13](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/13) UI4: Portal menu in groups, Portal in the account menu
1. [#14](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/14) UI8: Workspace tiles say who it's from, not role names
1. [#15](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/15) UI14: Keep the + button inside the app
1. [#16](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/16) M4: Bottom tab bar on phones
1. [#17](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/17) M5: Install button out of the way after the first visit
1. [#18](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/18) PF1: Split the app bundle
1. [#19](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/19) PF5: Signed-in person and workspace list in the page

**1.1.0, two-way.** Clients hand things back; staff get their own card.

1. [#20](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/20) D2: Staff contact cards on the workspaces they manage *(needs decision)*
1. [#21](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/21) F3: Requested documents block
1. [#22](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/22) F4: Client to-dos with due dates
1. [#23](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/23) F7: Duplicate a workspace for the next client; invite from a list
1. [#24](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/24) PF3: Offline prefetch that scales for the owner
1. [#25](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/25) UI11: Shared workspaces: one row opens a workspace page
1. [#26](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/26) UI12: Clients page that scales past ten people
1. [#27](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/27) UI13: WordPress settings in tabs, with a health check

**1.2.0, come back.** Reasons for clients to return.

1. [#28](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/28) PF4: Light change check instead of polling whole notes
1. [#29](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/29) F2: What's new for clients
1. [#30](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/30) F1: Save a workspace as a template
1. [#31](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/31) F5: Sign in with an email link
1. [#32](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/32) F6: Calendar subscription for Upcoming
1. [#33](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/33) F8: Owner sees when each client last opened a workspace *(needs decision)*
1. [#34](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/34) F9: Print or save a note as PDF

**Later.**

1. [#35](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/35) M3: Edit notes directly, without Edit Layout mode
1. [#36](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/36) D7: Opt-in phone notifications (web push) *(needs decision)*
1. [#37](https://gitlab.cielocloud.dev/lab/professional-notebook/-/issues/37) PF6: Own indexed table for note lookups and search

Not an issue: features may start in either plugin once D6 in section 8 is answered.

## 5. Branding layers

| Element | Set by | Shows |
| --- | --- | --- |
| App name, short name, icon | Notebook owner (portal) | Browser tab, installed app, login page, emails |
| App logo, accent colour, login welcome and background | Notebook owner | App bar, login page, invite emails, workspace list |
| "Provided by" footer (1.1.0) | Notebook owner | Workspace list and members' personal workspaces |
| Workspace name, logo, colour, cover | Workspace owner | That workspace's header and tile |
| Workspace contact card | Workspace owner (shared: from the business profile by default) | Top of that workspace's home |

## 6. Rules for every release

- Privacy: the owner sees only workspaces they belong to; the portal shows counts, never content. The privacy text says a site administrator can technically read the database.
- Marketing only via in-app announcements and to people who opted in.
- No analytics, tracking or outside services; email via `wp_mail`. Any new outside request goes in readme.txt **External services**.
- Everything works without payment; a paid tier would be a separate add-on plugin (WordPress.org rule).
- Never read, move or delete Family Notebook data (`famnb_`, `family-notebook`), including on uninstall.
- WordPress.org readiness: prefix `pronb_` on everything global, escape output, nonces/permission callbacks on every route, Plugin Check 0 errors.

## 7. Keeping up with Family Notebook

See CLAUDE.md, "Carrying changes over from Family Notebook". In short: shared features land in Family Notebook first; cherry-pick and rename here; security fixes go to both on the same day.

## 8. Decisions and open questions

### Decided

- **One notebook owner per site** (Quentin, 2026-12-09). A site has a single `pronb_owner` (`pronb_owner_user_id`) and one brand. A business that needs several brands or independent owners (for example a brokerage whose agents each want their own notebook) runs separate websites, each with its own branding and its own Professional Notebook instance. The portal, options and data model don't need to support several owners or brands on one site.
- **Teams use the one owner and the one brand** (Quentin, 2026-12-09). A business's team works under its notebook owner and the app branding the owner sets. Team members are added as Notebook Staff (`pronb_staff`): they create and manage shared workspaces and invite their own clients (`pronb_manage_workspaces`; the portal shows them Workspaces and Members only), but have no branding of their own; app and business branding stay the owner's.
- **Staff role in 1.0.0** (Quentin, 2026-12-09). Notebook Staff ships with the first owner-portal release, in step 1.0.0-a with the Owner and Member roles (moved from 1.2.0+), to separate the business's employees and owner from its clients and users.

- **Priorities** (Quentin, 2026-12-17): follow the review's recommended order (section 4, Plan from 1.0.0-beta.3); questions below wait for his answer, everything else goes ahead as recommended. One notebook owner per site stays (D1).
- **"Provided by" footer** (Quentin, 2026-12-11): shown by default; the owner decides in the portal whether members may hide it.

### Open questions (ask Quentin before building the affected part)

- **D3** Should clients join shared workspaces as Contributors (tick checklists and comment) instead of Viewers? Recommended: yes; the owner can still pick Viewer per invitation, and existing members keep their role.
- **D2** Staff have no branding of their own (decided 2026-12-09). May each staff member have a personal contact card (photo, phone, email) on the shared workspaces they manage, with app branding staying the owner's? Recommended: yes.
- **D7** Rule 6 allows no outside services. May phone notifications use web push (Apple's and Google's push servers), opt-in, off by default and listed under External services? Recommended: yes, after 1.2.0.
- **D6** Section 7 says shared features land in Family Notebook first. May a feature start in Professional Notebook and be ported back later? Recommended: yes.
- Should 1.0.0 wait for the phone-first milestone (one more beta), or ship after 1.0.0-beta.3 with phone first as 1.1.0? Recommended: wait.
- **F8** May the portal show when each client last opened each shared workspace (recorded once a day, in the privacy export and text)? Recommended: yes.
- Can members invite anyone into their own workspaces, or can the owner limit or turn that off?
- Release 0.1.0 as a tag, or go straight to 1.0.0 / 1.0.0-beta.1?
- Final name and WordPress.org slug (`professional-notebook` to be checked).
- Plugin URI site (`professional-notebook.cielocloud.org` not live yet), product icon and banner.
- Is a paid tier planned?
