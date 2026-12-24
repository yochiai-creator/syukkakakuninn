/**
 * 一回限りの後始末。Apps Script のエディタから実行する。
 *
 * 12/1 20時の FAX に 26-70435-0(4)(5) が2回入っていた。1回目は表紙と別紙だけ、2回目は対比表まで
 * そろったもの。指図書の自動仕分けは先に来た方(対比表なし)を保存し、そろった方を
 * 「要確認_指図書_同じ名前_」に回したので、アプリの(4)(5)には対比表が無かった。
 * (4)(5)はもう途中保存で書き込み・写真が入っているので、それを残したまま、
 * コピーの中身を要確認のそろった方に入れ替え、書き込みのページ番号を合わせる。
 *   前: 1 表紙 / 2 別紙
 *   後: 1 表紙 / 2..n-1 対比表 / n 別紙   (表紙の書き込みは1ページ目、別紙の書き込みは最後へ)
 * 先に fix70435DryRun で下見してから fix70435 を実行する。実行する前に、iPad で(4)(5)を閉じておくこと
 * (開いたまま上書きすると、古い2ページの形で保存し直してしまう)。
 * エディタで実行しなくても、アプリで(4)(5)を開いたときに loadPdf → fixOnLoad_ が一度だけ済ませる。
 */
