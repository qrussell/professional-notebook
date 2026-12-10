# Changelog

All notable changes to Professional Notebook are listed here, newest first. Version numbers follow `MAJOR.MINOR.PATCH`. Download any release from the [Releases page](https://github.com/qrussell/professional-notebook/releases).

Professional Notebook started as a fork of [Family Notebook](https://github.com/qrussell/family-notebook) 1.2.6. Changes before 0.1.0 are in Family Notebook's changelog.

## 0.1.0 (unreleased)

The starting point: Family Notebook 1.2.6 under its own name.

### New

- **Professional Notebook.** Everything Family Notebook 1.2.6 does (workspaces, folders, notes with pages, text, checklists, chore charts, recipes, templates, offline use, installable app, app name and icon) under the Professional Notebook name.

### Under the hood

- **Runs beside Family Notebook.** Its own prefix (`pronb_`), text domain, REST namespace (`professional-notebook/v1`), database tables, post types, options, shortcode (`[professional_notebook_app]`), service worker and offline storage, and `pn-` CSS classes and variables, so both plugins can be active on the same site without sharing data.
- **No Family Notebook data migration.** The code that moved data from Family Notebook's pre-1.2 `fn_` names is gone, so Professional Notebook never touches Family Notebook data, including on uninstall.
- **Service worker scope.** The service worker is registered for the app page's path only, so it does not take over another app on the same site.
