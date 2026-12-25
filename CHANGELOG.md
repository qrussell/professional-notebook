# Changelog

All notable changes to Professional Notebook are listed here, newest first. Version numbers follow `MAJOR.MINOR.PATCH`. Download any release from the [Releases page](https://github.com/qrussell/professional-notebook/releases).

Professional Notebook started as a fork of [Family Notebook](https://github.com/qrussell/family-notebook) 1.2.6. Changes before 0.1.0 are in Family Notebook's changelog.

## 1.1.0 (2026-12-24)

Clients can now hand things back: the documents you ask for and the to-dos you give them. The owner can see what happens in shared workspaces, and clients can take their data with them. This version has everything from 1.1.0-beta.1 and beta.2, plus the shared Cielo Cloud license code.

### New

- **Requested documents.** A new block lists the documents you need from clients. They upload each one right there, from a phone too, and you see what is still missing. In a workspace with several clients, each client sees only their own files.
- **To-dos with a person and a due date.** Checklist items can be given to someone and get a due date. They show in Upcoming and in reminder emails.
- **Activity log.** The portal's Activity page shows who changed what in shared workspaces, and when. Filter it, download it as a CSV file, and choose how long it is kept.
- **Clients page.** The portal's Members page is now called Clients. It has search, filters and a panel with everything about one person. Its settings moved to the new Client settings page.
- **A page for each shared workspace.** One tap on a workspace in the portal opens its people, invitations, profile and contact card in one place.
- **Duplicate a workspace** for the next client, with its folders, notes, templates, photos and look.
- **Invite from a list.** Paste a list of emails or choose a CSV file, and see what happened to each address.
- **Staff contact cards.** Clients in a staff member's shared workspaces see that person's name, photo, phone and email instead of the business card.
- **Hand over a workspace** from one staff member to another, for example when someone leaves.
- **Clean up archived workspaces.** Optionally, archived shared workspaces move to the trash after 6, 12, 24 or 36 months. The owner gets an email 30 days before.
- **Clients look after their own data.** From the Account sheet, clients can download everything they put in the notebook, or delete their account after confirming from an email link.
- **Forgot your password? Reset it in the notebook.** The reset form and its email carry your brand, and a new password signs you in. The Account sheet can also sign you out on other devices.
- **WordPress settings in tabs, with a health check.** The Overview tab checks the notebook page, the owner, email, scheduled jobs, two-factor sign-in and whether the app can be installed and used offline.
- **The shared Cielo Cloud license code.** Licenses and updates now run on the same code as Cielo Cloud's other plugins. An active license stays active, and there is nothing to do. The License box can now move a license to this site or use a site as a test copy for 14 days.

### Privacy

- **A system report with the update check.** To help reproduce problems, the update check now also sends the WordPress and PHP versions, server details, theme and list of active plugins to Cielo Cloud. Nothing about users, clients or notes is sent. Tick **Send only the minimum** in the License box to send only whether the plugin is active and licensed and the WordPress and PHP versions. Cielo Cloud is also told when the plugin is turned off or deleted.

### Fixes

- **Updates no longer stop with "The license server did not answer".** When the license server can't be reached, the plugin uses the last update the server allowed for this site and downloads it from GitHub, still checking the file's checksum.
- **A lighter offline copy.** Each workspace downloads in one request instead of one per note. Devices of the owner and staff keep the 10 workspaces opened last. Clients keep all of theirs.
- **Easier to read and use with assistive technology.** Text contrast meets WCAG AA, checkboxes have labels, and page tabs are announced correctly. Every main screen is checked automatically against WCAG 2.1 AA.
- **American spelling throughout.** The app, the templates and the readme now say "color", "license" and "neighborhood". Nothing you have saved changes.

### Security

- **Every update must have a checksum.** A download without a published checksum is refused.

### Under the hood

- **Data version 6** adds a table for the activity log and removes one leftover setting. The database updates by itself on the first page load.

### Upgrading

- Install over 1.0.0, any 1.1.0 beta or any earlier version.
- If a one-click update from 1.0.0 stops with "The license server did not answer", download the zip from the [Releases page](https://github.com/qrussell/professional-notebook/releases) and upload it once (Plugins > Add New > Upload Plugin). One-click updates work from this version on.

## 1.1.0-beta.2 (2026-12-23)

Clients can now hand things back: the documents you ask for and the to-dos you give them. For the business, running many clients gets easier, with a page for each shared workspace and a Clients page made for long lists.

### New

- **Requested documents.** A new block lists the documents you need from clients. They upload each one right there, from a phone too, and you see what is still missing. In a workspace with several clients, each client sees only their own files.
- **To-dos with a person and a due date.** Checklist items can be given to someone and get a due date. They show in Upcoming and in reminder emails. An item with a name on it reminds only that person.
- **Duplicate a workspace.** Copy a shared workspace for the next client, with its folders, notes, templates, photos and look. The copy starts with boxes unticked and without the people, unless you choose otherwise.
- **Invite from a list.** Paste a list of emails or choose a CSV file, and see what happened to each address.
- **A page for each shared workspace.** One tap on a workspace in the portal opens its people, invitations, profile and contact card in one place.
- **Clients page.** The portal's Members page is now called Clients. It has search, filters and pages of 25, and a panel with everything about one person. Its settings moved to the new Client settings page.
- **WordPress settings in tabs, with a health check.** The Overview tab checks the notebook page, the owner, email, scheduled jobs, two-factor sign-in and whether the app can be installed and used offline. A button sends you a test email.

### Fixes

- **Updates no longer stop with "The license server did not answer".** When the license server can't be reached, the plugin uses the last update the server allowed for this site and downloads it from GitHub, still checking the file's checksum. Before, a website that runs the license server itself could never update with one click, because WordPress puts the site in maintenance mode during an update. A license that has ended or was turned off still gets no updates.
- **A lighter offline copy.** Each workspace now downloads in one request instead of one per note. Devices of the owner and staff keep the 10 workspaces opened last. Clients keep all of theirs.
- **The activity log no longer counts offline downloads as opened notes.**
- **A server error during an offline download no longer removes the copy already on the device.**

### Upgrading

- Install the zip over 1.1.0-beta.1 or any earlier version.
- If the site also runs the license server, install this version by uploading the zip (Plugins > Add New > Upload Plugin). One-click updates work from this version on.
- This is a beta: try it on a test site first.

## 1.1.0-beta.1 (2026-12-23)

A first look at 1.1.0. The owner can see what happens in shared workspaces, clients can take their data with them, staff get their own contact cards, and resetting a password stays inside the notebook.

### New

- **Activity log.** The portal's new Activity page shows who changed what in shared workspaces, and when. Filter it by workspace, person or kind of change, download it as a CSV file, and choose how long it is kept.
- **Clients look after their own data.** From the Account sheet, clients can download everything they put in the notebook, or delete their account after confirming from an email link. Their workspaces that others still use pass to the next member.
- **Staff contact cards.** Each staff member can set their own name, job title, photo, phone and email, and clients in their shared workspaces see that card instead of the business card. Staff can now upload images.
- **Hand over a workspace.** The owner can pass a shared workspace from one staff member to another, for example when someone leaves.
- **Clean up archived workspaces.** Optionally, archived shared workspaces move to the trash after 6, 12, 24 or 36 months. The owner gets an email 30 days before.
- **Forgot your password? Reset it in the notebook.** The sign-in card's link opens a reset form on the notebook page, the email carries your brand, and a new password signs you in.
- **Sign out on other devices** from the Account sheet.

### Fixes

- **Easier to read and use with assistive technology.** Text contrast meets WCAG AA, including the default accent colour, which is now a slightly darker blue. Checkboxes have labels, and page tabs are announced correctly. Every main screen is now checked automatically against WCAG 2.1 AA.

### Under the hood

- **Data version 5** adds a table for the activity log.

### Upgrading

- Install the zip over 1.0.0 or any earlier version. The database updates by itself on the first page load.
- This is a beta: try it on a test site first.

## 1.0.0 (2026-12-23)

The first full release of Professional Notebook: a branded, private notebook that a business runs on its own website for its clients. It has the same features and fixes as 1.0.0-rc.3. The list below covers everything new since 0.1.0; the sections for the betas and release candidates have the details.

### New

- **An owner portal inside the app.** The business owner sets up and runs the notebook without WordPress admin: a setup wizard, branding, business profile, shared workspaces, members, email texts, announcements, and which blocks and uploads people may use.
- **Roles for a business and its clients.** A notebook owner, staff who run their own shared workspaces, and clients. Clients join shared workspaces as Contributors by default: they can tick checklists and comment. Everyone can also create workspaces of their own.
- **Invitations.** Invite people by email, or with an invite link and QR code. People without an account sign up from the invitation, even when site registration is closed.
- **An app for phones and computers.** Install the notebook from the Account sheet. The installed app shows only the notebook, in your brand's colours, without the website around it. Phones have a tab bar, and notebooks can work offline when the administrator turns that on.
- **More to put in a note.** Links, Contacts, Dates, Table, Board, Meal Plan, and private Photos and Files, besides text, checklists, chore charts and recipes. Start from a template for a workspace, a note or a page.
- **Work together.** Comments with @mentions, email alerts and reminders that each person chooses, search across a workspace, and a list of upcoming dates.
- **Nothing lost by mistake.** Deleted notes and workspaces wait in a trash for 30 days, notes keep their last 20 versions, and backups can carry photos, files and settings. Deleting the plugin keeps the notebook unless you choose otherwise.
- **Stay in touch, with consent.** Clients can opt in to news by email, and the owner can download the list of those who did.
- **Its own page on your site.** One click creates the notebook page. Show it as a full-width app screen or inside your theme.

### Security

- **Access follows the role.** Staff and owners who change role, and deleted accounts, lose their access to shared workspaces. Archived shared workspaces are read only for clients.
- **Clients' details stay private.** In a shared workspace, clients see only the names of the business's people and themselves, never other clients or anyone's email address.
- **Private files are checked every time** they are opened, and uploads are checked by content.
- **Sign-in protection plugins work** on the notebook's own sign-in card, and invitations and clients' own workspaces have limits against misuse.

### Privacy

- **Personal data export and erase.** WordPress's own privacy tools cover profiles, workspace memberships and marketing consent.

### Under the hood

- **Tested** on WordPress 6.2 to 7.2 and PHP 7.4 to 8.4, under the Divi 4 and Divi 5 themes, and beside Family Notebook.
- **One license everywhere: GPLv2 or later.** The LICENSE file said MIT, while the plugin and its readme said GPLv2 or later. The file now has the GPL text.
- **Updates come from Cielo Cloud's license server.** Licenses claimed through December 31, 2027 are free, with lifetime updates. Get one in the **License** box on the settings page.

### Upgrading

- From 0.1.0, a beta or a release candidate: install the zip over the version you have. Your workspaces, notes and settings stay, and the database updates by itself on the first page load.
- If an app installed from an older version opens the website instead of the notebook, remove it from the phone and install it again.

## 1.0.0-rc.3 (2026-12-23)

The third release candidate of 1.0.0. Installing the app is clearer: you see that it is still going, and when it is done. Like the earlier previews, it is published on GitLab and GitHub only. Install it from the zip.

### New

- **See how the install is going.** After you accept the install, the notebook says that the app is being installed, and then that it is ready. On Android this can take a minute or two, and you can keep using the notebook meanwhile. If it takes longer than three minutes, the message says where to look.

### Fixes

- **Install is offered on computers too.** The Account sheet always has **Install the app**. When the browser has no install prompt, it shows the steps for your browser.
- **The installed app says that it is installed.** Its Account sheet had no Install button and no explanation. It now says that you are using the installed app and, on Android, how to put its icon back on the home screen.

### Upgrading

- Install this release candidate from its zip, as before. Nothing else to do.

## 1.0.0-rc.2 (2026-12-22)

The second release candidate of 1.0.0. The installed app now looks and works like a mobile app, without your website around it. Like the earlier previews, it is published on GitLab and GitHub only. Install it from the zip.

### New

- **An app look for the installed app.** One top bar in your brand colour, a phone status bar that matches it (or the colour of the open workspace), a full-screen sign-in card, and no WordPress toolbar for administrators.

### Fixes

- **The installed app shows only the notebook.** It opened the website's front page when App Login URL was empty, and kept the theme's header and footer when the notebook is shown inside the theme. It now always opens the notebook page on its own screen. In a browser, the page keeps the layout you chose.
- **Install is always offered on Android.** The button was missing until a workspace had been opened. When the browser has no install prompt, the button shows the steps to install from the browser's menu.
- **Links in emails reach the notebook.** When App Login URL is empty or is the website's front page, invitations and emails now link to the notebook page.
- **The offline copy opens in the browser and in the installed app,** whichever of the two stored it.

### Upgrading

- Install this release candidate from its zip, as before.
- If your installed app opens the website instead of the notebook, remove it from the phone and install it again. Other installed apps pick up the new look by themselves.

## 1.0.0-rc.1 (2026-12-22)

The first release candidate of 1.0.0. It has the same features and fixes as 1.0.0-beta.7: everything planned for 1.0.0 is in, and this build is the one to try before the final 1.0.0. Like the betas, it is published on GitLab and GitHub only. Install it from the zip: sites on a beta are not offered release candidates automatically.

### What 1.0.0 brings since 0.1.0

- **An owner portal** with a setup wizard, branding, business profile, shared workspaces, members, invitations, email texts, announcements, and the new **Blocks and storage** page.
- **Roles for a business:** a notebook owner, staff, and clients who join shared workspaces as Contributors by default.
- **Safety nets:** trash and note history, full backups, Site Health checks, and uninstall that keeps your data unless you ask for it to be deleted.
- **Security fixes** from the December review: access is removed when an owner or staff member changes, clients no longer see other people's email addresses, archived workspaces are read-only, and sign-in works with CAPTCHA and login-limit plugins.

### Upgrading

- Install this release candidate from its zip, as before. Nothing else to do.

## 1.0.0-beta.7 (2026-12-22)

The seventh beta of 1.0.0: the last items before the release candidate. Clients join as Contributors, the owner chooses blocks and photo storage in the portal, and the notebook checks access faster. Like the earlier betas, it is published on GitLab and GitHub only. Install it from the zip: sites on a beta are not offered later betas automatically.

### New

- **Clients join shared workspaces as Contributors.** Invitations and invite links to shared workspaces now let clients tick checklists and comment, which gives them a reason to come back. You can still pick Viewer for each invitation, people's own workspaces still start with Viewer, and existing members keep their role.
- **Blocks and storage in the portal.** A new **Blocks and storage** page under Settings in the portal lets the notebook owner choose which blocks people can add and turn photo and file uploads on or off, without going to WordPress admin. Changes show at once. Limits your developer set in WordPress admin stay as they are.

### Fixes

- **View details shows the right version.** On the Plugins screen, View details now describes the version you are offered, a beta too, and works while only betas have been published.

### Under the hood

- **Faster access checks.** The notebook remembers each person's role during a page load and the member list has proper indexes, so large notebooks open and save faster. The update removes any duplicate member rows older versions left behind (the stronger role is kept).

### Upgrading

- Install this beta from its zip, as before. The database update runs on the first page load after the update.

## 1.0.0-beta.6 (2026-12-22)

The sixth beta of 1.0.0: nothing is lost by mistake any more. Deleted notes and workspaces go to a trash, notes keep their history, backups carry everything, and the plugin can be translated. Like the earlier betas, it is published on GitLab and GitHub only. Install it from the zip: sites on a beta are not offered later betas automatically.

### New

- **Trash for notes and workspaces.** Deleting a note or a whole workspace moves it to the trash for 30 days. Restore it from **Trash** in the workspace menu, or from **Recently deleted** on the workspace list. After 30 days it is deleted for good, or sooner with **Delete forever**.
- **Note history.** Every note keeps its last 20 versions. Open **Note history** from the workspace menu while a note is open (or **History** on a note in the list), preview an older version and restore it. Restoring keeps the current version in the history too.
- **Full backups.** A workspace backup now keeps whether the workspace is shared, its logo, cover and contact card, comments, and, if you tick them, its photos and files and the notebook's settings. Restoring a shared workspace gives it back to the notebook owner.
- **Site Health checks.** Tools > Site Health warns when the site can't send email (invitations would not arrive), when the plugin's daily jobs are late, and suggests two-factor sign-in for the owner and staff.
- **Ready for translation.** The plugin ships a translation template (`languages/professional-notebook.pot`) and loads translations from `wp-content/languages/plugins` or from its own `languages` folder.

### Fixes

- **Multisite networks.** The plugin can't be network-activated any more (each site is its own business and needs its own activation). Deleting it removes its data on every site of the network where you asked for that.

### Upgrading

- Install this beta from its zip, as before. Nothing to do: the trash and note history start with the next note you change or delete.

## 1.0.0-beta.5 (2026-12-22)

The fifth beta of 1.0.0: hardening. Sign-in protection plugins work on the app's sign-in card, clients' own workspaces have limits, deleting the plugin no longer deletes the notebook, and a few quieter security fixes. Like the earlier betas, it is published on GitLab and GitHub only.

### New

- **CAPTCHA and sign-in protection plugins work on the app's sign-in card.** Plugins such as Simple Cloudflare Turnstile, Advanced Google reCAPTCHA and limit-login plugins now add their box and checks to the notebook's own sign-in card, not only to wp-login.php. A wrong password brings people back to the card with a message.
- **Limits for clients' own workspaces.** On the portal Members page the owner can set how many workspaces each client may create (10), how many invitations they may send a day (50), how much storage their workspaces may use (1 GB), or turn their invitations off. The business's own staff are never limited.
- **Works behind Cloudflare and other proxies.** A new setting tells the plugin which visitor address to trust, so sign-in and invitation limits count each person, not the proxy.
- **Deleting the plugin keeps the notebook.** Deleting Professional Notebook from the Plugins screen now keeps every workspace, note and file, so a reinstall loses nothing. To remove everything, tick **Delete all notebook data too** in Settings first.

### Security

- **The notebook can't be shown inside another site's frame.** The app page refuses to be embedded by other websites (clickjacking).
- **Private files are checked every time.** Photos and files are no longer kept in the browser's cache for 7 days, so someone removed from a workspace can't keep opening them.
- **Invitations that could not be emailed say so.** When the site can't send email, the invitation shows its link to copy and send yourself, instead of looking sent.
- **Only the invited person can accept an invitation to a shared workspace.** A forwarded invitation no longer lets someone else join.
- **Invitation emails for clients' own workspaces have a fixed subject**, so they can't be used to send spam in the business's name.

### Under the hood

- **New address for the plugin's site:** https://pro-notebook.cielocloud.org/ . The plugin's links and the **Get a key** link in the License box point there.

### Upgrading

- Install this beta from its zip, as before. Client limits start on with the values above: check them on the portal Members page.
- If the site is behind Cloudflare or another proxy, choose it under Settings > Professional Notebook > Visitor address.

## 1.0.0-beta.4 (2026-12-21)

The fourth beta of 1.0.0: built for phones first, faster to open, and safer when people's roles change. Like the earlier betas, it is published on GitLab and GitHub only. Install it from the zip: sites on a beta are not offered later betas automatically.

### New

- **A tab bar on phones.** Inside a workspace, phones show Home, Search, Upcoming and Account at the bottom of the screen. It hides while you type. Laptops are unchanged.
- **Workspace tiles say who each one is from.** Clients see "From" and the business name. The owner and Managers see how many clients and waiting invitations each shared workspace has. Every tile shows when it was last updated, and owners and staff get a "New shared workspace" tile.
- **A card header for shared workspaces.** A cover picture or a band in the workspace colour, the logo, and the contact person with large Call, Email and Website buttons.
- **Install the app once, then find it in Account.** The Install button shows in the header on the first visit only (on iPhone and iPad it explains Add to Home Screen), then stays in the Account sheet.
- **Remove a staff member and hand over their workspaces.** On the portal Members page, the owner can remove a staff member and choose another staff member to take over the shared workspaces they ran.
- **Keep the previous owner as staff.** When you change the notebook owner in WordPress, a new box lets the previous owner stay on as staff. Otherwise they leave every shared workspace.

### Security

- **People keep only the access their role allows.** Staff who lose their staff role, and a previous notebook owner, no longer keep owner or Manager rights in the business's shared workspaces. Accounts that are deleted leave every workspace, their open invitations are cancelled, and their own workspaces go to the next member.
- **Archived shared workspaces are read only.** Clients can still open and read them, but can't tick, comment or change anything until the workspace is unarchived.
- **Clients no longer see other people's email addresses.** In a shared workspace, clients see only the names of the business's people and themselves, and only owners and Managers see email addresses. @mentions follow the same rule.
- **Staff can only change access for people they already work with.** The portal no longer lets staff add an account that isn't in their workspaces.

### Fixes

- **The app loads on WordPress 6.2 to 6.5.** On these versions the notebook page showed nothing. It now works on every supported version.
- **The + button stays inside the app** when a theme shows the app in a narrow column, and sits above the tab bar on phones.
- **No zooming into forms on iPhone.** Fields on phones use 16 px text.
- **Updates keep working after a license ends.** A license that has ended now gets the same updates as a site without one, instead of none.

### Under the hood

- **Faster first screen.** The app file is less than half its old size (54 KB instead of 111 KB compressed). The note editor, portal and some blocks load when needed, and the first screen draws with no extra request to the server. Offline mode keeps every part, so notes still open offline.
- **The license server decides where updates come from.** The License box follows the store's current offers, and copied or moved sites get **Move the license here** or **This is a staging copy**.

### Upgrading

- Install this beta from its zip, as before. On the first page load after the update, the plugin removes leftover access from staff and previous owners who no longer have that role.
- **Free licenses are open now**, not from January 1, 2027. Licenses claimed through December 31, 2027 are free, with lifetime updates.

## 1.0.0-beta.3 (2026-12-18)

The third beta of 1.0.0: the notebook gets its own app screen, a simpler workspace bar and home, and updates now come with a license from Cielo Cloud. Like the earlier betas, it is published on GitLab and GitHub only. Install it from the zip: sites on a beta are not offered later betas automatically.

### New

- **Its own app screen.** The notebook page can now show as a full-width app screen with a small link back to the site, so the theme and page-builder content no longer get in the way. Choose **App screen** (recommended) or **Inside my theme** under Settings > Notebook page. Sites that already have a notebook page stay inside their theme until you switch.
- **One workspace bar and a workspace home.** A workspace switcher replaces the Switch Workspace and Workspaces buttons. Search, Coming up and Manage Access are icons in the bar. Each workspace opens on a home that shows the next dates and the recently changed notes.
- **Owner portal menu by topic.** On a laptop the portal has a side menu grouped into Clients, Your brand and Settings, and on a phone a menu button. The portal is one tap away from the workspace menu and the Account sheet.
- **Branded sign-in card.** The sign-in card shows the business logo, app name, welcome text, accent colour and background image, with a "Provided by" line giving the business name, phone and email.
- **The setup checklist ticks itself.** Portal Home ticks every setup step that is already done, wherever it was done, shows how many are left, and hides once all are done. The setup wizard now starts at step 2 right after the owner chooses a password.
- **License for updates.** A new **License** box on the Professional Notebook settings page. **Get license** sends the email you enter and this site's address to Cielo Cloud's license server at https://cielocloud.org/. Once you click the link in the email, the license turns on by itself, with no key to copy. You can also type a key you already have. One license works on one site at a time: to move it, deactivate it on the old site first. The plugin works the same without a license; only updates need one. Free licenses claimed during 2027 include lifetime updates, meaning for as long as Cielo Cloud offers them. Cielo Cloud may stop support or updates at its sole discretion, after giving at least one year's notice. Found a problem? Anyone can report it at https://github.com/qrussell/professional-notebook/issues.

### Fixes

- **Checklist categories keep their order.** Checklists and chore charts show categories in the order they were written, instead of A to Z. Edit Layout has a **Category order** list to move them.

### Under the hood

- **Updates come from Cielo Cloud's license server, not GitHub.** The plugin accepts only answers signed with Cielo Cloud's key, and installs an update only when the zip matches the checksum the server gives. Nothing is sent while no license is saved. GitHub still provides the release notes in View details. All of this is listed in readme.txt under External services.

### Upgrading

- Install this beta from its zip, as before. From this version on, new versions arrive through the license server, and only for full releases (not betas).
- Free licenses can be claimed from January 1, 2027.

## 1.0.0-beta.2 (2026-12-13)

The second beta of 1.0.0: easier to put on a page, and tidier lists under any theme. Like beta.1, it is published on GitLab and GitHub only. Install it from the zip: sites on a beta are not offered later betas automatically.

### New

- **Create the notebook page in one click.** A new **Notebook page** box at the top of the Professional Notebook settings page shows which page shows the notebook. When there is none, **Create the notebook page** publishes one with the `[professional_notebook_app]` shortcode and saves its address as App Login URL. If App Login URL points somewhere else, **Use this page as App Login URL** fixes it. The Plugins screen reminds administrators until a page shows the notebook.

### Fixes

- **Lists look the same in every theme.** Themes such as Divi style every list on a page, which put stray bullets on the folder list and gave lists in Text blocks a different indent and extra space. The app's own lists now ignore theme list styles, and lists in Text blocks set their own indent, bullets and spacing.
- **No more lone bullets.** Empty bullet points are hidden from people who can only read a note, and the Real estate template's Nice to have and Deal-breakers lists start with suggested items instead of empty bullets.
- **App bar in narrow page layouts.** When a theme's content column is narrow, the breadcrumb in the app bar now hides instead of squeezing into overlapping letters.

## 1.0.0-beta.1 (2026-12-11)

The first beta of Professional Notebook 1.0.0: a branded client notebook that a business runs from its own website, with an owner portal inside the app. This beta is for testing on a staging or trial site before 1.0.0. It is published on GitLab and GitHub only, not on WordPress.org, and sites on it are not offered later betas automatically: install each beta's zip by hand. Sites on the beta are offered 1.0.0 when it comes out.

### New

- **Notebook owner, set up from WordPress admin.** The developer enters the business owner's name and email in the new **Notebook owner** box at the top of the settings page. The owner gets a "Set up your notebook" email with a link that works once and expires in 7 days, chooses a password and lands in the app. Resend or copy the link from the same box. Administrator accounts can't be made the owner.
- **Owner portal inside the app.** The owner (and administrators) run the notebook from the app, never from WordPress admin: a six-step setup wizard, **Branding** (app name, icon, logo, accent colour, sign-in page welcome and background), **Business profile** (the contact card clients see), **Email** (invitation texts with a phone preview and a test send), **Shared workspaces** (create from a template pack, rename, logo, colour, cover, contact, archive) and **Members** (invitations, Viewer or Contributor per workspace, remove from the notebook).
- **Roles for the business and its clients.** Three site roles: Notebook Owner, Notebook Staff (employees who create and run their own shared workspaces under the owner's branding) and Notebook Member (clients). Inside a workspace: Workspace owner, Manager, Editor, the new Contributor (ticks checklists and chore charts, comments, no other edits) and Viewer. Notebook-only users are sent from wp-admin to the app.
- **Shared and personal workspaces.** Workspaces the owner or staff share with clients are view-only for clients by default. Every client can still create workspaces of their own and invite anyone, as in Family Notebook.
- **Email invitations.** Invitations are single use, expire after 14 days and can be resent or cancelled. People without an account sign up from the invitation, even when site registration is closed. The owner chooses whether existing accounts get an accept link (the default) or are added at once.
- **Invite links with a QR code.** A workspace can have an invite link (off by default) that joins people as Viewer, Contributor or Editor. Turning it on or resetting it makes a new code, and nobody joins without tapping Join.
- **Announcements.** The owner posts announcements to all clients or chosen shared workspaces, with optional start and end dates and a link. Clients can dismiss them.
- **Marketing consent.** An unticked "news by email" box on the sign-up form and in each person's Account sheet. The owner sets the wording, sees who opted in and downloads the opt-in list as CSV. Every change is kept with its date and wording.
- **Template packs.** New shared workspaces can start from a Real estate or Household template, or blank. The template gallery has a Clients pack of note and page templates first.
- **"Provided by" line.** A line with the business name at the foot of the app. The owner can let members hide it.
- **More blocks.** Links (with browser bookmark import), Contacts, Dates (with an Upcoming list), Table, Board, Meal Plan, and private Photos and Files stored in a protected uploads folder with storage limits. Administrators can turn block types and file storage off in Settings.
- **Collaboration.** Comments with @mentions on notes (the owner decides whether Viewers in shared workspaces may comment), and email alerts for mentions, comments, reminders and a weekly summary, each chosen by the person.
- **Writing and finding.** Search across a workspace, text formats (callouts, collapsible sections, code, dividers, links to notes, date chips), text templates from the `/` menu, a template gallery with page templates, a workspace card with a logo, about text and pinned notes, and a first-run wizard for new members.

### Fixes

- **Two editors at once.** Merging two people's changes to the same note no longer reorders its pages and blocks.
- **Viewers and checkboxes.** Viewers can no longer tick boxes that were never saved.
- **Opt-in CSV on WordPress 6.2.** The download no longer fails with "headers already sent".
- **Uninstall on SQLite.** Uninstalling now removes all of the plugin's post meta on sites that use the SQLite database integration.

### Security

- **Private by default.** Every new route checks the person's site and workspace role. Clients in a shared workspace see only the business side of its members, never other clients. Uploaded images must be the person's own, and uploaded files are checked by content (PHP, fake images and SVG are refused) and served only to workspace members.

### Privacy

- **Personal data export and erase.** WordPress's Export Personal Data and Erase Personal Data tools now cover profiles, workspace memberships, marketing consent, last seen and "Provided by" choices.

### Under the hood

- **Data version 2.** New workspace columns (kind, logo, cover, contact, archived, created date) and an invitations table, added on activation or on the first request after an update. The app name and icon move into the new branding option.
- **Tested** on WordPress 6.2 to 7.2 and PHP 7.4 to 8.4, beside Family Notebook, and under the Divi 4 and Divi 5 themes.

## 0.1.0 (unreleased)

The starting point: Family Notebook 1.2.6 under its own name.

### New

- **Professional Notebook.** Everything Family Notebook 1.2.6 does (workspaces, folders, notes with pages, text, checklists, chore charts, recipes, templates, offline use, installable app, app name and icon) under the Professional Notebook name.

### Under the hood

- **Runs beside Family Notebook.** Its own prefix (`pronb_`), text domain, REST namespace (`professional-notebook/v1`), database tables, post types, options, shortcode (`[professional_notebook_app]`), service worker and offline storage, and `pn-` CSS classes and variables, so both plugins can be active on the same site without sharing data.
- **No Family Notebook data migration.** The code that moved data from Family Notebook's pre-1.2 `fn_` names is gone, so Professional Notebook never touches Family Notebook data, including on uninstall.
- **Service worker scope.** The service worker is registered for the app page's path only, so it does not take over another app on the same site.
