/**
 * チェック完了した指図書の「表紙と写真」を PDF にまとめて、メールで送ってもらうための受け渡し。
 * → ARCHITECTURE 7.50
 *
 * このアプリはメールを送らない(メールの権限を足すと、承認し直すまでアプリと振り分けが止まるため)。
 * まとめた PDF と依頼(JSON)を「メール送信（アプリ用）」フォルダに置くだけで、
 * 別の小さなプロジェクト 11_shijisho-mail が数分おきに見て送る。
 * 宛先は 11_shijisho-mail だけが持つ。ここからは指定できない。
 */
var MAIL_FOLDER_NAME = 'メール送信（アプリ用）';   // '001_【出荷】 の下
var MAIL_DAYS_BACK = 14;                            // 日にちの一覧に出す範囲(今日より何日前まで)
var MAIL_PART_MAX = 17 * 1024 * 1024;               // 1通の PDF の上限(メールは 25MB まで。送るときに約1.37倍になる)
var MAIL_PARTS_MAX = 20;

function mailFolder_() { return cachedChildFolder_(SHELF_PARENT_ID, MAIL_FOLDER_NAME); }

/** 送る側の準備ができているか・試しか本番か・宛先の表示名(送る側がフォルダの目印に書く) */
function mailSetup_() {
  var p = Drive.Files.get(mailFolder_(), { supportsAllDrives: true, fields: 'properties' }).properties || {};
  return { ready: !!p.mailMode, mode: p.mailMode === 'LIVE' ? 'LIVE' : 'TEST', to: p.mailTo || '' };
}

function mailDayOk_(dayKey) {
  if (!/^\d{2}\.\d{2}\.\d{2}$/.test(String(dayKey))) throw new Error('出荷日が分かりません: ' + dayKey);
  return String(dayKey);
}

/** ◆チェック完了 の その月のフォルダと、中のサイズのフォルダ */
function mailMonthFolders_(y, m) {
  var yid = findFolderCached_(DONE_FOLDER_ID, y + '年');
  var mid = yid && findFolderCached_(yid, m + '月');
  if (!mid) return [];
  return [mid].concat(mailListAll_({
    q: "'" + mid + "' in parents and mimeType = '" + FOLDER_MIME + "' and trashed = false", fields: 'nextPageToken,files(id)'
  }).map(function (f) { return f.id; }));
}

function mailListAll_(opt) {
  var out = [], token = null;
  do {
    var r = Drive.Files.list({
      q: opt.q, fields: opt.fields, pageSize: 1000, pageToken: token || undefined,
      supportsAllDrives: true, includeItemsFromAllDrives: true
    });
    out = out.concat(r.files || []);
    token = r.nextPageToken;
  } while (token);
  return out;
}

/** 指図書の名前 26.12.28_26-70436-0(1)_東愛知ガス.pdf を分ける。一覧表などは null */
function mailParse_(name) {
  var m = String(name).match(/^(\d{2}\.\d{2}\.\d{2})_(\d{2}-\d+-\d+)(?:\((\d+)\))?_(.+)\.pdf$/i);
  return m ? { day: m[1], base: m[2], part: Number(m[3] || 0), no: m[2] + (m[3] ? '(' + m[3] + ')' : ''), to: m[4].replace(/_\d+$/, '') } : null;
}

function mailDoneFiles_(folders, extra, fields) {
  if (!folders.length) return [];
  return mailListAll_({
    q: '(' + folders.map(function (id) { return "'" + id + "' in parents"; }).join(' or ') + ')' +
       " and mimeType = '" + PDF_MIME + "' and trashed = false" + (extra || ''),
    fields: 'nextPageToken,files(' + fields + ')'
  });
}

/** 送った・送信待ちの記録。{ '26.12.28': {state, at, n, mode} }(同じ日に何度かあれば新しいもの) */
function mailRecords_(dayKey) {
  var out = {};
  mailListAll_({
    q: "'" + mailFolder_() + "' in parents and mimeType = 'application/json' and trashed = false" +
       (dayKey ? " and properties has { key='mailDay' and value='" + dayKey + "' }" : ''),
    fields: 'nextPageToken,files(id,createdTime,properties)'
  }).sort(function (a, b) { return a.createdTime < b.createdTime ? -1 : 1; }).forEach(function (f) {
    var p = f.properties || {};
    if (p.mailDay) out[p.mailDay] = { state: p.mailState, at: p.mailAt || f.createdTime, n: Number(p.mailN || 0), mode: p.mailMode, error: p.mailError || '' };
  });
  return out;
}

/** チェック完了がある出荷日の一覧(14日前から先)。{setup, days:[{key,n,sent}]} */
function mailDays() {
  var tz = 'Asia/Tokyo', now = new Date();
  var from = Utilities.formatDate(new Date(now.getTime() - MAIL_DAYS_BACK * 86400000), tz, 'yy.MM.dd');
  var y = Number(Utilities.formatDate(now, tz, 'yyyy')), m = Number(Utilities.formatDate(now, tz, 'M'));
  var folders = [];
  [-1, 0, 1].forEach(function (d) {
    var t = new Date(Date.UTC(y, m - 1 + d, 1));
    folders = folders.concat(mailMonthFolders_(t.getUTCFullYear(), t.getUTCMonth() + 1));
  });
  var n = {};
  mailDoneFiles_(folders, '', 'name').forEach(function (f) {
    var p = mailParse_(f.name);
    if (p && p.day >= from) n[p.day] = (n[p.day] || 0) + 1;
  });
  var rec = mailRecords_();
  return { setup: mailSetup_(), days: Object.keys(n).sort().map(function (k) { return { key: k, n: n[k], sent: rec[k] || null }; }) };
}

