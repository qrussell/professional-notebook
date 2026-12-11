/**
 * Owner portal pages, in menu order. Each: { id, label (function), icon, cap, component }.
 * cap is 'manage_notebook' (owner, administrators) or 'manage_workspaces' (also staff).
 * Routes are #/portal/<id>. Components receive { me, reloadMe }.
 * Other features add a page by appending an entry here.
 */
import { __ } from '@wordpress/i18n';
import HomePage from './HomePage';
import SetupWizard from './SetupWizard';
import BrandingPage from './BrandingPage';
import BusinessPage from './BusinessPage';
import WorkspacesPage from './WorkspacesPage';
import MembersPage from './MembersPage';
import EmailPage from './EmailPage';
import AnnouncementsPage from './AnnouncementsPage';
import StayInTouchPage from './StayInTouchPage';

const pages = [
    { id: 'home', label: () => __('Home', 'professional-notebook'), icon: '🏠', cap: 'manage_workspaces', component: HomePage },
    { id: 'workspaces', label: () => __('Shared workspaces', 'professional-notebook'), icon: '📂', cap: 'manage_workspaces', component: WorkspacesPage },
    { id: 'members', label: () => __('Members', 'professional-notebook'), icon: '👥', cap: 'manage_workspaces', component: MembersPage },
    { id: 'branding', label: () => __('Branding', 'professional-notebook'), icon: '🎨', cap: 'manage_notebook', component: BrandingPage },
    { id: 'business', label: () => __('Business profile', 'professional-notebook'), icon: '🪪', cap: 'manage_notebook', component: BusinessPage },
    { id: 'email', label: () => __('Email', 'professional-notebook'), icon: '✉️', cap: 'manage_notebook', component: EmailPage },
    { id: 'announcements', label: () => __('Announcements', 'professional-notebook'), icon: '📣', cap: 'manage_notebook', component: AnnouncementsPage },
    { id: 'stay-in-touch', label: () => __('Stay in touch', 'professional-notebook'), icon: '💌', cap: 'manage_notebook', component: StayInTouchPage },
    { id: 'setup', label: () => __('Setup', 'professional-notebook'), icon: '✨', cap: 'manage_notebook', component: SetupWizard, hidden: true },
];

export default pages;
