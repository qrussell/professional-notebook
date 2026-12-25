=== Professional Notebook ===
Contributors: qrussell
Tags: client portal, notes, checklist, collaboration, workspace
Requires at least: 6.2
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 1.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A branded, private notebook a business hosts on its own website, where it shares workspaces with its clients.

== Description ==

Professional Notebook turns a business's WordPress site into a private notebook app for its clients. The business shares view-only workspaces with clients, and each client can create workspaces of their own. It runs inside a normal WordPress page, works on phones, tablets and computers, and can be installed on a home screen like a native app.

* **Owner portal inside the app.** The business owner runs the notebook without WordPress admin: a six-step setup wizard, branding (app name, icon, logo, color, sign-in page), business profile and contact card, invitation email texts, shared workspaces and members.
* **Shared and personal workspaces.** The owner and staff share workspaces with clients as Viewers or Contributors. Every client can also create workspaces of their own and invite anyone they like.
* **Roles for the business and its clients.** Notebook Owner, Notebook Staff and Notebook Member site roles, and Workspace owner, Manager, Editor, Contributor and Viewer inside each workspace.
* **Invitations by email or link.** Invitations are single use and expire after 14 days. New people sign up from the link, even with site registration closed.
* **Stay in touch.** Announcements for all clients or chosen workspaces, marketing consent with its history and an opt-in export, workspace template packs (Real estate, Household) and a "Provided by" line.
* **Notes that do a lot.** Pages, rich text, checklists, chore charts, recipes, links, contacts, dates with an Upcoming list, tables, boards, meal plans, private photos and files, comments with @mentions, email alerts, search and a template gallery.
* **Works offline and installs like an app** on phones, tablets and computers.

Professional Notebook started as a fork of Family Notebook and can run on the same site without sharing any data with it.

= Privacy =

Professional Notebook stores workspaces, notes and members in your WordPress database. It does not track visitors, show ads or send your notes or your clients' details to the plugin author. Every request requires a signed-in user, and a workspace's data is only returned to its members.

== External services ==

Professional Notebook connects to an outside website only when a workspace member uses **Import from URL** in a Recipe block.

* **What it does:** your WordPress server downloads the web page whose address the member typed, reads the recipe from the page's schema.org recipe data, and fills in the recipe block.
* **What is sent:** an ordinary web request for that address, from your server to the website the member chose. No information about your site's users or notes is sent.
* **When:** only when a member clicks **Import**. Nothing is fetched otherwise.
* **Terms and privacy:** the request goes to whichever recipe website the member chose, so that website's own terms of use and privacy policy apply.

Contacts blocks have a **Map** button for a contact's address. It is an ordinary link to Google Maps: nothing is sent until a person taps it, and then their own browser opens https://www.google.com/maps with that address in the search. Google Terms of Service: https://policies.google.com/terms. Google Privacy Policy: https://policies.google.com/privacy.

The plugin makes no other outside requests. Copies installed from the GitHub release zip, rather than from WordPress.org, also do the following:

* **Version details:** they load the latest release notes from https://github.com/qrussell/professional-notebook and this readme, its screenshots, banner and icon from raw.githubusercontent.com when an administrator opens View details. GitHub Terms of Service: https://docs.github.com/en/site-policy/github-terms/github-terms-of-service. GitHub Privacy Statement: https://docs.github.com/en/site-policy/github-general-privacy-statement.
* **License for updates:** Cielo Cloud's license server at https://cielocloud.org/ decides which new versions this site is offered and where they are downloaded from; downloading normally needs a license. Your server contacts it when an administrator clicks Get license (which sends the email for the license and this site's domain, and then asks every few seconds whether the email link was confirmed), activates, checks or deactivates a license, clicks Check for updates, or installs a template or add-on from the store; about twice a day with WordPress's update check; when the plugin is turned off or deleted; and when it is deleted together with its data, to free the license. It sends the license key and email when a license is saved, this site's domain, the plugin's slug (professional-notebook) and the installed version. With the update check it also sends a system report, so that Cielo Cloud can reproduce problems: whether the plugin is active and licensed, the WordPress and PHP versions, and, unless an administrator ticks "Send only the minimum" in the License box, the web server, database, memory limits, language, multisite, theme and parent theme, the version of the license code, and the other active plugins with their versions. When the license server says the new version is on GitHub (or another host it names), your server also fetches the release list from https://api.github.com/ and the zip from https://github.com/ (or that host) with a plain request that carries nothing about your site. Answers are accepted only when signed with Cielo Cloud's key, and a download is installed only when its checksum matches. Nothing about your site's users, clients or notes is sent. The plugin works the same without a license. Free licenses claimed now through the end of 2027 and paid licenses from 2028 include lifetime updates, meaning for as long as Cielo Cloud offers updates; Cielo Cloud may stop support or updates for Professional Notebook at its sole discretion, after giving license holders at least one year's notice. Cielo Cloud terms and privacy: https://cielocloud.org/. GitHub Terms of Service: https://docs.github.com/en/site-policy/github-terms/github-terms-of-service. GitHub Privacy Statement: https://docs.github.com/en/site-policy/github-general-privacy-statement.

