/**
 * Owner portal pages, in menu order. Each: { id, label (function), icon, cap, component }.
 * cap is 'manage_notebook' (owner, administrators) or 'manage_workspaces' (also staff).
 * Routes are #/portal/<id>. Components receive { me, reloadMe }.
 * Other features add a page by appending an entry here.
 */
import { __ } from '@wordpress/i18n';
import HomePage from './HomePage';
import SetupWizard from './SetupWizard';

const pages = [
    { id: 'home', label: () => __('Home', 'professional-notebook'), icon: '🏠', cap: 'manage_workspaces', component: HomePage },
    { id: 'setup', label: () => __('Setup', 'professional-notebook'), icon: '✨', cap: 'manage_notebook', component: SetupWizard, hidden: true },
];

export default pages;
