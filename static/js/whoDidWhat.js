'use strict';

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

window.toggleWhoDidWhatReport = () => {
  const $module = $('#whoDidWhat');
  if ($module.hasClass('popup-show')) {
    $module.removeClass('popup-show');
    return;
  }
  const $output = $('#whoDidWhatOutput').html('');
  $.getJSON(reportUrl(), (data) => {
    const $list = $('<ul />', {class: 'scrollable'}).appendTo($output);
    $output.parent().parent().css('overflow', 'auto');
    $output.parent().parent().css('max-height', '100%');
    let oldDate;
    $.each(data, (rev, edit) => {
      let actionString;
      let keyword;
      if (edit.opType === '=') {
        actionString = t('ep_who_did_what.report.changedAttributes', null,
            'changed some attributes');
        keyword = 'orange';
      }
      if (edit.opType === '-') {
        actionString = t('ep_who_did_what.report.removedContent',
            {chars: edit.changeLength, percent: edit.percent},
            `removed some content(${edit.changeLength} chars[${edit.percent}%])`);
        keyword = 'red';
      }
      if (edit.opType === '+') {
        actionString = t('ep_who_did_what.report.addedContent',
            {chars: edit.changeLength, percent: edit.percent},
            `added some content(${edit.changeLength} chars[${edit.percent}%])`);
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
    });
  });
  $module.addClass('popup-show');
};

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