var FIX_70435 = [
  { copy: '1WvgaUe8sWVGbwCqP01PwzbkBFOZuX-7G', full: '1xQPmAmCIkVgmCD5dJROmTWFL1CAinE5q',
    name: '26.12.08_26-70435-0(4)_東愛知ガス供給ネット.pdf', oldPages: 2, newPages: 3 },
  { copy: '1bFGMA2Eoao41erAClWC42uMXBUi_Wr6V', full: '1tPJSz5TTo_E42ewpRFgJhvzRgwXMOflw',
    name: '26.12.08_26-70435-0(5)_東愛知ガス供給ネット.pdf', oldPages: 2, newPages: 4,
    info: { '数量': '99', '容器No': 'HEP87701~HEP87799' } },
  // 12/9 18:20 の FAX の 26-70495-0(2)。自動仕分けが対比表(FAX の19ページ目)を落とし、表紙だけになっていた。
  // 表紙 + FAX の19ページ目をつないだもの(作業用_26-70495-0(2)_対比表つき.pdf)に入れ替える(12/14)
  { copy: '1Puh58nNvtmMjMBCXvXt-UtmB8XDZn75Q', full: '1S7FH_UExaHdYmO8hdM2Ifkhy-x7i2sMw',
    name: '26.12.16_26-70495-0(2)_(株)TOKAI 中遠支店.pdf', oldPages: 1, newPages: 2 }
];
/** アプリで開いたとき(loadPdf)に、そのファイルの後始末がまだなら済ませる。済んだら覚えて、次からは何もしない */
function fixOnLoad_(fileId) {
  var x = FIX_70435.filter(function (e) { return e.copy === fileId; })[0];
  if (!x) return;
  var props = PropertiesService.getScriptProperties(), key = 'FIX_DONE_' + fileId;
  if (props.getProperty(key)) return;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    if (props.getProperty(key)) return;
    fixInsertPages_([x], false);
    // 入れ替えが済んだ(中身がそろった版と同じ)か、もうチェック完了してゴミ箱にあるときだけ覚える。見送りなら次に開いたときまた試す
    var meta = Drive.Files.get(fileId, { supportsAllDrives: true, fields: 'md5Checksum,trashed' });
    if (meta.trashed || meta.md5Checksum === md5Hex_(DriveApp.getFileById(x.full).getBlob().getBytes())) {
      props.setProperty(key, new Date().toISOString());
    }
  } finally {
    lock.releaseLock();
  }
}
/** 2回チェック完了してできた2つ目(_2)。1つ目が残っているので、2つ目はゴミ箱へ(12/5 頼まれて) */
var TRASH_DUPS = [
  { id: '1UDMMnw19pgiRMvcqpLUtyhYxPLmZmhpb', name: '26.12.07_26-11088-0(1)_宇野酸素 丹南営業所_2.pdf' },
  { id: '1cZjucfeb0xCFXaO601vhDNSF-7MKwyoP', name: '26.12.01_26-30689-0(1)_ミヤバラガス_2.pdf' },
  // 26-70495-0(2) の対比表だけのもの(依頼Noの読み違い)。(2) に対比表をつないだので要らない(12/14)
  { id: '1sxUOxTDuNnTHkWsmagY4XV3vAyjI1JcF', name: '26.12.16_26-70496-0_(株)TOKAI 中遠支店.pdf' },
  // 続けて2回チェック完了された2つ目(12/15 頼まれて)
  { id: '1sOQW57bVQVzNAibTzXyI1oTF3aqGjJ8L', name: '26.12.16_26-20429-0_倉敷ガス工業_2.pdf' },
  { id: '1YNZPGRlKaTUhUbTHPTDKIr7horo1g_7M', name: '26.12.15_26-11172-0(1)_全農広島三原燃料基地_2.pdf' },
  // 12/17 にチェック完了したのに、12/19 の振り分けがもう一度コピーしたもの(書き込みなし)
  { id: '1JUXUh-giVp2Q1dgyjQR0w72AJmf1FNnv', name: '26.12.21_26-61151-0(1)_HE南九州 熊本.pdf' },
  { id: '1xKLiiNY5P8NqU0cBEW2mXxh3rmiadD1C', name: '26.12.21_26-61152-0(1)_HE南九州 熊本.pdf' },
  { id: '1Mb9Q2KqOryX_MS2s9DM8vJRWwe9zylGF', name: '26.12.21_26-30871-0(1)_関彰商事 下館.pdf' },
  { id: '1iUxwUGFD7B1KHqG0lmMhwNHbzz11xlFA', name: '26.12.21_26-70549-0(1)_サイサン 磐田.pdf' },
  // 要確認に残っていたもの(12/22 見て消してと頼まれた)
  // 26-61239 の別紙(番号を 61238 と読み違え。中身は 61239 のコピーにもう入っている)
  { id: '10sXfEzLZlh9kQz9XSpRjm-yo_TEkuflH', name: '要確認_指図書_表紙も対比表もなし_26-61238-0_261218_132140_p24.pdf' },
  // 岩谷産業 豊田支店のマーク刷込要領書(依頼No. なし)
  { id: '1vYJtUerhLLbTTEGuz4mGsK2Gx8-2YRnA', name: '要確認_刷込_番号なし_261218_091215_p1.pdf' },
  // 26-80022-0(1) が2回届いた分
  { id: '1L2-Tjb61kMmkdbrhTfv1NyflCdIFbWYk', name: '要確認_指図書_同じ名前_26-80022-0(1)_261217_151043_p6.pdf' },
  // サンセキ 20Ｋ のマーク刷込要領書(11/25)
  { id: '1ieSffC__1ttqTts8PIjpDb9R2NvTkfep', name: '要確認_刷込_番号なし_261125_170937_p2.pdf' }
];
function trashDups_(props) {
  TRASH_DUPS.forEach(function (x) {
    var key = 'TRASH_DONE_' + x.id;
    if (props.getProperty(key)) return;
    try {
      var meta = Drive.Files.get(x.id, { supportsAllDrives: true, fields: 'name,trashed' });
      if (meta.trashed) { props.setProperty(key, 'already'); return; }
      if (meta.name !== x.name) { console.warn('名前が違うので見送り: ' + meta.name); props.setProperty(key, 'skip'); return; }
      Drive.Files.update({ trashed: true }, x.id, null, { supportsAllDrives: true });
      props.setProperty(key, new Date().toISOString());
      console.log('ゴミ箱へ: ' + x.name);
    } catch (e) { console.warn('ゴミ箱へ移せなかった: ' + x.name + ' ' + e); }
  });
}

/**
 * 12/10 9:30 の FAX で 26-50631-0(3) が「(2)」の名前で保存された(中身は(3) HEP95101~95180)。
 * (3) のコピーは手で作ったので、この元から「(2)」のコピーを作らないよう、振り分けの「古い版の印」に足す。
 */
