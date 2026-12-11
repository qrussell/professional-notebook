=== Professional Notebook ===
Contributors: qrussell
Tags: client portal, notes, checklist, collaboration, workspace
Requires at least: 6.2
Tested up to: 7.2
Requires PHP: 7.4
Stable tag: 0.1.0
License: GPLv2 or later
License URI: https://www.gnu.org/licenses/gpl-2.0.html

A branded, private notebook a business hosts on its own website, where it shares workspaces with its clients.

== Description ==

Professional Notebook turns a business's WordPress site into a private notebook app for its clients. The business shares view-only workspaces with clients, and each client can create workspaces of their own. It runs inside a normal WordPress page, works on phones, tablets and computers, and can be installed on a home screen like a native app.

Professional Notebook is in early development. Version 0.1.0 is a fork of Family Notebook 1.2.6 under its own names, so both plugins can run on the same site. The owner portal, business profile and client roles come in later versions.

= Privacy =

Professional Notebook stores workspaces, notes and members in your WordPress database. It does not track visitors, show ads or send your data to the plugin author. Every request requires a signed-in user, and a workspace's data is only returned to its members.

== External services ==

Professional Notebook connects to an outside website only when a workspace member uses **Import from URL** in a Recipe block.

* **What it does:** your WordPress server downloads the web page whose address the member typed, reads the recipe from the page's schema.org recipe data, and fills in the recipe block.
* **What is sent:** an ordinary web request for that address, from your server to the website the member chose. No information about your site's users or notes is sent.
* **When:** only when a member clicks **Import**. Nothing is fetched otherwise.
* **Terms and privacy:** the request goes to whichever recipe website the member chose, so that website's own terms of use and privacy policy apply.

Contacts blocks have a **Map** button for a contact's address. It is an ordinary link to Google Maps: nothing is sent until a person taps it, and then their own browser opens https://www.google.com/maps with that address in the search. Google Terms of Service: https://policies.google.com/terms. Google Privacy Policy: https://policies.google.com/privacy.

The plugin makes no other outside requests. (Copies installed from the GitHub release zip, rather than from WordPress.org, also check https://github.com/qrussell/professional-notebook for new versions and load this readme, its screenshots, banner and icon from raw.githubusercontent.com when an administrator opens View details. GitHub Terms of Service: https://docs.github.com/en/site-policy/github-terms/github-terms-of-service. GitHub Privacy Statement: https://docs.github.com/en/site-policy/privacy-policies/github-general-privacy-statement.)

== Source code ==

The app's JavaScript in the `build/` folder is compiled from the React source in `src/`, which is public at [github.com/qrussell/professional-notebook](https://github.com/qrussell/professional-notebook). To build it yourself: `npm install`, then `npm run build`.

== Installation ==

1. In WordPress, go to **Plugins > Add New**, search for "Professional Notebook", then click **Install Now** and **Activate**.
2. Create a page with the `[professional_notebook_app]` shortcode in its content and publish it.
3. Go to **Professional Notebook** in the admin menu, paste the page's address into **App Login URL** and click **Save Changes**.
4. To invite family members who don't have an account yet, allow registration (**Settings > General > Anyone can register**) or use a social login plugin, and make sure your site can send email.

== Changelog ==

= 0.1.0 =
* First version: Family Notebook 1.2.6 under the Professional Notebook name, prefix and slug, so the two plugins can run on the same site.
