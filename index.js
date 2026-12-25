'use strict';

const {template} = require('ep_plugin_helpers');

/**
 * Copyright 2020 John McLear <john@mclear.co.uk>
 *
 * Licensed under the Apache License, Version 2.0 (the "License");
 * you may not use this file except in compliance with the License.
 * You may obtain a copy of the License at
 *
 *      http://www.apache.org/licenses/LICENSE-2.0
 *
 * Unless required by applicable law or agreed to in writing, software
 * distributed under the License is distributed on an "AS-IS" BASIS,
 * WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
 * See the License for the specific language governing permissions and
 * limitations under the License.
 */
const eejs = require('ep_etherpad-lite/node/eejs');
const settings = require('ep_etherpad-lite/node/utils/Settings');

// Adds the client script to whichever page section is being rendered. Used
// for both the pad page (Etherpad 3.3.x in-pad history) and the legacy
// standalone timeslider page of older cores.
const addScript = (hookName, args, cb) => {
  args.content += `<script type='text/javascript'>${eejs.require(
      'ep_who_did_what/static/js/whoDidWhat.js')}</script>`;
  cb();
};

// Pad page (Etherpad 3.3.x): the toolbar button goes into the existing
// <ul class="menu_right">, the report popup into #editorcontainerbox (see
// eejsBlock_editorContainerBox below), the script at the end of the body.
exports.eejsBlock_editbarMenuRight =
    template('ep_who_did_what/templates/button.ejs');

// The pad page popup is rendered inside #editorcontainerbox, the same block
// core puts #settings/#users/#import_export/#embed in. Core's `.popup` CSS is
// `position:absolute; top:10px; right:30px`, so inside that box (which starts
// below the toolbar and is position:relative) the offset lands under the
// toolbar instead of on top of it. Rendering it in eejsBlock_afterEditbar put
// it outside the box, where top:10px is measured from the top of the page.
exports.eejsBlock_editorContainerBox =
    template('ep_who_did_what/templates/modalPad.ejs');

exports.eejsBlock_scripts = addScript;

// Legacy standalone timeslider page — kept so the plugin still works on
// cores without in-pad history mode.
exports.eejsBlock_timesliderScripts = addScript;

exports.eejsBlock_timesliderEditbarRight =
    template('ep_who_did_what/templates/button.ejs');

exports.eejsBlock_timesliderBody =
    template('ep_who_did_what/templates/modal.ejs');

exports.clientVars = (hook, context, callback) => {
  if (!settings.ep_what_have_i_missed) settings.ep_what_have_i_missed = {};
  callback({
    ep_what_have_i_missed: {
    },
  });
};

exports.eejsBlock_mySettings = (hook, context, callback) => {
  if (!settings.ep_what_have_i_missed) settings.ep_what_have_i_missed = {};
  context.content += eejs.require('ep_what_have_i_missed/templates/settings.ejs', {
  });
  callback();
};