// 26.12.16_26-70496-0 は、26-70495-0(2) の対比表を自動仕分けが「70496」と読み違えて別の指図書にしたもの(12/14)
var BLOCK_PREFIXES = ['26.12.11_26-50631-0(2)_', '26.12.16_26-70496-0_'];
function blockPrefixes_(props) {
  var list = supersededPrefixes_(), add = BLOCK_PREFIXES.filter(function (p) { return list.indexOf(p) < 0; });
  if (!add.length) return;
  // 一度足した印が、あとで古いものから捨てられて(300件)また足されないよう、足したものは覚える
  add = add.filter(function (p) { return !props.getProperty('BLOCK_DONE_' + p); });
  if (!add.length) return;
  list = list.concat(add);
  props.setProperty(PROP_SUPERSEDED, JSON.stringify(list.slice(-300)));
  add.forEach(function (p) { props.setProperty('BLOCK_DONE_' + p, new Date().toISOString()); });
}

/**
 * 開いてもいないのに「途中保存」になっていたコピーの目印を外す(12/12)。
 * 振り分けの markSavedCopies_ が、元の指図書と中身の指紋が違うだけで目印を付けていた。
 * アプリで上書きしたものには棚(書き込みデータ)の ID が付く。それが無く、目印の時刻が
 * コピーを作った時刻から10分以内のものは、人が書き込んだものではない。
 */
function unmarkFalseSaved_(props) {
  if (props.getProperty('UNMARK_FALSE_SAVED_DONE')) return;
  var out = [], token = null;
  do {
    var res = Drive.Files.list(withSavedScope_({
      q: savedQuery_(), pageSize: 200, pageToken: token || undefined,
      fields: 'nextPageToken,files(id,name,createdTime,properties)',
      supportsAllDrives: true, includeItemsFromAllDrives: true
    }));
    (res.files || []).forEach(function (f) {
      var pr = f.properties || {};
      if (pr[SHELF_BASE_PROP] || pr[SHELF_MARKS_PROP]) return;
      var at = Date.parse(pr[SAVED_AT_PROP] || ''), made = Date.parse(f.createdTime || '');
      if (!at || !made || Math.abs(at - made) > 10 * 60 * 1000) return;
      var clear = {};
      clear[SAVED_PROP] = null;
      clear[SAVED_AT_PROP] = null;
      Drive.Files.update({ properties: clear }, f.id, null, { supportsAllDrives: true });
      out.push(f.name);
    });
    token = res.nextPageToken;
  } while (token);
  console.log('途中保存の目印を外した ' + out.length + ' 件: ' + out.join(', '));
  props.setProperty('UNMARK_FALSE_SAVED_DONE', new Date().toISOString() + ' ' + out.length + '件');
  props.setProperty('UNMARK_FALSE_SAVED_LIST', out.join('\n').slice(0, 8000));
}

/**
 * チェック完了しないまま出荷日超過へ移った作業指示一覧表を、アプリに戻す(12/12 頼まれて)。
 * 印(WL_KEEP_PROP)を付けるので、チェック完了するまでは出荷日超過へ移さない。
 */