== Source code ==

The app's JavaScript in the `build/` folder is compiled from the React source in `src/`, which is public at [github.com/qrussell/professional-notebook](https://github.com/qrussell/professional-notebook). To build it yourself: `npm install`, then `npm run build`.

== Installation ==

1. In WordPress, go to **Plugins > Add New**, search for "Professional Notebook", then click **Install Now** and **Activate**.
2. Go to **Professional Notebook** in the admin menu and click **Create the notebook page**. This publishes a page with the `[professional_notebook_app]` shortcode and saves its address as **App Login URL**. (To use a page of your own instead, add the shortcode to it, publish it and paste its address into **App Login URL**.)
3. In the **Notebook owner** box on the same page, enter the business owner's name and email and click **Save owner and send setup link**. They get a "Set up your notebook" email, choose a password and finish setting up in the app.
4. Make sure your site can send email: invitations, alerts and the owner's setup link are sent by email. Invited people can sign up from their invitation even when site registration is closed.

Deleting the plugin keeps the notebook's data (workspaces, notes, photos, files, settings and roles), so installing it again brings everything back. To remove all of it when you delete the plugin, tick **Delete all notebook data too** in the plugin's settings first.

== Frequently Asked Questions ==

= Can one site run notebooks for several brands? =

No. Each site has one notebook owner and one brand, so clients always know whose notebook they are in. A business with several brands runs a site for each, either separate WordPress sites or sites in a WordPress Multisite network. On Multisite, activate Professional Notebook on each site that needs it (network activation is refused): every site gets its own notebook, owner, brand and data.

= Can it be translated? =

Yes. The translation template is languages/professional-notebook.pot. Put professional-notebook-LOCALE.mo (and the JSON files WP-CLI's i18n make-json writes, for the app's texts) in wp-content/languages/plugins/.

= How do I keep sign-ins safe? =
Turn on two-factor sign-in for the notebook owner, staff and administrators with a two-factor plugin such as Two Factor, WP 2FA or Wordfence; the notebook's sign-in card shows that plugin's steps, and Tools > Site Health reminds you while it is off. People who forget their password reset it from the notebook's own sign-in card, in your brand; afterwards they are signed out everywhere else. Anyone can end their sessions on other devices under Account > Signed in elsewhere.

== Changelog ==

= 1.1.0 =
* Feature: requested documents, to-dos with a person and a due date, duplicate a workspace, invite from a list.
* Feature: activity log for shared workspaces, a Clients page with search, a page per shared workspace, staff contact cards, workspace hand-over, archive clean-up.
* Feature: clients can download their data or delete their account; password reset inside the notebook; sign out on other devices.
* Feature: WordPress settings in tabs with a health check.
* Change: licenses and updates use Cielo Cloud's shared license code. The update check now also sends a system report; tick "Send only the minimum" in the License box to limit it.
* Fix: updates no longer stop when the license server does not answer; a lighter offline copy; accessibility fixes; American spelling.
* Security: every update must have a checksum.

= 1.1.0-beta.2 =
* Beta: Requested documents block, to-dos with a person and a due date, duplicate a workspace, invite from a list, a page per shared workspace, a Clients page with search and paging, a lighter offline copy, WordPress settings in tabs with a health check.
* Fix: updates no longer stop when the license server does not answer.

= 1.1.0-beta.1 =
* Beta: activity log for shared workspaces, clients download their data or delete their account, staff contact cards, workspace hand-over, archive clean-up, password reset inside the notebook, sign out on other devices, accessibility fixes.

