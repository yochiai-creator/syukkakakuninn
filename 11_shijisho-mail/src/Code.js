/**
 * 指図書アプリ(10_shijisho-pen)が置いた「表紙と写真」の PDF をメールで送る。
 *
 * アプリと別のプロジェクトにしてあるのは、メールの権限を足す承認でアプリと振り分けを止めないため。
 * 宛先は Recipients.js(Google 側だけにあり、リポジトリには入れない)で決まる。依頼の中身では変えられない。
 *
 * 初めに1回だけ、エディタで setup を実行して承認する。あとは5分おきに tick が動く。
 */
var PARENT_ID = '1iSYAN13NXaxaLkhVdEywcJkJ0YdVULBu';   // '001_【出荷】(10_shijisho-pen の SHELF_PARENT_ID と同じ)
var FOLDER_NAME = 'メール送信（アプリ用）';
var STUCK_MS = 30 * 60 * 1000;

/** 初めの1回。承認・フォルダ・5分おきのトリガー */
function setup() {
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'tick') ScriptApp.deleteTrigger(t);
  });
  ScriptApp.newTrigger('tick').timeBased().everyMinutes(5).create();
  tick();
}

function tick() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    var folder = folder_();
    announce_(folder);
    list_(folder, 'sending').forEach(function (f) {
      // 送っている途中で止まった。届いたかどうか分からないので、もう一度は送らない(2通届くのを防ぐ)
      if (Date.now() - new Date(f.properties.mailAt || f.createdTime).getTime() > STUCK_MS) {
        mark_(f.id, 'error', '途中で止まりました。送信済みメールを確かめてください');
      }
    });
    list_(folder, 'wait').forEach(function (f) { send_(folder, f); });
  } finally {
    lock.releaseLock();
  }
}

function folder_() {
  var parent = DriveApp.getFolderById(PARENT_ID), it = parent.getFoldersByName(FOLDER_NAME);
  return (it.hasNext() ? it.next() : parent.createFolder(FOLDER_NAME)).getId();
}

/** 試しか本番かと、宛先の表示名を、アプリの画面に出せるようにフォルダへ書いておく */
function announce_(folder) {
  var want = { mailMode: MAIL.mode === 'LIVE' ? 'LIVE' : 'TEST', mailTo: MAIL.mode === 'LIVE' ? MAIL.label : MAIL.testLabel };
  var now = Drive.Files.get(folder, { supportsAllDrives: true, fields: 'properties' }).properties || {};
  if (now.mailMode !== want.mailMode || now.mailTo !== want.mailTo) {
    Drive.Files.update({ properties: want }, folder, null, { supportsAllDrives: true });
  }
}

function list_(folder, state) {
  return Drive.Files.list({
    q: "'" + folder + "' in parents and trashed = false and mimeType = 'application/json'" +
       " and properties has { key='mailState' and value='" + state + "' }",
    fields: 'files(id,name,createdTime,properties)', orderBy: 'createdTime', pageSize: 50,
    supportsAllDrives: true, includeItemsFromAllDrives: true
  }).files || [];
}

function mark_(id, state, error) {
  // 目印の値は名前と合わせて 124 バイトまで
  Drive.Files.update({ properties: { mailState: state, mailAt: new Date().toISOString(), mailError: String(error || '').slice(0, 35) } },
                     id, null, { supportsAllDrives: true });
}

function send_(folder, f) {
  var sent = 0;
  try {
    var req = JSON.parse(DriveApp.getFileById(f.id).getBlob().getDataAsString('UTF-8'));
    // 画面が「試し」と出していた依頼は、あとで本番に切り替わっていても本番の宛先へは送らない
    var live = MAIL.mode === 'LIVE' && req.mode === 'LIVE';
    var to = live ? MAIL.to : Session.getEffectiveUser().getEmail();
    if (!to) throw new Error('宛先がありません');
    var files = req.parts.map(function (p) {
      var m = Drive.Files.get(p.fileId, { supportsAllDrives: true, fields: 'mimeType,parents,trashed' });
      if (m.trashed || m.mimeType !== 'application/pdf' || (m.parents || []).indexOf(folder) < 0) throw new Error('PDFが見つかりません');
      return p.fileId;
    });
    var mails = files.map(function (id, i) {
      var m = compose_(req, i, files.length, live);
      m.attachments = [DriveApp.getFileById(id).getBlob().setName(m.fileName)];
      return m;
    });
    mark_(f.id, 'sending');
    mails.forEach(function (m) {
      MailApp.sendEmail({ to: to, subject: m.subject, body: m.body, attachments: m.attachments, name: '野田組' });
      sent++;
    });
    mark_(f.id, 'sent');
    files.forEach(function (id) {      // PDF は送ったメールに付いているので片付ける(記録の JSON は残す)
      try { Drive.Files.update({ trashed: true }, id, null, { supportsAllDrives: true }); } catch (e) { console.warn(e.message); }
    });
  } catch (e) {
    console.error(f.name + ' ' + e.message);
    mark_(f.id, 'error', (sent ? sent + '通目まで送信済み。' : '') + e.message);
  }
}

function range_(r) {
  var m = String(r || '').match(/^([A-Z]+)(\d+)~([A-Z]+)(\d+)$/);
  return m ? m[1] + m[2] + '〜' + (m[1] === m[3] ? '' : m[3]) + m[4] : String(r || '');
}

/** 件名・本文・添付の名前 */
function compose_(req, i, n, live) {
  var d = String(req.day).split('.'), md = Number(d[1]) + '/' + Number(d[2]);
  var nth = n > 1 ? '（' + (i + 1) + '/' + n + '）' : '';
  // 分けて送るときは、その通に入っている分だけを本文に並べる(parts[].n = その PDF に入っている件数)
  var from = req.parts.slice(0, i).reduce(function (s, p) { return s + p.n; }, 0);
  var items = n > 1 ? req.items.slice(from, from + req.parts[i].n) : req.items;
  var photos = items.reduce(function (s, x) { return s + x.photos; }, 0);
  var lines = items.map(function (x) {
    return '・' + [x.no, x.to, range_(x.range), x.qty ? x.qty + '本' : '', x.photos ? '写真' + x.photos + '枚' : '写真なし'].filter(Boolean).join('　');
  });
  return {
    subject: (live ? '' : '【試し】') + '【出荷指図書・写真】' + md + '出荷分 ' + req.items.length + '件' + nth,
    body: MAIL.greeting + '\n\nいつもお世話になっております。\n' + md + '出荷分の出荷作業指図書（表紙）と現品の写真をお送りします。\n' +
      (n > 1 ? '容量が大きいため、' + n + '通に分けています（これは' + (i + 1) + '通目です）。\n' : '') +
      '\n' + (n > 1 ? '全' + req.items.length + '件のうち' : '全') + items.length + '件　写真' + photos + '枚\n' + lines.join('\n') + '\n\nよろしくお願いいたします。',
    fileName: '指図書表紙・写真_' + Number(d[1]) + '-' + Number(d[2]) + '出荷分' + (n > 1 ? '_' + (i + 1) + 'of' + n : '') + '.pdf'
  };
}
