# Professional Notebook roadmap

Professional Notebook is a branded, private notebook that a business hosts on its own WordPress site for its clients. A developer installs it; the business (the **notebook owner**) runs it from an owner portal inside the app, never WordPress admin. The owner shares view-only workspaces with clients, and each client can create fully branded workspaces of their own, which keeps them coming back to the owner's site.

It started as a fork of [Family Notebook](https://github.com/qrussell/family-notebook) 1.2.6. Family Notebook stays a simple notebook for family and friends. Features that suit both are built in Family Notebook first and carried across (see [Keeping up with Family Notebook](#keeping-up-with-family-notebook)).

Full design plan: [Professional Notebook: product scope and design plan](https://claude.ai/artifact/EKvE8htpZvPLNmpvDvtaZi). Last updated 2026-12-09.

## Releases

| Version | Theme | What it adds | Ships when |
| --- | --- | --- | --- |
| **0.1.0** | Fork and rename | Family Notebook 1.2.6 under its own names (`pronb_` prefix, `professional-notebook` slug, REST namespace and shortcode), able to run beside Family Notebook on one site. Done on `main`; not released. | Both plugins pass the side-by-side test on one site |
| **1.0.0** | Owner portal | Notebook Owner and Member roles; owner setup wizard; app branding (name, short name, icon, logo, accent colour, login page); business profile and contact card; shared workspaces from templates, view only for clients; member invites by email, link or QR code; members create their own workspaces with their own name, logo, colour, cover and contact card; owner and members kept out of WordPress admin | A new owner goes from the developer's email to an invited client in under 15 minutes, without opening WordPress admin |
| **1.1.0** | Stay in touch | Announcements on members' home screens (audience, schedule, expiry); marketing consent box at sign-up and in settings, with CSV export and a `pronb_marketing_consent` action; "Provided by" footer in members' own workspaces; Real estate template pack (Buying a home, Selling a home, Recommended pros); usage counts in the portal (no content) | Every marketing email has a working unsubscribe; consent is stored with date and wording |
| **1.2.0+** | Catch up with Family Notebook | Family Notebook 1.3 to 1.6 features as they ship: block registry, Links and Contacts blocks, search, text formats and templates, comments and email alerts, private photos and files; plus property cards (Collections) and a Staff role | Each carried feature passes Family Notebook's own tests here |

Fixes between feature releases ship as patch versions (1.0.1, 1.0.2). Version numbers are independent of Family Notebook's.

## Roles

| Role | Who | Can do |
| --- | --- | --- |
| Developer | Whoever built the site (WordPress Administrator) | Install and update the plugin, create the notebook owner, set technical limits, reset owner access |
| Notebook owner | The business or professional | Everything in the owner portal: branding, business profile, shared workspaces, members, announcements, consent list |
| Staff (1.2.0+) | An assistant at the business | Manage shared workspaces and members |
| Member | A client the owner invited | View the shared workspaces they were invited to; create and run their own workspaces |

Inside a workspace the roles are Workspace owner, Editor, Contributor (comment and tick checklists) and Viewer. A member is a Viewer in the owner's shared workspaces and the Workspace owner of their own.

## Rules that hold in every release

- The notebook owner sees only workspaces they belong to; members' own workspaces are private from the owner. The portal shows counts, never content.
- Marketing reaches people only through in-app announcements and emails to those who opted in.
- No analytics, tracking or outside services in the plugin; email goes through the site's own `wp_mail`.
- Everything in the plugin works without payment. A paid tier, if any, is a separate add-on plugin (WordPress.org rule).
- Never read, move or delete Family Notebook data (`famnb_` names), including on uninstall.

## Keeping up with Family Notebook

- The file layout matches Family Notebook's, so its commits cherry-pick with few conflicts: `git remote add family https://gitlab.cielocloud.dev/lab/family-notebook.git`, fetch, cherry-pick, then rename `famnb` / `family-notebook` in the picked change.
- Shared features land in Family Notebook first. Professional-only features (portal, roles, business profile, marketing) live only here.
- Security fixes go to both plugins on the same day, each as its own patch release.

## Open questions

- One notebook owner per site for 1.0.0 (assumed), or several owners per site (a brokerage with many agents)?
- Clients as Viewers or Contributors in shared workspaces by default?
- Can a member hide the "Provided by" footer in their own workspaces?
- Can members invite anyone into their own workspaces, or can the owner limit that?
- Final name and WordPress.org slug (`professional-notebook` still to be checked).
- Plugin URI: `https://professional-notebook.cielocloud.org/` is set but not live yet.
- Is a paid tier planned?