= 1.0.0 =
* First full release: a branded, private notebook a business runs on its own website for its clients.
* Feature: owner portal in the app, with a setup wizard, branding, business profile, shared workspaces, members, email texts and announcements.
* Feature: Notebook Owner, Staff and Member roles, email invitations and invite links; clients join shared workspaces as Contributors by default.
* Feature: installable app that shows only the notebook, with a phone tab bar and offline use.
* Feature: Links, Contacts, Dates, Table, Board, Meal Plan, Photos and Files blocks; search, comments, email alerts and templates.
* Feature: trash, note history, full backups and Site Health checks.
* Security: access follows role changes, clients don't see other people's email addresses, archived shared workspaces are read only.
* Privacy: personal data export and erase.

= 1.0.0-rc.3 =
* Third release candidate of 1.0.0. Not on WordPress.org.
* Feature: a message shows how the install of the app is going.
* Fix: Install is in the Account sheet on computers too, and the installed app says that it is installed.

= 1.0.0-rc.2 =
* Second release candidate of 1.0.0. Not on WordPress.org.
* Fix: the installed app opens the notebook on its own screen, without the website's header and footer.
* Fix: Install is always offered on Android phones.

= 1.0.0-rc.1 =
* First release candidate of 1.0.0, same features as 1.0.0-beta.7. Not on WordPress.org.

= 1.0.0-beta.7 =
* Seventh beta of 1.0.0. Not on WordPress.org.
* Feature: clients join shared workspaces as Contributors by default; Blocks and storage page in the portal.
* Fix: View details shows the offered version, betas included.
* Faster access checks; duplicate member rows removed.

= 1.0.0-beta.6 =
* Sixth beta of 1.0.0. Not on WordPress.org.
* Feature: trash for notes and workspaces (30 days), note history (last 20 versions), full workspace backups, Site Health checks, translation template.
* Fix: no network activation on Multisite; uninstall works per site.

= 1.0.0-beta.5 =
* Fifth beta of 1.0.0. Not on WordPress.org.
* Feature: CAPTCHA and sign-in protection plugins work on the app's sign-in card; limits for clients' own workspaces; works behind Cloudflare and other proxies; deleting the plugin keeps the notebook unless you choose otherwise.
* Security: no framing by other sites, private files no longer cached, failed invitation emails shown, invitations to shared workspaces only for the invited person.

= 1.0.0-beta.4 =
* Fourth beta of 1.0.0. Not on WordPress.org.
* Feature: phone tab bar, workspace tiles with who they are from, card header for shared workspaces, install the app once.
* Security: access follows role and owner changes, archived shared workspaces are read only, clients no longer see other people's email addresses.
* Fix: the app loads on WordPress 6.2 to 6.5.

= 1.0.0-beta.3 =
* Third beta of 1.0.0. Not on WordPress.org.
* Feature: own full-width app screen (or inside the theme), one workspace bar with a switcher, and a workspace home.
* Feature: owner portal menu grouped by topic; branded sign-in card; the setup checklist ticks itself.
* Feature: License box with Get license (email link, no key to copy); updates come from Cielo Cloud's license server.
* Fix: checklist and chore chart categories keep their written order, with a Category order list.

= 1.0.0-beta.2 =
* Second beta of 1.0.0. Not on WordPress.org.
* Feature: Create the notebook page button on the settings page, and a reminder on the Plugins screen until a page shows the notebook.
* Fix: theme list styles (such as Divi's) no longer add bullets or change indents in the app.
* Fix: empty bullets are hidden from readers; the Real estate template starts with suggested items.
* Fix: the app bar breadcrumb hides in narrow page layouts instead of overlapping.

= 1.0.0-beta.1 =
* Beta of the first release, for testing before 1.0.0. Not on WordPress.org.
* Feature: owner portal in the app with a setup wizard, branding, business profile, email texts, shared workspaces and members.
* Feature: Notebook Owner, Staff and Member roles; Contributor and Viewer access in shared workspaces.
* Feature: email invitations and invite links, with sign-up from the invitation.
* Feature: announcements, marketing consent, workspace template packs and a "Provided by" line.
* Feature: Links, Contacts, Dates, Table, Board, Meal Plan, Photos and Files blocks; search, comments, email alerts, text formats and templates, template gallery, workspace card, first-run wizard.
* Privacy: personal data export and erase for profiles, memberships, consent and activity.

= 0.1.0 =
* First version: Family Notebook 1.2.6 under the Professional Notebook name, prefix and slug, so the two plugins can run on the same site.