var RESTORE_WORK_LISTS = [
  { id: '1DaZUREWbqEw2ev9lqhJOXbBLVlttFodv', name: '26.12.01_作業指示一覧表.pdf' },
  { id: '1asfp0nBE365rP1i0yLBxo0TashxwaIwl', name: '26.12.09_作業指示一覧表.pdf' },
  { id: '13MjyVhmlYYqUJ1EahvgGpSV0lGJv6oD0', name: '26.12.10_作業指示一覧表.pdf' },
  { id: '1igZrk-mFuACKUt0CMgIaypnWirBhUATi', name: '26.12.11_作業指示一覧表.pdf' }
];
function restoreWorkLists_(props) {
  if (props.getProperty('RESTORE_WL_DONE')) return;
  var dest = cachedChildFolder_(SORT_DEST_ROOT_ID, WORK_LIST_FOLDER), over = overdueFolderId_(), out = [];
  RESTORE_WORK_LISTS.forEach(function (x) {
    var meta = Drive.Files.get(x.id, { supportsAllDrives: true, fields: 'name,parents,trashed' });
    if (meta.trashed || meta.name !== x.name || (meta.parents || []).indexOf(over) < 0) {
      out.push(x.name + ' 見送り'); return;
    }
    var pr = {}; pr[WL_KEEP_PROP] = '1';
    Drive.Files.update({ properties: pr }, x.id, null,
      { addParents: dest, removeParents: over, supportsAllDrives: true });
    out.push(x.name + ' 戻した');
  });
  console.log('作業指示一覧表を戻した: ' + out.join(', '));
  props.setProperty('RESTORE_WL_DONE', new Date().toISOString() + ' ' + out.join(', '));
}

/** 読み違えた数量・読めなかった容器No. を直す(26-70495-0(3) 72本を12本、(4) 容器No. なし。12/14) */
var FIX_INFO = [
  { id: '1Fl1Umxbo8FsB6P3mi3KDJPZCY5vDhxZf', name: '26.12.16_26-70495-0(3)_(株)TOKAI.pdf', info: { '数量': '72' } },
  { id: '1FarBbBg835Ot-EuP6vCzWlYoyynRUyqh', name: '26.12.16_26-70495-0(4)_(株)TOKAI 中遠支店.pdf',
    info: { '容器No': 'HEP94374~HEP94444' } },
  // 1本(HEP85235)なのに容器No. を HEP85235~HEP85236 と読んでいた(12/21)
  { id: '1Wy-U9JElM0fInR4hP5PhWSv5p4RnZtOf', name: '26.12.23_26-30894-0(7)_トーエル 厚木.pdf',
    info: { '容器No': 'HEP85235~HEP85235' } },
  // 3本(HEP85601~HEP85603)なのに HEP85601~HEP85602 と読んでいた。原本の写真で確かめた(12/24)
  { id: '1YC_eLeA_NeY7IhDMC1ojkkCsQ2AVHs1G', name: '26.12.25_26-30818-0(19)_佐藤鉄工産業 月見.pdf',
    info: { '容器No': 'HEP85601~HEP85603' } }
];
function fixInfo_(props) {
  var out = [];
  FIX_INFO.forEach(function (x) {
    if (props.getProperty('FIX_INFO_70495') && /70495/.test(x.name)) return;   // 12/14 に済んだもの
    if (props.getProperty('FIX_INFO_' + x.id)) return;
    props.setProperty('FIX_INFO_' + x.id, new Date().toISOString());
    var meta = Drive.Files.get(x.id, { supportsAllDrives: true, fields: 'name,description,trashed' });
    if (meta.trashed || meta.name !== x.name) { out.push(x.name + ' 見送り'); return; }
    var inf = readInfo_(meta.description);
    Object.keys(x.info).forEach(function (k) { inf[k] = x.info[k]; });
    Drive.Files.update({ description: writeInfo_(inf) }, x.id, null, { supportsAllDrives: true });
    out.push(x.name + ' 直した');
  });
  if (out.length) console.log('説明欄を直した: ' + out.join(', '));
}

/**
 * 出荷日の付け替え。26-70497-0(4) は 12/15 9:57 の出し直しで出荷希望日 12/15 が手書きで 12/23 に直されていたが、
 * 自動仕分けは 12/16 で保存した(12/15 頼まれて)。元の指図書とコピーの名前の日付を変える。
 * 元も変えるので、振り分けが古い日付でもう一度コピーすることはない。
 */
