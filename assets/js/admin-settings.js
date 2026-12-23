/* Professional Notebook settings page (includes/settings-page.php): "Select All" for the backup export list. */
(function () {
    var all = document.getElementById('pronb_export_all');
    if (!all) return;
    document.getElementById('pronb_export_all').addEventListener('change', function(e) {
        const checkboxes = document.querySelectorAll('.pn-ws-checkbox');
        checkboxes.forEach(cb => cb.checked = e.target.checked);
    });
    document.querySelectorAll('.pn-ws-checkbox').forEach(cb => {
        cb.addEventListener('change', function() {
            const allChecked = document.querySelectorAll('.pn-ws-checkbox:checked').length === document.querySelectorAll('.pn-ws-checkbox').length;
            document.getElementById('pronb_export_all').checked = allChecked;
        });
    });
})();

/* App Icon: pick an image from the Media Library. */
(function () {
    var choose = document.getElementById('pronb-app-icon-choose');
    if (!choose || !window.wp || !wp.media) return;
    var input = document.getElementById('pronb-app-icon-id');
    var preview = document.getElementById('pronb-app-icon-preview');
    var reset = document.getElementById('pronb-app-icon-reset');
    var strings = window.pronbAdminSettings || {};
    var frame;
    choose.addEventListener('click', function (e) {
        e.preventDefault();
        if (!frame) {
            frame = wp.media({
                title: strings.chooseIcon,
                button: { text: strings.useIcon },
                library: { type: 'image' },
                multiple: false
            });
            frame.on('select', function () {
                var img = frame.state().get('selection').first().toJSON();
                var sizes = img.sizes || {};
                var pick = sizes.thumbnail || sizes.medium || sizes.full || img;
                input.value = img.id;
                preview.src = pick.url;
                reset.hidden = false;
            });
        }
        frame.open();
    });
    reset.addEventListener('click', function (e) {
        e.preventDefault();
        input.value = '0';
        preview.src = strings.defaultIcon;
        reset.hidden = true;
    });
})();

/* Tabs: every part is in the page; show the chosen tab's parts and keep it in the address. */
(function () {
    var page = document.getElementById('pronb-settings');
    if (!page) return;
    var links = Array.prototype.slice.call(page.querySelectorAll('.nav-tab[data-tab]'));
    var panels = Array.prototype.slice.call(page.querySelectorAll('.pronb-tab-panel'));
    // options.php goes back to this address after saving.
    var back = page.querySelector('#pronb-settings-form input[name="_wp_http_referer"]');

    function show(tab, hash) {
        if (!links.some(function (a) { return a.dataset.tab === tab; })) return;
        links.forEach(function (a) {
            var on = a.dataset.tab === tab;
            a.classList.toggle('nav-tab-active', on);
            if (on) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
        });
        panels.forEach(function (p) { p.hidden = p.dataset.tab.split(' ').indexOf(tab) === -1; });
        var url = new URL(window.location.href);
        // Notices belong to the page load they came with.
        ['settings-updated', 'pronb_mail', 'pronb_page', 'pronb_owner', 'pronb_owner_error', 'import', 'files', 'comments', 'message'].forEach(function (k) { url.searchParams.delete(k); });
        url.searchParams.set('tab', tab);
        url.hash = hash || '';
        window.history.replaceState(null, '', url.href);
        if (back) back.value = url.pathname + url.search;
    }
    function tabOf(el) {
        var panel = el && el.closest('.pronb-tab-panel');
        return panel ? panel.dataset.tab.split(' ')[0] : '';
    }
    function openHash() {
        var id = window.location.hash.slice(1);
        var el = id && document.getElementById(id);
        var tab = tabOf(el);
        if (!tab) return;
        if (el.closest('.pronb-tab-panel').hidden) show(tab, id);
        el.scrollIntoView();
    }

    links.forEach(function (a) {
        a.addEventListener('click', function (e) {
            if (e.metaKey || e.ctrlKey || e.shiftKey || e.button) return;
            e.preventDefault();
            show(a.dataset.tab);
        });
    });
    // A field the browser refuses may be on another tab, where its message could not show.
    page.addEventListener('invalid', function (e) {
        var panel = e.target.closest('.pronb-tab-panel');
        if (panel && panel.hidden) show(tabOf(e.target));
    }, true);
    window.addEventListener('hashchange', openHash);
    openHash();
})();

/* Health check: can this browser load the service worker the app installs with? */
(function () {
    var row = document.getElementById('pronb-worker-check');
    var t = (window.pronbAdminSettings || {}).worker;
    if (!row || !t) return;
    function done(status, title, text) {
        row.dataset.status = status;
        row.querySelector('.pronb-health-status').textContent = t[status];
        if (title) row.querySelector('strong').textContent = title;
        row.querySelector('p').textContent = text;
    }
    var url = new URL(t.url, window.location.href);
    if (url.protocol !== 'https:' && ['localhost', '127.0.0.1'].indexOf(url.hostname) === -1) return done('critical', t.bad, t.insecure);
    if (url.origin !== window.location.origin) return done('unknown', '', t.unknownText.replace('%s', url.href));
    fetch(url.href, { cache: 'no-store', credentials: 'same-origin' }).then(function (res) {
        return res.text().then(function (body) {
            var js = /javascript/.test(res.headers.get('Content-Type') || '');
            return res.ok && !res.redirected && js && body.indexOf('PRONB_OFFLINE') !== -1;
        });
    }).catch(function () { return false; }).then(function (ok) {
        if (ok) done('good', t.ok, t.okText); else done('critical', t.bad, t.badText);
    });
})();
