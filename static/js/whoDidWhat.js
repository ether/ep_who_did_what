'use strict';

// id of the report popup (templates/modalPad.ejs and templates/modal.ejs).
const POPUP_ID = 'whoDidWhat';

// Path segments of the current page, ignoring empty trailing segments so a
// trailing slash (/p/foo/) does not produce an extra empty segment.
const pathSegments = () => {
  const parts = window.location.pathname.split('/');
  while (parts.length > 1 && parts[parts.length - 1] === '') parts.pop();
  return parts;
};

// True when the last segment is the timeslider page suffix, i.e. it sits
// directly below the pad id segment (/p/<pad>/timeslider). A pad may itself be
// named "timeslider" (/p/timeslider), so the segment before the suffix must be
// the pad id, not the "p" route marker.
const hasTimesliderSuffix = (parts) => {
  if (parts.length < 3 || parts[parts.length - 1] !== 'timeslider') return false;
  const padSegment = parts[parts.length - 2];
  const padId = window.clientVars && window.clientVars.padId;
  if (typeof padId === 'string' && padId !== '') {
    // Pad ids appear URL-encoded in the path.
    return padSegment === encodeURIComponent(padId);
  }
  // Fallback without clientVars: the pad id is the segment after the last
  // "p" route marker.
  for (let i = parts.length - 3; i >= 0; i--) {
    if (parts[i] === 'p') return parts[i + 1] === padSegment;
  }
  return false;
};

// The report route is /p/:pad/export/whoDidWhat. A relative request such as
// "./export/whoDidWhat" resolves against the current page, so on the pad page
// (/p/<pad>) it becomes /p/export/whoDidWhat, which is not a route. Build the
// URL from window.location.pathname instead: that keeps working behind a
// reverse proxy path prefix (e.g. https://host/etherpad/p/<pad>).
const reportUrl = () => {
  const parts = pathSegments();
  // On the standalone timeslider page (/p/<pad>/timeslider) drop the suffix so
  // both pages target /p/<pad>/export/whoDidWhat.
  if (hasTimesliderSuffix(parts)) parts.pop();
  return `${parts.join('/')}/export/whoDidWhat`;
};

// True on the legacy standalone timeslider page of older cores, where the
// revision is still selected by hash followed by a reload. The history iframe
// embedded in the pad page (?embed=1) is not that page.
const isStandaloneTimeslider = () => {
  if (!hasTimesliderSuffix(pathSegments())) return false;
  return new URLSearchParams(window.location.search).get('embed') !== '1';
};

// Localized string. `html10n` is the global on the pad page; fall back to the
// English string only when the key is missing (locale not translated yet).
const t = (key, args, fallback) => {
  const html10n = window.html10n;
  if (html10n && typeof html10n.get === 'function') {
    const value = html10n.get(key, args);
    if (value) return value;
  }
  return fallback;
};