var RENAME_DATES = [
  { id: '1BcfN7PPgqWz6MehPJIOshNpeGeok1qR_', from: '26.12.16_26-70497-0(4)', to: '26.12.23_26-70497-0(4)' },
  { id: '1KLCwG0MvaCQjfkMz27rsg3MSS4Xfto_y', from: '26.12.16_26-70497-0(4)', to: '26.12.23_26-70497-0(4)' }
];
function renameDates_(props) {
  RENAME_DATES.forEach(function (x) {
    var key = 'RENAME_DONE_' + x.id;
    if (props.getProperty(key)) return;
    try {
      var meta = Drive.Files.get(x.id, { supportsAllDrives: true, fields: 'name,trashed' });
      if (meta.trashed || meta.name.indexOf(x.from) < 0) { props.setProperty(key, 'skip:' + meta.name); return; }
      var name = meta.name.replace(x.from, x.to);
      Drive.Files.update({ name: name }, x.id, null, { supportsAllDrives: true });
      props.setProperty(key, new Date().toISOString() + ' ' + name);
      console.log('日付を付け替えた: ' + meta.name + ' → ' + name);
    } catch (e) { console.warn('日付を付け替えられなかった: ' + x.id + ' ' + e); }
  });
}

/** 残っている後始末を全部済ませる(copyWorkLists から15分ごとに呼ぶ) */
function runPendingFixes_() {
  var props = PropertiesService.getScriptProperties();
  try { renameDates_(props); } catch (eD) { console.warn('日付の付け替えに失敗: ' + eD); }
  try { fixInfo_(props); } catch (eI) { console.warn('数量・容器No. を直せなかった: ' + eI); }
  try { restoreWorkLists_(props); } catch (eR) { console.warn('作業指示一覧表を戻せなかった: ' + eR); }
  try { unmarkFalseSaved_(props); } catch (eU) { console.warn('途中保存の目印を外せなかった: ' + eU); }
  try { blockPrefixes_(props); } catch (e) { console.warn('古い版の印を足せなかった: ' + e); }
  trashDups_(props);
  try { backfillGroups_(props); } catch (eG) { console.warn('グループNO の読み足しに失敗: ' + eG); }
  FIX_70435.forEach(function (x) {
    if (!props.getProperty('FIX_DONE_' + x.copy)) fixOnLoad_(x.copy);
  });
}

/**
 * グループNO の読み足し(12/24)。振り分けの残り時間だけでは進みが遅いので、15分ごとの回でも
 * 3分ずつ fillCopyInfo_ を回す。残りが無くなったら印を付けて、次からは何もしない。
 * 振り分けが動いているとき(ロックが取れないとき)は次の回へ。
 */
var GROUP_BACKFILL_DONE = 'GROUP_BACKFILL_DONE_1224c';
function backfillGroups_(props) {
  if (props.getProperty(GROUP_BACKFILL_DONE)) return;
  var hour = Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Tokyo', 'H'));
  if (hour < 5 || hour >= 23) return;
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(1000)) return;
  try {
    sortStarted_ = Date.now() - SORT_TIME_BUDGET_MS + 3 * 60 * 1000;   // 使えるのは3分
    var r = fillCopyInfo_();
    console.log('グループNO を読み足した: ' + JSON.stringify(r));
    if (!r.残り) props.setProperty(GROUP_BACKFILL_DONE, new Date().toISOString());
  } finally {
    sortStarted_ = 0;
    lock.releaseLock();
  }
}

/**
 * 入れ替えたあとに、前から開いていた古い画面(2ページの形)が上書きしてきたとき。
 * そのまま受けると、ファイルは2ページ・書き込みの一覧も2ページになり、そろった版と食い違って書き込みが消える。
 * 書き込みを新しい並びに直し、ファイルの中身はそろった版(書き込み前)にする。書き込みは次に開いたとき見える。
 */
