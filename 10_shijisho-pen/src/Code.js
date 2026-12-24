/**
 * 指図書 書き込みアプリ — サーバー側
 *
 * 共有ドライブ内のPDFを開き、Apple Pencilで書き込んだ結果を
 * 上書き保存 / 別名保存する。
 *
 * 対象フォルダはサブフォルダを持てる。たとえば
 *   ◆容器種類別/
 *   ├── 30Ｋ/            … PDFが直接入っている
 *   └── 小型容器/
 *       ├── 10Ｋ/        … さらに1階層深い
 *       └── ２Ｋ/
 * のように深さがまちまちでも、たどって開ける。
 *
 * 必要な設定:
 *   1. サービス → Drive API (v3) を「Drive」という識別子で追加
 *   2. 下の DEFAULT_FOLDER_ID を対象フォルダに変更(アプリ内からも変更可)
 *   3. デプロイ → 新しいデプロイ → ウェブアプリ
 *      実行ユーザー: 自分 / アクセス: 組織内の全員
 */

// 出荷作業指図書が入っているルートフォルダ(◆容器種類別)
var DEFAULT_FOLDER_ID = '1qCpeKIO3gvPWkVDqXApVREDEiWKU_3D6';

// チェック完了PDFの保存先ルート(◆チェック完了)。
// この下に <年>年/<月>月 を作って振り分ける。
var DONE_FOLDER_ID = '1fbx7-m2RHcFSA66I7b0nk8UmjBJ8BlPE';

// サブフォルダ対応にあたりキー名を変えている。
// 以前の TARGET_FOLDER_ID に残っていた値は参照されなくなる。
var PROP_FOLDER = 'ROOT_FOLDER_ID';

// アプリの版。配布(clasp push / update-deployment)のたびに変える。
// 開いたままの古い画面が、新しい版のサーバーと話しているのに気づけるようにする(loadPdf が返し、アプリが比べる)
var APP_VERSION = '2026-12-24a';

var FOLDER_MIME = 'application/vnd.google-apps.folder';
var PDF_MIME    = 'application/pdf';

// 探索の上限(暴走防止)
var MAX_FOLDERS    = 300;  // 検索で下る最大フォルダ数
var MAX_HITS       = 200;  // 検索結果の最大件数
var MAX_LIST_PAGES = 10;   // 1フォルダあたりの最大ページ数
var MAX_DEPTH      = 10;   // パンくずをたどる最大段数

// 上書き・別名で保存したファイルに付ける目印(Drive のファイルのプロパティ)。
// チェック完了すると元ファイルはゴミ箱へ行くので、目印が付いていて
// ゴミ箱に無いものが「途中まで書いてまだチェック完了していない」もの。
// 振り分け(Sort.js)も、前から上書きしてあったコピーにこの目印を付ける。
var SAVED_PROP    = 'shijishoPen';
var SAVED_VALUE   = 'saved';
var SAVED_AT_PROP = 'shijishoPenAt';

function savedProps_(when) {
  var p = {};
  p[SAVED_PROP] = SAVED_VALUE;
  p[SAVED_AT_PROP] = (when || new Date()).toISOString();
  return p;
}

function isSaved_(f) {
  return !!(f.properties && f.properties[SAVED_PROP] === SAVED_VALUE);
}

/** 一覧に返す1ファイルぶん。途中保存かどうかも付ける。 */
function fileInfo_(f) {
  return {
    id: f.id,
    name: f.name,
    size: Number(f.size || 0),
    modified: f.modifiedTime,
    saved: isSaved_(f),
    savedAt: isSaved_(f) ? (f.properties[SAVED_AT_PROP] || f.modifiedTime) : '',
    rev: readInfo_(f.description)[INFO_PREV_DATE] || '',    // 訂正版なら前の版の出荷日
    qty: readInfo_(f.description)[INFO_QTY] || '',          // 日にちの一覧に出す本数と容器No.
    range: readInfo_(f.description)[INFO_RANGE] || '',
    hand: readInfo_(f.description)[INFO_HAND] || '',         // 手書きで書き直された出荷日(AI で読んだ)
    group: readInfo_(f.description)[INFO_GROUP] || ''        // グループNO(まとめて開くのに使う)
  };
}

var FILE_FIELDS = 'id,name,size,modifiedTime,mimeType,properties,parents,description';

/** 途中保存(上書き済みでチェック未完了)のファイルを探す条件 */
function savedQuery_() {
  return "properties has { key='" + SAVED_PROP + "' and value='" + SAVED_VALUE + "' }" +
         " and mimeType = '" + PDF_MIME + "' and trashed = false";
}


function doGet() {
  return HtmlService.createTemplateFromFile('Index')
    .evaluate()
    .setTitle('指図書 書き込み')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1, maximum-scale=1, user-scalable=no, viewport-fit=cover')
    .setXFrameOptionsMode(HtmlService.XFrameOptionsMode.ALLOWALL);
}

/**
 * アプリの「書きにくいときの記録を送る」から呼ばれる。
 * 棚('001_【出荷】/書き込みデータ（アプリ用）)の下の「ログ」に置く。
 */
function saveDiagLog(text) {
  var folder = DriveApp.getFolderById(childFolder_(shelfFolder_(), 'ログ'));
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
  var name = 'pen-log_' + Utilities.formatDate(new Date(), tz, 'yyyyMMdd_HHmmss') + '.txt';
  folder.createFile(name, String(text || '').slice(0, 2 * 1024 * 1024), 'text/plain');
  return name;
}

/** アプリの版と、新しくするときに開き直す URL(開いたままの古い画面が、配布した新しい版に気づくため) */
function appInfo() {
  var url = '';
  try { url = ScriptApp.getService().getUrl() || ''; } catch (e) { /* 取れなければ赤い帯だけ出す */ }
  return { ver: APP_VERSION, url: url };
}

function include(name) {
  return HtmlService.createHtmlOutputFromFile(name).getContent();
}


/* ---------------- 設定 ---------------- */

function getFolderId_() {
  var p = PropertiesService.getScriptProperties().getProperty(PROP_FOLDER);
  return p || DEFAULT_FOLDER_ID;
}

