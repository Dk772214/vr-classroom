/*
 * config.js：老師會改的設定只有這裡。
 *
 * missionSource：關卡資料從哪裡讀。
 *   - 'missions.json'：用資料夾裡的 missions.json（預設）
 *   - Google 試算表「發布到網路」的 CSV 網址：改試算表、頭盔重新整理就更新
 *     例：'https://docs.google.com/spreadsheets/d/e/……/pub?gid=0&single=true&output=csv'
 *   - Apps Script 網頁應用程式網址（結尾 /exec）：直接讀試算表，改了立刻生效
 */
window.VR_CONFIG = {
  title: 'VR 解謎教室',
  missionSource: 'missions.json',
  // 舒適模式：true 時換關卡只淡出淡入，不會往前飄（預設開啟，比較不會暈）
  // 想要開門往前飄的動畫，改成 false
  comfort: true,
  // 戴頭盔幾分鐘後提醒休息（0 就不提醒）。研究建議每次 10 到 15 分鐘
  restReminderMinutes: 12,
  // 進度回報：貼上 Apps Script 網頁應用程式網址（結尾 /exec）就會開啟，空白就不回報
  // 首頁右邊會多一個「組別」按鈕，每台頭盔設一次就會記住
  reportUrl: '',
  groups: 8
};