function staleFixGuard_(req) {
  var x = FIX_70435.filter(function (e) { return e.copy === req.fileId; })[0];
  if (!x || !PropertiesService.getScriptProperties().getProperty('FIX_DONE_' + x.copy)) return;
  // 古い画面からのチェック完了は、対比表の無い2ページで完了してしまうので止める。
  // 上書きは下で直せるので、先に上書きしてから開き直してもらう(ページ数を送ってこないのは古い版のアプリ)
  if (req.mode === 'done' && (req.pages === undefined || req.pages === x.oldPages)) {
    throw new Error('この指図書は対比表のページを足しました。先に「上書き」してから、閉じて開き直してください(書き込みは残ります)');
  }
  if (req.mode !== 'overwrite' || !req.marks) return;
  var m = JSON.parse(req.marks);
  if (m.pages !== x.oldPages) return;
  var nm = {};
  Object.keys(m.marks || {}).forEach(function (k) {
    var n = Number(k);
    nm[String(n === 1 ? 1 : n + (x.newPages - x.oldPages))] = m.marks[k];
  });
  req.marks = JSON.stringify({ pages: x.newPages, marks: nm });
  req.data = Utilities.base64Encode(DriveApp.getFileById(x.full).getBlob().getBytes());
  req.baseSource = 'shelf';
  delete req.base;
  console.log('古い画面からの上書きを新しい並びに直した: ' + x.name);
}

function fix70435DryRun() { fixInsertPages_(FIX_70435, true); }
function fix70435() { fixInsertPages_(FIX_70435, false); }

function fixInsertPages_(list, dry) {
  var head = dry ? '[下見] ' : '';
  list.forEach(function (x) {
    var meta = Drive.Files.get(x.copy, { supportsAllDrives: true,
      fields: 'id,name,md5Checksum,properties,description,trashed' });
    if (meta.trashed) { Logger.log(head + x.name + ' → ゴミ箱にある(チェック完了済み?)。見送り'); return; }
    if (meta.name !== x.name) { Logger.log(head + x.name + ' → 今の名前が「' + meta.name + '」。見送り'); return; }

    var fullBlob = DriveApp.getFileById(x.full).getBlob().setName(meta.name);
    var bytes = fullBlob.getBytes();
    var md5 = md5Hex_(bytes);
    if (md5 === meta.md5Checksum) { Logger.log(head + x.name + ' → もう入れ替え済み'); return; }

    var shelf = isSaved_(meta) ? readShelf_(meta) : null;
    var newMarks = null, photos = [];
    if (shelf) {
      if (shelf.pages !== x.oldPages) {
        Logger.log(head + x.name + ' → 書き込みのページ数が ' + shelf.pages + '(想定 ' + x.oldPages + ')。見送り');
        return;
      }
      newMarks = {};
      Object.keys(shelf.marks || {}).forEach(function (k) {
        var n = Number(k);
        var to = n === 1 ? 1 : n + (x.newPages - x.oldPages);   // 別紙(2ページ目)は最後へ
        newMarks[String(to)] = shelf.marks[k];
      });
      photos = shelf.photos || [];
    }
    var counts = Object.keys(newMarks || {}).map(function (k) { return k + 'p:' + newMarks[k].length; }).join(' ');
    Logger.log(head + x.name + ' ← ' + x.newPages + 'ページの版に入れ替え。書き込み ' +
               (newMarks ? counts || 'なし' : '(途中保存なし)') + ' / 写真 ' + photos.length + '枚');
    if (dry) return;

    var upMeta = {};
    if (x.info) {
      var inf = readInfo_(meta.description);
      Object.keys(x.info).forEach(function (k) { inf[k] = x.info[k]; });
      upMeta.description = writeInfo_(inf);
    }
    if (shelf) {
      var got = shelfFiles_(x.copy, meta);
      // 書き込む前のPDFと書き込みの一覧を先に置く(指紋は手元で計算した新しい中身のもの)
      Drive.Files.update({}, got.base.id, fullBlob, { supportsAllDrives: true });
      putShelfMarks_(x.copy, JSON.stringify({ pages: x.newPages, marks: newMarks }), md5, got.marks, photos);
    }
    var updated = Drive.Files.update(upMeta, x.copy, fullBlob, { supportsAllDrives: true, fields: 'id,md5Checksum' });
    if (shelf && updated.md5Checksum && updated.md5Checksum !== md5) {
      putShelfMarks_(x.copy, JSON.stringify({ pages: x.newPages, marks: newMarks }), updated.md5Checksum,
                     shelfFiles_(x.copy, meta).marks, photos);
    }
    Logger.log('  入れ替えた');
  });
}
