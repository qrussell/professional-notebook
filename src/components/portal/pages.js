/**
 * Owner portal pages, in menu order. Each: { id, group, label (function), icon, cap, component }.
 * group: '' (top), 'clients', 'brand' or 'settings' (the side menu's headings; see groups below).
 * cap is 'manage_notebook' (owner, administrators) or 'manage_workspaces' (also staff);
 * hideCap hides the page from those who have that cap too (My contact card is for staff only).
 * Routes are #/portal/<id>. Components receive { me, reloadMe }.
 * Other features add a page by appending an entry here.
 */
import { __ } from '@wordpress/i18n';
import HomePage from './HomePage';
import SetupWizard from './SetupWizard';
import BrandingPage from './BrandingPage';
import BusinessPage from './BusinessPage';
import WorkspacesPage from './WorkspacesPage';
import ClientsPage from './ClientsPage';
import ClientSettingsPage from './ClientSettingsPage';
import EmailPage from './EmailPage';
import AnnouncementsPage from './AnnouncementsPage';
import StayInTouchPage from './StayInTouchPage';
import BlocksPage from './BlocksPage';
import ActivityPage from './ActivityPage';
import MyCardPage from './MyCardPage';

const pages = [
    { id: 'home', group: '', label: () => __('Home', 'professional-notebook'), icon: '🏠', cap: 'manage_workspaces', component: HomePage },
    { id: 'workspaces', group: 'clients', label: () => __('Shared workspaces', 'professional-notebook'), icon: '📂', cap: 'manage_workspaces', component: WorkspacesPage },
    { id: 'members', group: 'clients', label: () => __('Clients', 'professional-notebook'), icon: '👥', cap: 'manage_workspaces', component: ClientsPage },
    { id: 'activity', group: 'clients', label: () => __('Activity', 'professional-notebook'), icon: '🕘', cap: 'manage_workspaces', component: ActivityPage },
    { id: 'my-card', group: 'brand', label: () => __('My contact card', 'professional-notebook'), icon: '🪪', cap: 'manage_workspaces', hideCap: 'manage_notebook', component: MyCardPage },
    { id: 'announcements', group: 'clients', label: () => __('Announcements', 'professional-notebook'), icon: '📣', cap: 'manage_notebook', component: AnnouncementsPage },
    { id: 'branding', group: 'brand', label: () => __('Branding', 'professional-notebook'), icon: '🎨', cap: 'manage_notebook', component: BrandingPage },
    { id: 'business', group: 'brand', label: () => __('Business profile', 'professional-notebook'), icon: '🪪', cap: 'manage_notebook', component: BusinessPage },
    { id: 'email', group: 'brand', label: () => __('Email', 'professional-notebook'), icon: '✉️', cap: 'manage_notebook', component: EmailPage },
    { id: 'client-settings', group: 'settings', label: () => __('Client settings', 'professional-notebook'), icon: '🎚️', cap: 'manage_notebook', component: ClientSettingsPage },
    { id: 'blocks', group: 'settings', label: () => __('Blocks and storage', 'professional-notebook'), icon: '🧩', cap: 'manage_notebook', component: BlocksPage },
    { id: 'stay-in-touch', group: 'settings', label: () => __('Stay in touch', 'professional-notebook'), icon: '💌', cap: 'manage_notebook', component: StayInTouchPage },
    { id: 'setup', group: '', label: () => __('Setup', 'professional-notebook'), icon: '✨', cap: 'manage_notebook', component: SetupWizard, hidden: true },
];

/** Side menu headings, in order. A page whose group is not listed shows at the top. */
export const groups = [
    { id: 'clients', label: () => __('Clients', 'professional-notebook') },
    { id: 'brand', label: () => __('Your brand', 'professional-notebook') },
    { id: 'settings', label: () => __('Settings', 'professional-notebook') },
];

export default pages;
