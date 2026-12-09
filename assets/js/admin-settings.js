/* Professional Notebook settings page: "Select All" for the backup export list. */
(function () {
    var all = document.getElementById('pronb_export_all');
    if (!all) return;
    document.getElementById('pronb_export_all').addEventListener('change', function(e) {
        const checkboxes = document.querySelectorAll('.fn-ws-checkbox');
        checkboxes.forEach(cb => cb.checked = e.target.checked);
    });
    document.querySelectorAll('.fn-ws-checkbox').forEach(cb => {
        cb.addEventListener('change', function() {
            const allChecked = document.querySelectorAll('.fn-ws-checkbox:checked').length === document.querySelectorAll('.fn-ws-checkbox').length;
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