// Loads and renders the report into the popup. Called every time the popup
// opens, so the report is never stale. The popup scrolls its own content (see
// templates/modalPad.ejs), so nothing here has to size it.
const loadWhoDidWhatReport = () => {
  const $output = $('#whoDidWhatOutput').html('');
  let entryCount = 0;
  const request = $.getJSON(reportUrl(), (data) => {
    const $list = $('<ul />', {class: 'scrollable'}).appendTo($output);
    let oldDate;
    $.each(data, (rev, edit) => {
      let actionString;
      let keyword;
      // `percent` is the share of the pad around the change (0-100): a share
      // of the resulting pad for additions, of the pad before it for removals.
      // See exportWhoDidWhat.js changePercent().
      if (edit.opType === '=') {
        actionString = t('ep_who_did_what.report.changedAttributes', null,
            'changed some attributes');
        keyword = 'orange';
      }
      if (edit.opType === '-') {
        actionString = t('ep_who_did_what.report.removedContent',
            {chars: edit.changeLength, percent: edit.percent},
            `removed ${edit.changeLength} characters (${edit.percent}% of the pad)`);
        keyword = 'red';
      }
      if (edit.opType === '+') {
        actionString = t('ep_who_did_what.report.addedContent',
            {chars: edit.changeLength, percent: edit.percent},
            `added ${edit.changeLength} characters (${edit.percent}% of the pad)`);
        keyword = 'green';
      }
      if (oldDate !== edit.date) {
        $('<h2>').appendTo($list).text(edit.date);
      }
      const $item = $('<a class="whoDidWhatClickable">').appendTo($list);
      $item.css('color', keyword);
      $item.css('display', 'block');
      const entryArgs = {
        rev,
        time: edit.time,
        authorName: edit.authorName,
        action: actionString,
      };
      const entryText = t('ep_who_did_what.report.entry', entryArgs,
          `#${rev} at ${edit.time} ${edit.authorName} ${actionString}`);
      $item.text(entryText);
      // it makes sense to update the UI to the revision BEFORE the applied
      // revision
      const newRev = Math.max(0, parseInt(rev, 10) - 1);
      $item.attr('data-rev', newRev);
      $item.attr('href', isStandaloneTimeslider() ? `#${newRev}` : `#rev/${newRev}`);
      oldDate = edit.date;
      entryCount += 1;
    });
    // An empty popup looks broken, so say so explicitly when there is nothing
    // to show (e.g. a pad that has never been edited).
    if (entryCount === 0) {
      $output.text(t('ep_who_did_what.report.empty', null, 'No changes to show yet.'));
    }
  });
  // The request can fail (e.g. core's import/export rate limiter answers
  // HTTP 429 after repeated opens); show a message instead of an empty box.
  // Guarded because $.getJSON does not have to return a promise-like object.
  if (request && typeof request.fail === 'function') {
    request.fail(() => {
      $output.text(t('ep_who_did_what.report.loadError', null,
          'The report could not be loaded. Please try again in a minute.'));
    });
  }
};

window.loadWhoDidWhatReport = loadWhoDidWhatReport;

// True when the popup is registered as a core toolbar dropdown (pad page, see
// static/js/editbarHook.js). There core handles the button click, keeps one
// popup open at a time and closes this one on Escape and outside clicks.
const coreOwnsButton = () => {
  const bar = window.padeditbar;
  return !!(bar && Array.isArray(bar.dropdowns) && bar.dropdowns.includes(POPUP_ID));
};

// Toggle for the pages without a core toolbar (the legacy standalone
// timeslider page and the history frame embedded in it): show/hide the popup
// and reload the report each time it is shown.
window.toggleWhoDidWhatReport = () => {
  const $module = $('#whoDidWhat');
  if ($module.hasClass('popup-show')) {
    $module.removeClass('popup-show');
    return;
  }
  loadWhoDidWhatReport();
  $module.addClass('popup-show');
};

// Bound once, delegated: templates/button.ejs is also used on the pages
// without a core toolbar, where the plugin toggles the popup itself. On the
// pad page core's toolbar binding handles the click instead.
document.addEventListener('click', (event) => {
  const target = event.target;
  if (!target || typeof target.closest !== 'function') return;
  if (!target.closest('[data-key="who_did_what"]')) return;
  if (coreOwnsButton()) return;
  event.preventDefault();
  window.toggleWhoDidWhatReport();
});

// Bound once, delegated: the entries are created after this script runs. It
// uses plain DOM events on purpose — this file is also injected into the
// embedded history iframe, where jQuery is not defined yet at script
// evaluation time, so nothing here may touch `$` while it is evaluated.
document.addEventListener('click', (event) => {
  const target = event.target;
  if (!target || typeof target.closest !== 'function') return;
  const entry = target.closest('.whoDidWhatClickable');
  if (!entry) return;
  event.preventDefault();
  const rev = entry.getAttribute('data-rev');
  if (isStandaloneTimeslider()) {
    // Legacy standalone timeslider: the revision is picked up on reload.
    window.location.hash = `#${rev}`;
    window.location.reload();
    return;
  }
  // In-pad history mode (Etherpad 3.3.x): the outer page listens for
  // hashchange and mounts the history view, so no reload is needed.
  window.location.hash = `#rev/${rev}`;
});
