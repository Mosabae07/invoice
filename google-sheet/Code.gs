/**
 * Invoice to sheet: the Google side.
 * It receives checked invoices from the app or n8n, and can also watch Gmail by itself.
 * Setup steps are in README.md.
 */
var HEAD = ['Added', 'Supplier', 'Invoice no.', 'Invoice date', 'Due date', 'Currency', 'Subtotal', 'Discount', 'Shipping', 'Tax', 'Total', 'PO number', 'Tax ID', 'File', 'Notes'];
var KEYS = ['vendor', 'invoiceNumber', 'invoiceDate', 'dueDate', 'currency', 'subtotal', 'discount', 'shipping', 'tax', 'total', 'poNumber', 'taxId', 'file', 'notes'];
var NUMBERS = { subtotal: 1, discount: 1, shipping: 1, tax: 1, total: 1 };
var ITEM_HEAD = ['Supplier', 'Invoice no.', 'Description', 'Qty', 'Unit price', 'Amount'];

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Invoices').addItem('Set up this sheet', 'setUp').addItem('Connect the app for Gmail', 'connectApp')
    .addItem('Check Gmail now', 'checkInbox').addItem('Check Gmail every 15 minutes', 'turnOn').addItem('Stop checking Gmail', 'turnOff').addToUi();
}
function props() { return PropertiesService.getScriptProperties(); }
function setUp() {
  tab('Invoices', HEAD); tab('Line items', ITEM_HEAD); tab('Needs review', HEAD);
  if (!props().getProperty('SECRET')) props().setProperty('SECRET', Utilities.getUuid() + Utilities.getUuid());
  props().setProperty('SHEET_ID', SpreadsheetApp.getActive().getId());
  SpreadsheetApp.getUi().alert('Ready. Copy this into SHEET_SECRET on your server:\n\n' + props().getProperty('SECRET'));
}
function connectApp() {
  var ui = SpreadsheetApp.getUi(), a = ui.prompt('App address, such as https://your-app.vercel.app'), b = ui.prompt('APP_KEY from your server');
  props().setProperties({ APP_URL: a.getResponseText().trim().replace(/\/+$/, ''), APP_KEY: b.getResponseText().trim() });
}
function book() { return SpreadsheetApp.openById(props().getProperty('SHEET_ID')); }
function tab(name, head) {
  var b = props().getProperty('SHEET_ID') ? book() : SpreadsheetApp.getActive(), s = b.getSheetByName(name) || b.insertSheet(name);
  if (s.getLastRow() === 0) { s.appendRow(head); s.setFrozenRows(1); s.getRange(1, 1, 1, head.length).setFontWeight('bold').setBackground('#0b1f4b').setFontColor('#ffffff'); }
  return s;
}
// Text that starts like a formula is stored as text, so a supplier name can never run in the sheet.
function plain(v) { v = v === null || v === undefined ? '' : String(v).slice(0, 1000); return /^[=+\-@\t\r]/.test(v) ? "'" + v : v; }
function key(vendor, number) {
  var n = function (s) { return String(s || '').toLowerCase().replace(/\b(ltd|limited|llc|inc|plc|gmbh|sdn|bhd|pte|pty|co)\b\.?/g, '').replace(/[^a-z0-9]/g, ''); };
  return n(vendor) + '|' + n(number);
}
function addRows(rows) {
  var lock = LockService.getScriptLock(); lock.waitLock(20000);
  try {
    var good = tab('Invoices', HEAD), review = tab('Needs review', HEAD), itemsTab = tab('Line items', ITEM_HEAD), seen = {}, added = 0, duplicates = 0;
    [good, review].forEach(function (s) { var n = s.getLastRow() - 1; if (n > 0) s.getRange(2, 2, n, 2).getValues().forEach(function (r) { seen[key(r[0], r[1])] = 1; }); });
    rows.forEach(function (r) {
      var k = key(r.vendor, r.invoiceNumber);
      if (r.invoiceNumber && seen[k]) { duplicates++; return; }
      seen[k] = 1; var target = r.review ? review : good;
      target.appendRow([new Date()].concat(KEYS.map(function (f) { var v = r[f]; if (NUMBERS[f]) return v === null || v === undefined || v === '' || isNaN(v) ? '' : Number(v); return f === 'invoiceNumber' && v ? "'" + String(v).slice(0, 100) : plain(v); })));
      if (!r.review && r.items && r.items.length) {
        var lines = r.items.slice(0, 500).map(function (i) { return [plain(r.vendor), "'" + String(r.invoiceNumber || ''), plain(i.description), i.qty === null ? '' : Number(i.qty), i.price === null ? '' : Number(i.price), i.amount === null ? '' : Number(i.amount)]; });
        itemsTab.getRange(itemsTab.getLastRow() + 1, 1, lines.length, 6).setValues(lines);
      }
      added++;
    });
    return { ok: true, added: added, duplicates: duplicates };
  } finally { lock.releaseLock(); }
}
function doPost(e) {
  var out; try {
    var b = JSON.parse(e.postData.contents), secret = props().getProperty('SECRET');
    if (!secret || b.secret !== secret) out = { ok: false, error: 'The sheet secret is wrong.' };
    else if (!Array.isArray(b.rows) || b.rows.length > 200) out = { ok: false, error: 'No rows were sent.' };
    else out = addRows(b.rows);
  } catch (err) { console.error(err); out = { ok: false, error: 'The sheet could not save the rows.' }; }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/* Gmail: put the label "invoices" on supplier emails, by hand or with a Gmail filter. */
function label(n) { return GmailApp.getUserLabelByName(n) || GmailApp.createLabel(n); }
function checkInbox() {
  var url = props().getProperty('APP_URL'), appKey = props().getProperty('APP_KEY'); if (!url || !appKey) throw new Error('Use Invoices > Connect the app for Gmail first.');
  var todo = label('invoices'), done = label('invoices-done');
  todo.getThreads(0, 15).forEach(function (t) {
    var rows = [], retry = false;
    t.getMessages().forEach(function (m) {
      m.getAttachments({ includeInlineImages: false }).forEach(function (a) {
        if (!/\.pdf$/i.test(a.getName())) return;
        var note = function (n) { rows.push({ file: a.getName(), vendor: m.getFrom(), review: true, notes: n }); };
        if (a.getSize() > 3 * 1024 * 1024) return note('Over 3 MB. Add it in the app.');
        var r = UrlFetchApp.fetch(url + '/api/process', { method: 'post', contentType: 'application/json', headers: { 'x-app-key': appKey }, payload: JSON.stringify({ file: Utilities.base64Encode(a.getBytes()) }), muteHttpExceptions: true });
        var code = r.getResponseCode(), j = {}; try { j = JSON.parse(r.getContentText()); } catch (x) {}
        if (code === 401 || code >= 500) { retry = true; console.error(code, j.error); return; }
        if (code !== 200) return note(j.error || 'Could not be read.');
        var row = j.values || {}; row.items = j.items; row.file = a.getName(); row.notes = j.notes; row.review = j.status !== 'ready'; if (!row.vendor) row.vendor = m.getFrom(); rows.push(row);
      });
    });
    if (retry) return;            // The app was unreachable, so leave the email for the next check.
    if (rows.length) addRows(rows);
    t.removeLabel(todo); t.addLabel(done);
  });
}
function turnOff() { ScriptApp.getProjectTriggers().forEach(function (t) { if (t.getHandlerFunction() === 'checkInbox') ScriptApp.deleteTrigger(t); }); }
function turnOn() { turnOff(); ScriptApp.newTrigger('checkInbox').timeBased().everyMinutes(15).create(); }
