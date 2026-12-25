'use strict';

// Client hook (see ep.json): registers the report popup as a core toolbar
// dropdown so it behaves like core's own #settings/#users popups — only one
// popup open at a time, Escape closes it, a click in the editor closes it.

const POPUP_ID = 'whoDidWhat';
const COMMAND = 'who_did_what'; // matches data-key of templates/button.ejs

const isOpen = () => {
  const popup = document.getElementById(POPUP_ID);
  return !!popup && popup.classList.contains('popup-show');
};

// Core highlights the button of an open dropdown via li[data-key=<popup id>] >
// a; this button's data-key is the command name, so the highlight is set here.
const syncHighlight = () => {
  const trigger = document.querySelector(`#editbar li[data-key="${COMMAND}"] > a`);
  if (trigger) trigger.classList.toggle('selected', isOpen());
};

exports.postToolbarInit = (hookName, context) => {
  const toolbar = context.toolbar;

  // registerDropdownCommand() adds the popup id to the list toggleDropDown()
  // manages and registers the command; the command is replaced right below so
  // the report can be reloaded every time the popup opens.
  toolbar.registerDropdownCommand(COMMAND, POPUP_ID);
  toolbar.registerCommand(COMMAND, () => {
    const willOpen = !isOpen();
    // toggleDropDown() takes the id of the popup element, not the command name.
    toolbar.toggleDropDown(POPUP_ID);
    syncHighlight();
    if (willOpen && typeof window.loadWhoDidWhatReport === 'function') {
      window.loadWhoDidWhatReport();
    }
  });

  // Keep the highlight in sync when core closes the popup itself (Escape,
  // another toolbar popup, a click in the editor).
  const popup = document.getElementById(POPUP_ID);
  if (popup && typeof MutationObserver === 'function') {
    const observer = new MutationObserver(syncHighlight);
    observer.observe(popup, {attributes: true, attributeFilter: ['class']});
  }

  // Core closes its popups on Escape and on a click inside the editor, but not
  // on a click anywhere else on the page. Add that for this popup only; clicks
  // on the toolbar are left to core (the button toggles the popup itself).
  document.addEventListener('click', (event) => {
    const target = event.target;
    if (!target || typeof target.closest !== 'function') return;
    if (!isOpen()) return;
    if (target.closest(`#${POPUP_ID}`)) return;
    if (target.closest('#editbar')) return;
    toolbar.toggleDropDown('none');
  });
};
