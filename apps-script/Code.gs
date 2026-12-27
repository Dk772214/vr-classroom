/**
 * VR 解謎教室：從這份試算表直接提供關卡資料。
 * 放法：在關卡試算表按「擴充功能」→「Apps Script」，把這個檔的內容貼進 Code.gs。
 *
 * 部署成網頁應用程式後：
 *   網址本身          → 回傳關卡資料（給 VR 網頁讀）
 *   網址加 ?mode=xrtest → 打開 VR 測試頁，看 Apps Script 頁面能不能進 VR
 */

// 關卡放在哪一張工作表。留空就用第一張。
var SHEET_NAME = '';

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
