/* global jQuery, wp, SuperbedIH */
(function ($) {
    'use strict';
    var selection = [];
    var busy = false;
    var frame;
    var choose = $('#superbed-ih-choose');
    var controls = $('[data-superbed-op]');
    var list = $('#superbed-ih-selection');
    var results = $('#superbed-ih-results');
    function refresh() {
        list.empty();
        selection.forEach(function (item) { $('<li>').text(item.title || '#' + item.id).appendTo(list); });
        controls.prop('disabled', busy || !selection.length);
        choose.prop('disabled', busy);
    }
    choose.on('click', function () {
        if (busy) { return; }
        frame = wp.media({ title: SuperbedIH.text.choose, button: { text: SuperbedIH.text.use }, library: { type: 'image' }, multiple: true });
        frame.on('select', function () {
            selection = frame.state().get('selection').toJSON().map(function (item) { return { id: item.id, title: item.filename || item.title }; });
            refresh();
        });
        frame.open();
    });
    function row(item) {
        var container = $('<div>').addClass('superbed-ih-result').appendTo(results);
        $('<strong>').text(item.title || '#' + item.id).appendTo(container);
        return $('<p>').text(SuperbedIH.text.working).appendTo(container);
    }
    function addLink(parent, url) {
        if (typeof url !== 'string' || !url || url.indexOf('https://') !== 0) { return; }
        var input = $('<input>').attr({ type: 'text', readonly: true, 'aria-label': SuperbedIH.text.copy }).val(url).addClass('regular-text').appendTo(parent);
        $('<button>').attr('type', 'button').addClass('button button-small').text(SuperbedIH.text.copy).on('click', function () {
            var button = $(this);
            if (navigator.clipboard && navigator.clipboard.writeText) {
                navigator.clipboard.writeText(url).then(function () { button.text(SuperbedIH.text.copied); }, function () { input[0].select(); });
            } else { input[0].select(); }
        }).appendTo(parent);
    }
    function runOne(item, operation) {
        var status = row(item);
        return $.ajax({ url: SuperbedIH.ajaxUrl, method: 'POST', dataType: 'json', timeout: 75000, data: { action: 'superbed_ih_media', operation: operation, attachment_id: String(item.id), nonce: SuperbedIH.nonce } })
            .then(function (payload) {
                var data = payload && payload.data;
                if (!payload || payload.success !== true || !data) {
                    status.text(data && data.message ? data.message : SuperbedIH.text.failed);
                    return;
                }
                status.text(data.message || '');
                addLink(status.parent(), data.url);
            }, function (xhr) {
                var data = xhr.responseJSON && xhr.responseJSON.data;
                status.text(data && data.message ? data.message : (operation === 'upload' ? SuperbedIH.text.unknown : SuperbedIH.text.failed));
            });
    }
    controls.on('click', function () {
        if (busy || !selection.length) { return; }
        var op = $(this).attr('data-superbed-op');
        var question = { upload: SuperbedIH.text.confirmUpload, enable: SuperbedIH.text.confirmEnable, disable: SuperbedIH.text.confirmDisable }[op];
        if (question && !window.confirm(question)) { return; }
        busy = true;
        refresh();
        results.empty();
        // Deliberately sequential: one bounded upload per request, no automatic retry.
        var chain = $.Deferred().resolve().promise();
        selection.slice().forEach(function (item) { chain = chain.then(function () { return runOne(item, op); }); });
        chain.always(function () { busy = false; refresh(); });
    });
    refresh();
}(jQuery));