/** Driveのクエリ文字列に値を埋めるためのエスケープ。 */
function q_(s) {
  return String(s).replace(/\\/g, '\\\\').replace(/'/g, "\\'");
}

function setFolderId(folderId) {
  folderId = String(folderId || '').trim();

  // URLを貼られても拾えるようにする
  var m = folderId.match(/[-\w]{25,}/);
  if (m) folderId = m[0];
  if (!folderId) throw new Error('フォルダIDが空です');

  // 存在確認(ここで失敗すれば設定は変えない)
  Drive.Files.get(folderId, { supportsAllDrives: true, fields: 'id,name' });

  PropertiesService.getScriptProperties().setProperty(PROP_FOLDER, folderId);
  return getFolderInfo();
}

function getFolderInfo() {
  var id = getFolderId_();
  var f = Drive.Files.get(id, { supportsAllDrives: true, fields: 'id,name' });
  return { id: f.id, name: f.name };
}


/* ---------------- 一覧(1階層ぶん) ---------------- */

/**
 * フォルダの中身を返す。サブフォルダとPDFを分けて返し、
 * ルートまでのパンくずも添える。
 * @param {string} folderId 省略時はルートフォルダ
 */
function listFolder(folderId) {
  var root = getFolderId_();
  var id = String(folderId || '').trim() || root;

  var meta = folderMeta_(id);
  if (meta.mimeType !== FOLDER_MIME) throw new Error('フォルダではありません: ' + meta.name);

  var folders = [], files = [];
  var token = null, pages = 0;

  do {
    var res = Drive.Files.list({
      q: "'" + q_(id) + "' in parents and trashed = false" +
         " and (mimeType = '" + FOLDER_MIME + "' or mimeType = '" + PDF_MIME + "')",
      orderBy: 'folder,modifiedTime desc',
      pageSize: 200,
      pageToken: token || undefined,
      fields: 'nextPageToken,files(' + FILE_FIELDS + ')',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });

    (res.files || []).forEach(function (f) {
      if (f.mimeType === FOLDER_MIME) {
        folders.push({ id: f.id, name: f.name });
      } else {
        files.push(fileInfo_(f));
      }
    });

    token = res.nextPageToken;
  } while (token && ++pages < MAX_LIST_PAGES);

  return {
    id: meta.id,
    name: meta.name,
    isRoot: id === root,
    breadcrumb: breadcrumb_(meta, root),
    folders: folders,
    files: files
    // 途中保存の数は savedCount() で別に取る(一覧を先に出すため)
  };
}

/**
 * その出荷日の指図書のうち、もうチェック完了しているものの依頼No.(一覧表の書き方「26-70499-0-4」)。
 * アプリが作業指示一覧表を開いたとき、その行の確認欄に自動でチェックを入れるのに使う。
 * @param {string} dayKey '26.12.18'
 */
function doneOrdersFor(dayKey) {
  if (!/^\d{2}\.\d{2}\.\d{2}$/.test(String(dayKey))) return [];
  var ym = doneMonthOf_(dayKey + '_');
  var yid = findFolderCached_(DONE_FOLDER_ID, ym.y + '年');
  var mid = yid && findFolderCached_(yid, ym.m + '月');
  if (!mid) return [];
  var ids = [mid];
  var res = Drive.Files.list(withSavedScope_({
    q: "'" + mid + "' in parents and mimeType = '" + FOLDER_MIME + "' and trashed = false",
    fields: 'files(id)', pageSize: 100, supportsAllDrives: true, includeItemsFromAllDrives: true
  }));
  (res.files || []).forEach(function (f) { ids.push(f.id); });
  var out = {}, token = null;
  do {
    var r = Drive.Files.list(withSavedScope_({
      q: '(' + ids.map(function (id) { return "'" + id + "' in parents"; }).join(' or ') + ") and trashed = false" +
         " and name contains '" + q_(dayKey + '_') + "'",
      fields: 'nextPageToken,files(name)', pageSize: 1000, pageToken: token || undefined,
      supportsAllDrives: true, includeItemsFromAllDrives: true
    }));
    (r.files || []).forEach(function (f) {
      var m = String(f.name).match(/^(\d{2}\.\d{2}\.\d{2})_(\d{2}-\d+-\d+)(?:\((\d+)\))?_/);
      if (m && m[1] === dayKey) out[m[2] + '-' + Number(m[3] || 1)] = true;
    });
    token = r.nextPageToken;
  } while (token);
  return Object.keys(out);
}

/** 途中保存の総数。一覧と並べて呼ばれ、届いたら一番上に出す */
function savedCount() {
  return countSaved_();
}

/**
 * フォルダの名前・親・種類。1時間覚えておく(パンくずをたどるたびに
 * 親を1つずつ問い合わせないように)。
 */
function folderMeta_(id) {
  var cache = CacheService.getScriptCache();
  var hit = cache.get('fmeta:' + id);
  if (hit) return JSON.parse(hit);
  var m = Drive.Files.get(id, { supportsAllDrives: true, fields: 'id,name,parents,mimeType' });
  var keep = { id: m.id, name: m.name, parents: m.parents || [], mimeType: m.mimeType };
  cache.put('fmeta:' + id, JSON.stringify(keep), 60 * 60);
  return keep;
}

/** 途中保存のファイルが全部で何件あるか。一覧の一番上に出す。 */
function countSaved_() {
  try {
    var res = Drive.Files.list(withSavedScope_({
      q: savedQuery_(),
      pageSize: 200,
      fields: 'files(id)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    }));
    return (res.files || []).length;
  } catch (e) {
    return 0;          // 数えられなくても一覧は出す
  }
}

/**
 * 途中保存を探す範囲。指図書のある共有ドライブだけに絞る(全ドライブを
 * 探すと、ドライブが増えるほど一覧を開くのが遅くなる)。
 * 共有ドライブでなければ今までどおり全体を探す。
 */
function withSavedScope_(opts) {
  var props = PropertiesService.getScriptProperties();
  var key = 'DRIVE_ID:' + getFolderId_();
  var driveId = props.getProperty(key);
  if (driveId === null) {
    try {
      driveId = Drive.Files.get(getFolderId_(), { supportsAllDrives: true, fields: 'driveId' }).driveId || '';
    } catch (e) { driveId = ''; }
    props.setProperty(key, driveId);
  }
  if (driveId) { opts.corpora = 'drive'; opts.driveId = driveId; }
  else opts.corpora = 'allDrives';
  return opts;
}

/**
 * 途中保存のファイルを全部返す。どのフォルダにあるかも付ける。
 * 出荷日を過ぎて '004_要確認 へ移ったものも含む(見落としやすいので)。
 */
function listSavedPdfs() {
  var out = [], token = null, pages = 0, folderName = {};

  do {
    var res = Drive.Files.list(withSavedScope_({
      q: savedQuery_(),
      orderBy: 'modifiedTime desc',
      pageSize: 200,
      pageToken: token || undefined,
      fields: 'nextPageToken,files(' + FILE_FIELDS + ')',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    }));

    (res.files || []).forEach(function (f) {
      var info = fileInfo_(f);
      var pid = (f.parents || [])[0];
      if (pid) {
        if (!(pid in folderName)) {
          try {
            folderName[pid] = Drive.Files.get(pid, { supportsAllDrives: true, fields: 'name' }).name;
          } catch (e) { folderName[pid] = ''; }
        }
        info.folder = folderName[pid];
      }
      out.push(info);
    });

    token = res.nextPageToken;
  } while (token && ++pages < MAX_LIST_PAGES);

  return out;
}

/** ルートフォルダまで親をたどる。ルート外にいる場合は現在地だけ返す。 */
function breadcrumb_(meta, root) {
  var crumb = [{ id: meta.id, name: meta.name }];
  var cur = meta, depth = 0;

  while (cur.id !== root && depth++ < MAX_DEPTH) {
    var pid = (cur.parents || [])[0];
    if (!pid) break;
    try {
      cur = folderMeta_(pid);
    } catch (e) {
      break; // 共有ドライブの上限などで親を取れない場合はそこで打ち切る
    }
    crumb.unshift({ id: cur.id, name: cur.name });
    if (cur.id === root) break;
  }
  return crumb;
}

/** 後方互換: ルート直下のPDFだけを返す。 */
function listPdfs() {
  return listFolder('').files;
}


/* ---------------- 日にちごとのまとめ(容器サイズ横断) ---------------- */

/** '26.10.26' → 20261026 */
function dayNum_(key) {
  var p = String(key).split('.');
  return Number('20' + p[0] + p[1] + p[2]);
}

/** 作業指示一覧表のコピー(26.10.26_作業指示一覧表.pdf)か。指図書の一覧や片付けには入れない */
var WORK_LIST_WORD = '作業指示一覧';
function isWorkListName_(name) {
  return String(name).indexOf(WORK_LIST_WORD) >= 0;
}

/** 1日ぶんの行を、容器サイズ → 依頼No. の順に並べる */
function workRowsOf_(got) {
  var list = [];
  Object.keys(got || {}).forEach(function (p) { list.push(got[p]); });
  return list.sort(function (a, b) {
    return (a.kg || 999) - (b.kg || 999) || (a.no < b.no ? -1 : a.no > b.no ? 1 : 0);
  });
}

/**
 * 作業指示一覧の元。容器種類別・要確認/出荷日超過・チェック完了(今月以降)の
 * コピーをまとめて読み、出荷日ごと・指図書ごとの行にする。
 * 作業指示一覧のPDFそのものは workLists に分けて返す(行には入れない)。
 */
function workIndex_() {
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
  var today = Number(Utilities.formatDate(new Date(), tz, 'yyyyMMdd'));
  var NAME = /^(\d{2})\.(\d{2})\.(\d{2})_([^_]+)_(.+?)\.pdf$/i;
  var LIST = /^(\d{2}\.\d{2}\.\d{2})_作業指示一覧/;

  var places = {};
  var index = buildSizeIndex_(getFolderId_());
  Object.keys(index).forEach(function (kg) {
    places[index[kg].id] = { kg: Number(kg), done: false, id: index[kg].id, name: index[kg].path.split('/').pop() };
  });
  places[overdueFolderId_()] = { kg: 0, done: false, overdue: true };
  // 一覧に出すのは今日以降の日なので、チェック完了は出荷日が今月以降の月だけ読む
  checkedFolders_(true).forEach(function (fo) { places[fo.id] = { kg: fo.kg, done: true }; });

  // フォルダごとに問い合わせず、まとめて読む
  var byPlace = {}, workLists = [];
  listPdfMetaIn_(Object.keys(places)).forEach(function (f) {
    var pid = (f.parents || []).filter(function (p) { return places[p]; })[0];
    if (!pid) return;
    if (isWorkListName_(f.name)) {
      var lm = f.name.match(LIST);
      if (lm) workLists.push({ id: f.id, name: f.name, key: lm[1], kg: places[pid].kg, done: places[pid].done,
                               folder: pid, description: f.description || '', saved: isSaved_(f) });
      return;
    }
    (byPlace[pid] = byPlace[pid] || []).push(f);
  });

  // 品名が読めていない行のサイズを容器No. の頭から引くための対応表
  var known = [];
  Object.keys(byPlace).forEach(function (pid) {
    if (places[pid].kg) byPlace[pid].forEach(function (f) { known.push({ description: f.description, kg: places[pid].kg }); });
  });
  var prefixKg = learnPrefixKg_(known);

  var days = {}, rows = {};
  Object.keys(byPlace).forEach(function (pid) {
    var pl = places[pid];
    byPlace[pid].forEach(function (f) {
      var m = f.name.match(NAME);
      if (!m) return;
      var key = m[1] + '.' + m[2] + '.' + m[3];
      var n = dayNum_(key);
      var prefix = key + '_' + m[4];
      var st = pl.done ? 'done' : isSaved_(f) ? 'saved' : 'todo';

      // 一覧に出す日: 今日以降と、まだ終わっていないものが残る日
      if (n >= today || !pl.done) {
        var d = days[key] = days[key] || { key: key, count: 0, done: 0, seen: {} };
        if (!d.seen[prefix]) { d.seen[prefix] = true; d.count++; }
        if (pl.done && !d.seen['done:' + prefix]) { d.seen['done:' + prefix] = true; d.done++; }
      }

      if (!rows[key]) rows[key] = {};
      var info = readInfo_(f.description);
      var kg = pl.kg || sizeFromInfo_(info, prefixKg);
      var row = {
        id: f.id, no: m[4], to: m[5].replace(/_書込(_\d+)?$/, '').replace(/_\d+$/, ''), kg: kg,
        qty: info[INFO_QTY] || '', range: info[INFO_RANGE] || '', time: info[INFO_TIME] || '',
        item: info[INFO_ITEM] || '', status: st, overdue: !!pl.overdue,
        rev: info[INFO_PREV_DATE] || ''
      };
      var have = rows[key][prefix];
      // 同じ指図書が2か所にあるときは、完了 > 途中保存 > 未 の順で表に出す
      var rank = { done: 3, saved: 2, todo: 1 };
      if (!have) { rows[key][prefix] = row; }
      else if (rank[st] > rank[have.status]) {
        ['qty', 'range', 'time', 'item', 'kg', 'rev'].forEach(function (k) { if (!row[k]) row[k] = have[k]; });
        rows[key][prefix] = row;
      } else {
        ['qty', 'range', 'time', 'item', 'kg', 'rev'].forEach(function (k) { if (!have[k]) have[k] = row[k]; });
      }
    });
  });

  var dayList = Object.keys(days).map(function (k) {
    return { key: k, count: days[k].count, done: days[k].done };
  }).sort(function (a, b) { return dayNum_(a.key) - dayNum_(b.key); });

  return { today: today, days: days, dayList: dayList, rows: rows, workLists: workLists, sizeIndex: index };
}

/** 品名 '新軽量47L (20kg)' から 20。読めなければ 0 */
function sizeFromItem_(item) {
  if (/貯槽/.test(String(item || ''))) return BULK_KG;
  var m = String(item || '').match(/(\d{1,3})\s*kg/i);
  if (m) return Number(m[1]);
  m = String(item || '').match(/(\d{1,3})\s*L/);
  return m && LITER_TO_KG[Number(m[1])] || 0;
}


/* ---------------- 検索(サブフォルダ横断) ---------------- */

/**
 * ルートフォルダ配下をすべて辿ってファイル名で検索する。
 * @param {string} keyword
 */
function searchPdfs(keyword) {
  keyword = String(keyword || '').trim();
  if (!keyword) return [];

  var root = getFolderId_();
  var ids = collectFolderIds_(root);

  var out = [], seen = {};

  for (var i = 0; i < ids.length && out.length < MAX_HITS; i += 20) {
    var parents = ids.slice(i, i + 20).map(function (p) {
      return "'" + q_(p) + "' in parents";
    }).join(' or ');

    var res = Drive.Files.list({
      q: '(' + parents + ") and mimeType = '" + PDF_MIME + "' and trashed = false" +
         " and name contains '" + q_(keyword) + "'",
      orderBy: 'modifiedTime desc',
      pageSize: 100,
      fields: 'files(' + FILE_FIELDS + ')',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });

    (res.files || []).forEach(function (f) {
      if (seen[f.id]) return;
      seen[f.id] = true;
      out.push(fileInfo_(f));
    });
  }

  out.sort(function (a, b) { return a.modified < b.modified ? 1 : -1; });
  return out.slice(0, MAX_HITS);
}

/** ルートとその配下のフォルダIDを幅優先で集める。 */
function collectFolderIds_(root) {
  var ids = [root], queue = [root];

  while (queue.length && ids.length < MAX_FOLDERS) {
    var parents = queue.splice(0, 20).map(function (p) {
      return "'" + q_(p) + "' in parents";
    }).join(' or ');

    var res = Drive.Files.list({
      q: '(' + parents + ") and mimeType = '" + FOLDER_MIME + "' and trashed = false",
      pageSize: 200,
      fields: 'files(id)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });

    (res.files || []).forEach(function (f) {
      if (ids.length >= MAX_FOLDERS) return;
      ids.push(f.id);
      queue.push(f.id);
    });
  }
  return ids;
}


/* ---------------- 読み込み ---------------- */

function loadPdf(fileId) {
  // 一回限りの後始末が決まっているファイルなら、開く前に済ませる(OneOff.js。エディタで実行しなくても直る)
  try { fixOnLoad_(fileId); } catch (eFix) { console.warn('後始末に失敗: ' + fileId + ' ' + eFix.message); }
  // 名前・種類・目印・指紋を1回で取る
  var meta = Drive.Files.get(fileId, {
    supportsAllDrives: true, fields: 'id,name,mimeType,properties,md5Checksum,description,trashed,modifiedTime,parents'
  });
  if (meta.mimeType !== PDF_MIME) throw new Error('PDFではありません: ' + meta.name);
  // ゴミ箱のもの(チェック完了して元を片付けたもの)は開かない。一覧に残って見えても、未チェックとして書き込ませない
  if (meta.trashed) throw new Error('チェック完了済み(ゴミ箱)です。一覧を開き直してください: ' + meta.name);

  // 作業指示一覧表の訂正版で、まだ前の版のチェックを写していなければ、それも渡す(アプリで写す)
  if (isWorkListName_(meta.name)) {
    var carry = workListCarry_(meta);
    if (carry) {
      return {
        id: fileId,
        name: meta.name,
        data: Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes()),
        carry: carry
      };
    }
  }

  // 訂正版で、まだ前の版をつないでいなければ、前の版も渡す(アプリでつなぐ)
  var prev = previousVersionsToMerge_(meta);
  if (prev.length) {
    return {
      id: fileId,
      name: meta.name,
      data: Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes()),
      prev: prev,
      work: workOf_(meta.description)    // 前の版をつなぐときも、入れてあった特別作業を持ち越す
    };
  }

  // 棚に書き込み前のPDFと書き込みの一覧があれば、そちらを返す。
  // 書き込みが焼き込まれたファイル本体は送らない(そのぶん速い)。
  // 一度も保存していないファイル(途中保存の印なし)は棚を探さない。
  var shelf = isSaved_(meta) ? readShelf_(meta) : null;
  var work = workOf_(meta.description);     // 上書き保存のときに入れた作業量(開き直しても残す)
  if (shelf) {
    return {
      id: fileId,
      name: meta.name,
      data: Utilities.base64Encode(shelf.base.getBytes()),
      marks: shelf.marks,
      pages: shelf.pages,
      photos: shelf.photos,       // 途中保存のときに撮ってあった現品の写真(JPEG base64)
      work: work,
      savedAt: meta.modifiedTime, // アプリの下書き(端末に控えた未保存の書き込み)がこれより古ければ使わない
      addedRows: addedRowsOf_(meta),  // 一覧表の訂正版で増えた行(アプリが赤く囲む)
      ver: APP_VERSION,
      done: doneAlready_(meta)    // もうチェック完了にあれば知らせる(二重のチェックを防ぐ)
    };
  }

  return {
    id: fileId,
    name: meta.name,
    data: Utilities.base64Encode(DriveApp.getFileById(fileId).getBlob().getBytes()),
    work: work,
    savedAt: meta.modifiedTime,
    addedRows: addedRowsOf_(meta),
    ver: APP_VERSION,
    done: doneAlready_(meta)
  };
}

/** 一覧表の訂正版で増えた行の依頼No.(説明欄の 追加行:)。無ければ '' */
function addedRowsOf_(meta) {
  if (!isWorkListName_(meta.name)) return '';
  return readInfo_(meta.description)[WL_ADDED] || '';
}

/**
 * この指図書(同じ 日付_依頼No_ の名前)が、もう ◆チェック完了 にあるか。あれば {name, at} を返す。
 * 30689-0(1) は 11/10 にチェック完了したあと 11/26 にまたコピーされ、11/30 にもう一度チェックされた。
 * 開いたときに知らせて、同じものを二度チェックしないようにする。読めないときは null(開くのは止めない)
 */
function doneAlready_(meta) {
  try {
    var m = String(meta.name).match(/^((\d{2}\.\d{2}\.\d{2})_(\d{2}-\d+-\d+)(?:\(\d+\))?_)/);
    if (!m || isWorkListName_(meta.name)) return null;
    var ym = doneMonthOf_(meta.name);
    var yid = findFolderCached_(DONE_FOLDER_ID, ym.y + '年');
    var mid = yid && findFolderCached_(yid, ym.m + '月');
    if (!mid) return null;
    var folders = [mid], sid = findFolderCached_(mid, doneSizeName_(meta));
    if (sid) folders.push(sid);
    // name contains は名前の頭からしか当たらない(途中の「26-61151-0」では当たらず、ずっと見つけられていなかった)。
    // 頭の「26.12.21_26-61151-0」で探す。共有ドライブの中だけを探す(全体を探すと取りこぼすことがある)
    var res = Drive.Files.list(withSavedScope_({
      q: '(' + folders.map(function (id) { return "'" + id + "' in parents"; }).join(' or ') +
         ") and trashed = false and name contains '" + q_(m[2] + '_' + m[3]) + "'",
      fields: 'files(id,name,createdTime)', pageSize: 50,
      supportsAllDrives: true, includeItemsFromAllDrives: true
    }));
    var hit = (res.files || []).filter(function (f) { return f.name.indexOf(m[1]) === 0; })[0];
    if (!hit) return null;
    var tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
    return { name: hit.name, at: Utilities.formatDate(new Date(hit.createdTime), tz, 'M/d H:mm') };
  } catch (e) {
    console.warn('チェック完了の有無を確かめられませんでした: ' + meta.name + ' ' + e.message);
    return null;
  }
}

/** 説明欄の作業量。行が無ければ null */
function workOf_(desc) {
  var info = readInfo_(desc);
  var has = INFO_WORK_NUM_KEYS.concat([INFO_EXTRA, INFO_EXTRA_QTY]).some(function (k) { return k in info; });
  if (!has) return null;
  var w = {};
  INFO_WORK_NUM_KEYS.concat([INFO_EXTRA_QTY]).forEach(function (k) { w[k] = Number(info[k]) || 0; });
  w[INFO_EXTRA] = info[INFO_EXTRA] && info[INFO_EXTRA] !== '内容なし' ? info[INFO_EXTRA] : '';
  return w;
}


/* ---------------- 棚(書き込みを後から直すためのデータ) ----------------
 *
 * 保存したPDFでは書き込みが画像として焼き込まれるので、そのままでは
 * 開き直したときに1つずつ直せない。そこで上書き・別名で保存するとき、
 *   <ファイルID>.base.pdf    書き込む前のPDF
 *   <ファイルID>.marks.json  書き込みの一覧
 * を '001_【出荷】/書き込みデータ（アプリ用） に置いておき、開くときに使う。
 *
 * 書き込む前のPDFは、初めて上書きするときに、上書き前の中身をこちらで
 * 写しておく。タブレットからは送らない。
 * 一覧には保存したファイルの指紋(md5)を入れておき、開くときに今の
 * ファイルと食い違っていたら(アプリの外で差し替えられた)棚は使わない。
 * チェック完了したら棚の2つもゴミ箱へ移す。
 */
var SHELF_PARENT_ID = '1iSYAN13NXaxaLkhVdEywcJkJ0YdVULBu';   // '001_【出荷】
var SHELF_NAME      = '書き込みデータ（アプリ用）';
var PROP_SHELF      = 'SHELF_FOLDER_ID';
var SHELF_VERSION   = 1;

// 棚の2つの ID は、保存したファイル自身のプロパティにも持たせる。
// こうすると開く・保存するときに棚を名前で探さずに済む(以前のものは名前で探す)。
var SHELF_BASE_PROP  = 'shelfBase';
var SHELF_MARKS_PROP = 'shelfMarks';

function shelfFolder_() {
  // 確かめるのは6時間に1回。毎回フォルダの有無を問い合わせない
  var cache = CacheService.getScriptCache();
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PROP_SHELF);
  if (id && cache.get('shelf-ok:' + id)) return id;
  if (id) {
    try {
      if (!DriveApp.getFolderById(id).isTrashed()) { cache.put('shelf-ok:' + id, '1', 6 * 60 * 60); return id; }
    } catch (e) { /* 作り直す */ }
  }
  id = childFolder_(SHELF_PARENT_ID, SHELF_NAME);
  props.setProperty(PROP_SHELF, id);
  cache.put('shelf-ok:' + id, '1', 6 * 60 * 60);
  return id;
}

function shelfNames_(fileId) {
  return { base: fileId + '.base.pdf', marks: fileId + '.marks.json' };
}

/**
 * 棚にあるそのファイルの2つ。{ base: {id}, marks: {id} } の形。無いものは入らない。
 * meta(ファイルのプロパティ)に ID があればそれを使い、無ければ名前で探す。
 */
function shelfFiles_(fileId, meta) {
  var pr = (meta && meta.properties) || {};
  if (pr[SHELF_BASE_PROP] && pr[SHELF_MARKS_PROP]) {
    return { base: { id: pr[SHELF_BASE_PROP] }, marks: { id: pr[SHELF_MARKS_PROP] } };
  }
  var n = shelfNames_(fileId);
  var res = Drive.Files.list({
    q: "(name = '" + q_(n.base) + "' or name = '" + q_(n.marks) + "')" +
       " and '" + q_(shelfFolder_()) + "' in parents and trashed = false",
    fields: 'files(id,name)',
    pageSize: 10,
    supportsAllDrives: true,
    includeItemsFromAllDrives: true
  });
  var out = {};
  (res.files || []).forEach(function (f) {
    if (f.name === n.base) out.base = f;
    if (f.name === n.marks) out.marks = f;
  });
  return out;
}

/** 棚から読む。使えないとき(無い・壊れている・外で差し替えられた)は null */
function readShelf_(meta) {
  try {
    var got = shelfFiles_(meta.id, meta);
    if (!got.base || !got.marks) return null;

    var data = JSON.parse(DriveApp.getFileById(got.marks.id).getBlob().getDataAsString('UTF-8'));
    if (!data || data.v !== SHELF_VERSION || !data.marks) return null;
    if (!data.md5 || data.md5 !== meta.md5Checksum) return null;   // 外で差し替えられた

    return { base: DriveApp.getFileById(got.base.id).getBlob(), marks: data.marks, pages: data.pages,
             photos: data.photos || [] };
  } catch (e) {
    console.warn('棚を読めませんでした: ' + meta.id + ' ' + e.message);
    return null;
  }
}

/** 棚のファイルがあって、ゴミ箱にも入っていないか */
function shelfAlive_(id) {
  try {
    return !Drive.Files.get(id, { supportsAllDrives: true, fields: 'id,trashed' }).trashed;
  } catch (e) {
    return false;
  }
}

/**
 * 訂正版の前の版を、新しい方から順に返す。前の版がさらに訂正版で、
 * まだつないでいなければ、その前もたどる(3つまで)。
 * 前の版がゴミ箱にあっても30日は読める。消えていたらそこで止める。
 * @return {Array<{date:string, state:string, data:string}>}
 */
function previousVersionsToMerge_(meta) {
  var out = [];
  var info = readInfo_(meta.description);
  if (!info[INFO_PREV] || info[INFO_MERGED]) return out;
  for (var i = 0; i < 3 && info[INFO_PREV]; i++) {
    try {
      var bytes = DriveApp.getFileById(info[INFO_PREV]).getBlob().getBytes();
      out.push({ date: info[INFO_PREV_DATE] || '', state: info[INFO_PREV_STATE] || '',
                 data: Utilities.base64Encode(bytes) });
      var next = readInfo_(Drive.Files.get(info[INFO_PREV],
                   { supportsAllDrives: true, fields: 'description' }).description);
      if (next[INFO_MERGED]) break;          // その版はもう前の版を含んでいる
      info = next;
    } catch (e) {
      break;
    }
  }
  return out;
}

/** 保存する中身の md5。Drive の md5Checksum と同じ形(小文字16進) */
function md5Hex_(bytes) {
  return Utilities.computeDigest(Utilities.DigestAlgorithm.MD5, bytes).map(function (b) {
    return ((b + 256) % 256).toString(16).replace(/^(.)$/, '0$1');
  }).join('');
}

/** 棚に1つ置く。同じ名前があれば中身を入れ替える */
function shelfPut_(name, blob, existing) {
  if (existing) {
    try {
      // ゴミ箱に入れられていたら戻す。消えていたら作り直す
      Drive.Files.update({ trashed: false }, existing.id, blob, { supportsAllDrives: true });
      return existing.id;
    } catch (e) { /* 下で作る */ }
  }
  return Drive.Files.create({ name: name, parents: [shelfFolder_()] }, blob,
                            { supportsAllDrives: true }).id;
}

/**
 * 書き込む前のPDFを返す。
 *   file     今のファイルの中身がそれ(まだ棚に無い・棚が使えなかった)
 *   shelf    もう棚にある
 *   embedded 以前の方式で PDF の中に入っていた。アプリが送ってくる
 * shelf なのに棚に無いときは NEED_BASE を投げ、アプリに送り直してもらう。
 */
function baseBlob_(req) {
  if (req.baseSource === 'embedded' || req.base) {
    if (!req.base) throw new Error('NEED_BASE');
    return Utilities.newBlob(Utilities.base64Decode(req.base), PDF_MIME, 'base.pdf');
  }
  if (req.baseSource === 'shelf') {
    var got = shelfFiles_(req.fileId, req.meta_);
    if (!got.base) throw new Error('NEED_BASE');
    try { return DriveApp.getFileById(got.base.id).getBlob(); }
    catch (e) { throw new Error('NEED_BASE'); }     // 棚から消えていた
  }
  return DriveApp.getFileById(req.fileId).getBlob();
}

/**
 * 書き込みの一覧を棚に置く。保存したファイルの指紋も入れる。置いた ID を返す。
 * photos: 途中保存のときに撮ってあった現品の写真(JPEG base64 の配列)。PDF本体には入れず、
 * 開き直したときにアプリへ戻す(写真がPDFに入るのはチェック完了のときだけ)。
 */
function putShelfMarks_(targetId, marksJson, md5, existing, photos) {
  var m = JSON.parse(marksJson || '{}');
  var body = JSON.stringify({
    v: SHELF_VERSION,
    pages: m.pages,
    marks: m.marks || {},
    photos: photos || [],
    md5: md5,
    savedAt: new Date().toISOString()
  });
  return shelfPut_(shelfNames_(targetId).marks,
                   Utilities.newBlob(body, 'application/json', 'marks.json'), existing);
}

/** チェック完了したファイルの棚の2つをゴミ箱へ */
function trashShelf_(fileId, meta) {
  try {
    // 一度も保存していなければ棚は無い(チェック完了した一覧表は、目印は無いが棚の ID がある)
    var pr = (meta && meta.properties) || {};
    if (meta && !isSaved_(meta) && !pr[SHELF_BASE_PROP]) return;
    var got = shelfFiles_(fileId, meta);
    [got.base, got.marks].forEach(function (f) {
      if (f) Drive.Files.update({ trashed: true }, f.id, null, { supportsAllDrives: true });
    });
  } catch (e) {
    console.warn('棚を片付けられませんでした: ' + fileId + ' ' + e.message);
  }
}


/* ---------------- 保存 ---------------- */

/**
 * 書き込み済みPDFを保存する。
 * @param {Object} req
 *   req.fileId   元ファイルのID
 *   req.data     base64のPDF
 *   req.mode     'overwrite' | 'copy' | 'done'
 *   req.marks    書き込みの一覧(JSON 文字列)。上書き・別名のとき
 *   req.baseSource  書き込む前のPDFのありか 'file' | 'shelf' | 'embedded'
 *   req.base     書き込む前のPDF(base64)。embedded のときだけ
 *   req.work     チェック完了のときに入れた作業量(指図書だけ)。説明欄に足す(withWork_)
 *   req.photos   上書き・別名のとき、撮ってあった現品の写真(JPEG base64 の配列)。棚に置く
 * @return {Object} 保存結果
 */
function savePdf(req) {
  // 後始末でページを足したファイルを、開いたままの古い画面が上書きしてきたら、書き込みを新しい並びに直す(OneOff.js)
  try { staleFixGuard_(req); } catch (eG) { console.warn('後始末の守りに失敗: ' + eG.message); }
  var bytes = Utilities.base64Decode(req.data);

  // 元のファイルの情報を1回で取る(棚の ID もプロパティに入っている)
  var original = Drive.Files.get(req.fileId, {
    supportsAllDrives: true,
    fields: 'id,name,parents,description,properties'
  });
  req.meta_ = original;

  var blob = Utilities.newBlob(bytes, PDF_MIME, original.name);
  var md5 = md5Hex_(bytes);

  if (req.mode === 'merge') {
    // 訂正版に前の版のページをつないだもの。中身を差し替え、つないだ印を付ける。
    // 書き込みではないので途中保存の印は付けない
    var inf = readInfo_(original.description);
    inf[INFO_MERGED] = '済';
    Drive.Files.update({ description: writeInfo_(inf) }, req.fileId, blob,
                       { supportsAllDrives: true, fields: 'id' });
    return { id: req.fileId, name: original.name, mode: 'merge' };
  }

  if (req.mode === 'overwrite') {
    // 上書きする前に、書き込む前のPDFを棚に置く(file のときは今の中身がそれ)
    var got = shelfFiles_(req.fileId, original);
    var baseOk = req.baseSource === 'shelf' && got.base && shelfAlive_(got.base.id);
    if (!baseOk) {
      got.base = { id: shelfPut_(shelfNames_(req.fileId).base, baseBlob_(req), got.base) };
    }
    // 一覧は先に置く。指紋は手元で計算できるので、ファイルの更新を待たない
    got.marks = { id: putShelfMarks_(req.fileId, req.marks, md5, got.marks, req.photos) };

    var props = savedProps_();
    props[SHELF_BASE_PROP] = got.base.id;
    props[SHELF_MARKS_PROP] = got.marks.id;
    var upMeta = { properties: props };
    // 作業量を入れてあれば、途中保存のコピーの説明欄にも残す(開き直したとき戻す。完了日時はまだ付けない)
    if (req.work && !isWorkListName_(original.name)) upMeta.description = withWork_(original.description, req.work, true);
    var updated = Drive.Files.update(upMeta, req.fileId, blob,
                                     { supportsAllDrives: true, fields: 'id,md5Checksum' });
    if (updated.md5Checksum && updated.md5Checksum !== md5) {
      putShelfMarks_(req.fileId, req.marks, updated.md5Checksum, got.marks, req.photos);   // 念のため合わせる
    }
    if (req.carry) afterWorkListCarry_(req.fileId, req.addedRows);    // 一覧表の訂正版にチェックを写した
    return {
      id: updated.id,
      name: original.name,
      url: fileUrl_(updated.id),
      mode: 'overwrite'
    };
  }

  if (req.mode === 'done') {
    // 一覧表は、完了したあとも訂正版へチェックを写せるよう、書き込む前のPDFを先に取っておく
    var wl = isWorkListName_(original.name);
    var wlBase = wl && req.marks ? baseBlob_(req) : null;
    // 指図書は、現場で入れた作業量を説明欄に足してから完了フォルダへ作る
    // (saveDone_ が original.description をそのまま引き継ぐ)
    if (!wl && req.work) original.description = withWork_(original.description, req.work);
    var done = saveDone_(req.fileId, original, blob);
    if (done.already) return done;           // 先のチェック完了で片付けまで済んでいる
    trashShelf_(req.fileId, original);
    if (wl) afterWorkListDone_(done, original, wlBase, req.marks);
    return done;
  }

  var base = baseBlob_(req);      // 作る前に取る(file のときは元ファイルの今の中身)

  // 名前を決めてから作るまでは、ほかの保存と重ならないようにする
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var srcParent = (original.parents || [])[0];
    var newName = original.name.replace(/\.pdf$/i, '') + '_書込.pdf';
    if (srcParent) newName = uniqueName_(srcParent, newName);
    blob.setName(newName);

    var created = Drive.Files.create(
      { name: newName, parents: original.parents, properties: savedProps_(),
        description: original.description || '' },
      blob,
      { supportsAllDrives: true, fields: 'id,md5Checksum' }
    );
  } finally {
    lock.releaseLock();
  }

  var cp = savedProps_();
  cp[SHELF_BASE_PROP] = shelfPut_(shelfNames_(created.id).base, base, null);
  cp[SHELF_MARKS_PROP] = putShelfMarks_(created.id, req.marks, created.md5Checksum || md5, null, req.photos);
  Drive.Files.update({ properties: cp }, created.id, null, { supportsAllDrives: true });

  return {
    id: created.id,
    name: newName,
    url: fileUrl_(created.id),
    mode: 'copy'
  };
}

/**
 * チェック完了として保存する。
 * ◆チェック完了/<今年>年/<今月>月 に書き込み済みPDFを作り、
 * それが確実に出来てから元ファイルをゴミ箱へ移す。
 * コピーに失敗した場合、元ファイルには一切触れない。
 */
function saveDone_(fileId, original, blob) {
  // 月は出荷日の月(ファイル名の 26.10.01_ から)。名前から読めなければ今月
  var ym = doneMonthOf_(original.name);
  var year  = ym.y + '年';
  var month = ym.m + '月';

  // 月フォルダの中を容器サイズで分ける。1つのフォルダに何百件も溜まると、
  // 保存(同名の確認)も、作業指示一覧・振り分けの読み込みも遅くなるため。
  var size = doneSizeName_(original);
  var yearFolder  = cachedChildFolder_(DONE_FOLDER_ID, year);
  var monthFolder = cachedChildFolder_(yearFolder, month);
  var sizeFolder  = cachedChildFolder_(monthFolder, size);

  // 「もうチェック完了したか」の確かめから、作る・元をゴミ箱へ入れるまでを、ほかの保存と重ならないようにする。
  // 前は作るところだけ守っていて、同じ指図書のチェック完了が続けて2回届くと(返事が遅くてもう一度押した・
  // 2台で同じものを開いていた)、両方とも作って同じものが2つできた(26-20429-0 12/15 08:22・08:23、26-11172-0(1) 12/14)
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  var created = null, name = '', trashedOk = false;
  try {
    var now = Drive.Files.get(fileId, { supportsAllDrives: true, fields: 'trashed' });
    if (now.trashed) {
      // 先のチェック完了がもう済んでいる。もう1つ作らず、済んだものを返す(画面は普通の完了として閉じる)
      var had = doneAlready_(original);
      return { id: '', md5: '', name: had ? had.name : original.name, url: '', mode: 'done',
               folder: year + '/' + month + '/' + size, trashed: original.name, trashFailed: false,
               already: had ? had.at : '済' };
    }
    // 「別に保存」した _書込 のものでも、チェック完了では元の名前に戻す
    name = uniqueName_(sizeFolder, doneName_(original.name));
    blob.setName(name);

    // 説明欄(得意先コード・数量など)も引き継ぐ。作業指示一覧で使う
    created = Drive.Files.create(
      { name: name, parents: [sizeFolder], description: original.description || '' },
      blob,
      { supportsAllDrives: true, fields: 'id,md5Checksum' }
    );
    if (!created || !created.id) throw new Error('チェック完了フォルダへ保存できませんでした');

    // ここまで来て初めて元ファイルを片付ける。
    // 完全削除ではなくゴミ箱なので、30日間は Drive から戻せる。
    // 片付けが一時的に失敗しても、チェック完了のファイルはもうできているので「保存できませんでした」にはしない。
    // 前はここで止まって元ファイルが残り、もう一度チェック完了されて同じものが2つできた(26-11088-0(1) 12/3)
    for (var t = 0; t < 3 && !trashedOk; t++) {
      try {
        Drive.Files.update({ trashed: true }, fileId, null, { supportsAllDrives: true });
        trashedOk = true;
      } catch (eT) {
        console.warn('元ファイルをゴミ箱へ移せませんでした(' + (t + 1) + '回目): ' + original.name + ' ' + eT.message);
        if (t < 2) Utilities.sleep(1000 * (t + 1));
      }
    }
  } finally {
    lock.releaseLock();
  }

  return {
    id: created.id,
    md5: created.md5Checksum || '',
    name: name,
    url: fileUrl_(created.id),
    mode: 'done',
    folder: year + '/' + month + '/' + size,
    trashed: trashedOk ? original.name : '',
    trashFailed: !trashedOk
  };
}

/**
 * チェック完了のときに現場で入れた作業量を、説明欄に足す(→ ARCHITECTURE 4.2 / 7.21)。
 *   タッチアップ:9
 *   ネジ山修正:0
 *   P塗り:0
 *   オフライン対応:0
 *   追加作業:キャップ交換      ← 入れたときだけ
 *   追加作業数:3              ← 入れたときだけ
 *   チェック完了日時:2026/11/14 11:40
 * 作業内容一覧の「指図書から分からない列」の元データ。マーク板DBの集計が読む。
 * ほかの行(得意先コード・数量・前の版 など)はそのまま残し、作業量の行だけ入れ替える。
 * @param {string} desc  今の説明欄
 * @param {Object} work  画面から来た {タッチアップ: 9, ..., 追加作業: '', 追加作業数: 0}
 */
function withWork_(desc, work, noTime) {
  work = work || {};
  var keep = String(desc || '').split(/\r?\n/).filter(function (line) {
    if (!line.trim()) return false;
    var i = line.indexOf(':');
    return i <= 0 || INFO_WORK_KEYS.indexOf(line.slice(0, i).trim()) < 0;
  });
  var count = function (v) {
    var n = Math.floor(Number(v));
    return isFinite(n) && n > 0 ? Math.min(n, 99999) : 0;
  };
  var lines = INFO_WORK_NUM_KEYS.map(function (k) { return k + ':' + count(work[k]); });

  // 追加作業の内容は1行にする(改行・コロンは説明欄の区切りなので外す)
  var extra = String(work[INFO_EXTRA] || '').replace(/[\r\n:：]+/g, ' ').trim().slice(0, 60);
  var extraQty = count(work[INFO_EXTRA_QTY]);
  if (extra || extraQty) {
    lines.push(INFO_EXTRA + ':' + (extra || '内容なし'));
    lines.push(INFO_EXTRA_QTY + ':' + extraQty);
  }
  if (!noTime) {
    lines.push(INFO_DONE_AT + ':' +
               Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Tokyo', 'yyyy/MM/dd HH:mm'));
  }
  return keep.concat(lines).join('\n');
}

/**
 * チェック完了で分けるサイズのフォルダ名。コピーが入っていた容器サイズの
 * フォルダ名(20Ｋ・８Ｋ など)をそのまま使う。要確認などから完了したときは
 * 説明欄の品名から引き、それでも分からなければ「その他」。
 */
function doneSizeName_(original) {
  if (isWorkListName_(original.name)) return WORK_LIST_FOLDER;    // 作業指示一覧表
  var pid = (original.parents || [])[0];
  if (pid) {
    try {
      var pname = folderName_(pid);
      if (folderSizeKg_(pname)) return pname;
    } catch (e) { /* 親を読めなければ品名で */ }
  }
  var kg = sizeFromItem_(readInfo_(original.description)[INFO_ITEM]);
  return kg ? sizeFolderName_(kg) : 'その他';
}

/** 20 → '20Ｋ'、8 → '８Ｋ'。◆容器種類別 にある名前に合わせる */
function sizeFolderName_(kg) {
  if (kg === BULK_KG) return BULK_FOLDER;
  var index = buildSizeIndex_(getFolderId_());
  if (index[kg]) return index[kg].path.split('/').pop();
  return kg + 'Ｋ';
}

/**
 * childFolder_ と同じだが、見つけた ID を6時間覚えておく。
 * チェック完了の保存で毎回フォルダを名前で探さないようにする。
 */
function cachedChildFolder_(parentId, name) {
  var cache = CacheService.getScriptCache();
  var key = 'folder:' + parentId + '/' + name;
  var id = cache.get(key);
  if (id) return id;          // 覚えていれば問い合わせない(フォルダは消さない運用)
  var before = DriveApp.getFolderById(parentId).getFoldersByName(name).hasNext();
  id = childFolder_(parentId, name);
  if (!before) cache.remove('checkedFolders');   // 新しく作ったら、覚えたフォルダの並びを捨てる
  cache.put(key, id, 6 * 60 * 60);
  return id;
}

/**
 * 子フォルダの ID(無ければ '')。作らない。見つけたものは6時間、無かったことは10分覚える。
 * 指図書を開くたびに ◆チェック完了 の年・月・サイズのフォルダを DriveApp で探していて、開くのが遅くなっていた(12/15)
 */
function findFolderCached_(parentId, name) {
  if (!parentId) return '';
  var cache = CacheService.getScriptCache(), key = 'ffolder:' + parentId + '/' + name;
  var hit = cache.get(key);
  if (hit !== null) return hit === '-' ? '' : hit;
  var id = findChildFolder_(parentId, name);
  cache.put(key, id || '-', id ? 6 * 60 * 60 : 10 * 60);
  return id;
}

/** フォルダの名前。6時間覚えておく */
function folderName_(id) {
  var cache = CacheService.getScriptCache();
  var name = cache.get('fname:' + id);
  if (name === null) {
    name = DriveApp.getFolderById(id).getName();
    cache.put('fname:' + id, name, 6 * 60 * 60);
  }
  return name;
}

/** チェック完了で入れる月。ファイル名の出荷日 26.10.01_ から。読めなければ今月 */
function doneMonthOf_(name) {
  var m = String(name).match(/^(\d{2})\.(\d{2})\.\d{2}_/);
  if (m) return { y: 2000 + Number(m[1]), m: Number(m[2]) };
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo', now = new Date();
  return { y: Number(Utilities.formatDate(now, tz, 'yyyy')), m: Number(Utilities.formatDate(now, tz, 'M')) };
}

/** チェック完了に置く名前。_書込 と、その後ろの _2 などを外す。 */
function doneName_(name) {
  return String(name).replace(/_書込(_\d+)?(?=\.pdf$)/i, '');
}

/** 親フォルダ直下の同名フォルダを返す。無ければ作る。 */
function childFolder_(parentId, name) {
  var parent = DriveApp.getFolderById(parentId);
  var it = parent.getFoldersByName(name);
  if (it.hasNext()) return it.next().getId();
  return parent.createFolder(name).getId();
}

/** 同名ファイルがあれば _2, _3 … を付けて重複を避ける。 */
function uniqueName_(parentId, name) {
  var parent = DriveApp.getFolderById(parentId);
  var base = name.replace(/\.pdf$/i, '');
  var candidate = name;

  for (var n = 2; n < 50; n++) {
    if (!parent.getFilesByName(candidate).hasNext()) return candidate;
    candidate = base + '_' + n + '.pdf';
  }
  return candidate;
}

function fileUrl_(id) {
  return 'https://drive.google.com/file/d/' + id + '/view';
}