/** その出荷日のチェック完了。依頼No. の順 */
function mailList(dayKey) {
  dayKey = mailDayOk_(dayKey);
  var ym = doneMonthOf_(dayKey + '_');
  var files = mailDoneFiles_(mailMonthFolders_(ym.y, ym.m), " and name contains '" + dayKey + "_'", 'id,name,size,description')
    .map(function (f) { return mailItem_(f); })
    .filter(function (f) { return f && f.day === dayKey; })
    .sort(function (a, b) { return a.base < b.base ? -1 : a.base > b.base ? 1 : a.part - b.part; });
  return { setup: mailSetup_(), day: dayKey, files: files, sent: mailRecords_(dayKey)[dayKey] || null };
}

function mailItem_(f) {
  var p = mailParse_(f.name);
  if (!p) return null;
  var info = readInfo_(f.description);
  return { id: f.id, day: p.day, base: p.base, part: p.part, no: p.no, to: p.to,
           range: info[INFO_RANGE] || '', qty: info[INFO_QTY] || '', size: Number(f.size || 0) };
}

/** チェック完了の PDF を1つ渡す(表紙と写真を抜き出すのはアプリの画面) */
function mailPdf(fileId) {
  var f = Drive.Files.get(fileId, { supportsAllDrives: true, fields: 'name,mimeType,trashed' });
  if (f.mimeType !== PDF_MIME || f.trashed || !mailParse_(f.name)) throw new Error('指図書のPDFではありません: ' + f.name);
  return Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes());
}

function mailReqOk_(reqId) {
  if (!/^[a-z0-9]{10,24}$/.test(String(reqId))) throw new Error('依頼の番号が正しくありません');
  return String(reqId);
}

/** まとめた PDF を1つ置く。同じものがもう一度届いたら(返事が途切れてやり直した)、中身を入れ替える */
function mailPutPart(reqId, index, b64) {
  reqId = mailReqOk_(reqId);
  index = Number(index);
  if (!(index >= 1 && index <= MAIL_PARTS_MAX)) throw new Error('PDFの番号が正しくありません');
  var bytes = Utilities.base64Decode(b64);
  if (bytes.length > MAIL_PART_MAX) throw new Error('PDFが大きすぎてメールで送れません。件数を減らしてください');
  var name = reqId + '_' + index + '.pdf', folder = mailFolder_();
  var blob = Utilities.newBlob(bytes, PDF_MIME, name);
  var had = mailListAll_({ q: "'" + folder + "' in parents and name = '" + name + "' and trashed = false", fields: 'nextPageToken,files(id)' })[0];
  if (had) { Drive.Files.update({}, had.id, blob, { supportsAllDrives: true }); return had.id; }
  return Drive.Files.create({ name: name, parents: [folder] }, blob, { supportsAllDrives: true, fields: 'id' }).id;
}

/**
 * 送信を頼む。PDF を全部置いたあとに呼ぶ。これ(JSON)ができて初めて、送る側が拾う。
 * req = { reqId, day, mode, items:[{id, photos}], parts:[{fileId, n}] }
 * 依頼No.・出荷先・容器No. は、画面から受け取らず Drive の名前と説明欄から取り直す。
 */
function mailSubmit(req) {
  var reqId = mailReqOk_(req && req.reqId), day = mailDayOk_(req.day);
  var setup = mailSetup_();
  if (!setup.ready) throw new Error('メールを送る準備がまだできていません');
  // 画面に出ていた宛先(試し・本番)と変わっていたら、頼まずに開き直してもらう
  if (req.mode !== setup.mode) throw new Error('宛先の設定が変わりました。開き直してください');
  var parts = req.parts || [], items = req.items || [];
  if (!items.length || !parts.length || parts.length > MAIL_PARTS_MAX) throw new Error('送るものがありません');

  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var folder = mailFolder_(), name = reqId + '.json';
    if (mailListAll_({ q: "'" + folder + "' in parents and name = '" + name + "' and trashed = false", fields: 'nextPageToken,files(id)' }).length) {
      return { ok: true, already: true };     // 同じ依頼がもう一度届いた。2通送らない
    }
    var byId = {};
    mailList(day).files.forEach(function (f) { byId[f.id] = f; });
    var list = items.map(function (x) {
      var f = byId[x.id];
      if (!f) throw new Error('チェック完了に見つからない指図書があります。開き直してください');
      return { no: f.no, to: f.to, range: f.range, qty: f.qty, photos: Math.max(0, Math.min(99, Number(x.photos) || 0)) };
    });
    var data = { v: 1, day: day, mode: setup.mode, items: list, parts: parts.map(function (p) { return { fileId: String(p.fileId), n: Number(p.n) || 0 }; }) };
    Drive.Files.create({
      name: name, parents: [folder],
      properties: { mailDay: day, mailState: 'wait', mailN: String(list.length), mailMode: setup.mode }
    }, Utilities.newBlob(JSON.stringify(data), 'application/json', name), { supportsAllDrives: true, fields: 'id' });
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}
