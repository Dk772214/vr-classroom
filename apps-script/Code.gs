/**
 * VR 解謎教室：從這份試算表提供關卡資料，並接收各組的進度。
 * 放法：在關卡試算表按「擴充功能」→「Apps Script」，把這個檔的內容貼進 Code.gs。
 *
 * 部署成網頁應用程式後：
 *   網址本身（GET）      → 回傳關卡資料（給 VR 網頁讀）
 *   網址加 ?mode=xrtest  → 打開 VR 測試頁
 *   頭盔送來的進度（POST）→ 寫進「進度紀錄」和「各組現況」兩張工作表
 * 只會收到組別，不會收到學生姓名。
 */

// 關卡放在哪一張工作表。留空就用第一張。
var SHEET_NAME = '';
var LOG_SHEET = '進度紀錄';
var STATUS_SHEET = '各組現況';

function doGet(e) {
  if (e && e.parameter && e.parameter.mode === 'xrtest') {
    return HtmlService.createHtmlOutputFromFile('xr-test')
      .setTitle('VR 測試')
      .addMetaTag('viewport', 'width=device-width, initial-scale=1');
  }
  var out;
  try {
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var sheet = SHEET_NAME ? ss.getSheetByName(SHEET_NAME) : ss.getSheets()[0];
    if (!sheet) throw new Error('找不到工作表「' + SHEET_NAME + '」');
    out = { rows: sheet.getDataRange().getDisplayValues() };
  } catch (err) {
    out = { error: String(err.message || err) };
  }
  return ContentService.createTextOutput(JSON.stringify(out))
    .setMimeType(ContentService.MimeType.JSON);
}

function doPost(e) {
  var lock = LockService.getScriptLock();
  lock.waitLock(10000);
  try {
    var d = JSON.parse(e.postData.contents);
    var clean = function (v) { return String(v === undefined || v === null ? '' : v).slice(0, 200); };
    var ss = SpreadsheetApp.getActiveSpreadsheet();
    var now = new Date();

    var log = ss.getSheetByName(LOG_SHEET) || ss.insertSheet(LOG_SHEET);
    if (log.getLastRow() === 0) {
      log.appendRow(['時間', '組別', '任務', '事件', '第幾關', '關卡標題', '這關答錯', '這關看提示', '這關秒數', '總答錯', '總看提示', '總秒數', '自評']);
      log.setFrozenRows(1);
    }
    log.appendRow([now, clean(d.group), clean(d.mission), clean(d.event), clean(d.stage), clean(d.stageTitle),
      clean(d.stageWrong), clean(d.stageHints), clean(d.stageSeconds), clean(d.wrong), clean(d.hints), clean(d.seconds), clean(d.rating)]);

    var st = ss.getSheetByName(STATUS_SHEET) || ss.insertSheet(STATUS_SHEET);
    if (st.getLastRow() === 0) {
      st.appendRow(['組別', '任務', '進度', '目前關卡', '總答錯', '總看提示', '自評', '更新時間']);
      st.setFrozenRows(1);
    }
    var groups = st.getLastRow() > 1 ? st.getRange(2, 1, st.getLastRow() - 1, 1).getValues().map(function (r) { return r[0]; }) : [];
    var idx = groups.indexOf(clean(d.group));
    var progress = d.event === '完成' || d.event === '反思' ? '完成' : (clean(d.stage) + ' / ' + clean(d.totalStages));
    var row = [clean(d.group), clean(d.mission), progress, clean(d.stageTitle), clean(d.wrong), clean(d.hints), clean(d.rating), now];
    if (idx < 0) st.appendRow(row);
    else {
      if (!d.rating) row[6] = st.getRange(idx + 2, 7).getValue();
      st.getRange(idx + 2, 1, 1, row.length).setValues([row]);
    }
    return ContentService.createTextOutput('ok');
  } catch (err) {
    return ContentService.createTextOutput('error: ' + err);
  } finally {
    lock.releaseLock();
  }
}
