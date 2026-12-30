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
  { id: '1ieSffC__1ttqTts8PIjpDb9R2NvTkfep', name: '要確認_刷込_番号なし_261125_170937_p2.pdf' },
  // 12/25 に取消になったのに、取消の印が読めず残っていたもの(12/29 頼まれて。正しいのは (5)〜(10))
  { id: '1pkoP0d4elVKkFM-WM8pBxV49CfvlNfn0', name: '27.01.05_26-61255-0(2)_熊本クミアイ 城南.pdf' },
  // チェック完了が二重になっていたもの(12/30 頼まれて)。取消になった古い版の3枚と、続けて2回完了した2つ目(写真のない方)
  { id: '1_VLzKRXg-KnxNVCzSDlgRRn7qsWZlluK', name: '26.12.28_26-61201-0_ホームエネルギー都城.pdf' },
  { id: '1v1jYp7-VQwQU1gOSvlc987NNzFC0ggYi', name: '26.12.28_26-61198-0(5)_岩谷 宮崎.pdf' },
  { id: '1msc9Jz3yZdOgZzOJzKVYcRNgxM6_bXLd', name: '26.12.28_26-61198-0(15)_岩谷 宮崎.pdf' },
  { id: '1SLVU-tz59H6jjcBnR3F-bFt8NMIoDY9p', name: '26.12.28_26-61201-0(25)_ホームエネルギー都城_2.pdf' },
  { id: '106oUQMkjYFeCd99duUM_SBhX4XReks0p', name: '26.12.29_26-61257-0(4)_エルピーガス下関_2.pdf' },
  // 12/25 の昼に完了したあと取消・出し直しになり、新しい版(22)〜(33)でもう一度完了したもの(12/30 頼まれて)
  { id: '1SLhnEnfygMwJlOQwySasni9W8s7T1M5q', name: '26.12.28_26-61198-0(10)_岩谷 宮崎.pdf' },
  { id: '1_20vBIR4Ps7lboYi4cBp99-aRve-gLnL', name: '26.12.28_26-61198-0(12)_岩谷 宮崎.pdf' },
  { id: '1WimVCFgn6SsLkOMw7oglHl-2m4bZpHcM', name: '26.12.28_26-61198-0(13)_岩谷 宮崎.pdf' },
  { id: '1Z-jSkPIaITh_ITHtk7SSyK0Wt8D2c5E1', name: '26.12.28_26-61198-0(14)_岩谷 宮崎.pdf' },
  { id: '1PtjZpKW6OQOR0EDyH6mzftru3UVOu1by', name: '26.12.28_26-61198-0(16)_岩谷 宮崎.pdf' },
  { id: '1Grj3Y8d83l7IcxAGxUBx-CxGLOmW2B0Z', name: '26.12.28_26-61198-0(17)_岩谷 宮崎.pdf' },
  { id: '1-Z21-Wt3w5B6SpCvgik0L5U8dLHd5oFX', name: '26.12.28_26-61198-0(18)_岩谷 宮崎.pdf' },
  { id: '1vE1OeerqqbWHxn4VDK8KGdfRnqAXyIFG', name: '26.12.28_26-61198-0(19)_岩谷 宮崎.pdf' },
  // 出し直しの新しい版でもう一度完了し、前の版のページも新しい方につないであるもの(12/30 頼まれて)。30758-0(1) は (12) で見直し済み。
  // 70461-0(1) と 70532-0(1) の 12/18 の版は、作業量やチェックがそちらにしか無いので残す
  { id: '1AnxpmS67aN1HDBSnL2N22zuxKHbhD91E', name: '26.12.04_26-61125-0(1)_フォーネストガス.pdf' },
  { id: '1fRvgLvP6gbciMq8mxwV3Nu8-BWD7kXpE', name: '26.12.09_26-10899-0(1)_北日本物産富山充填所.pdf' },
  { id: '14ZPbtW-UiF9pZwCpF6WZzCiMOPlG3cON', name: '26.12.09_26-10899-0(2)_北日本物産富山充填所.pdf' },
  { id: '1JgkDOKhZkd6UOwwP8poiIWZntnVgw7xp', name: '26.12.09_26-30758-0(1)_シナネン 三和.pdf' },
  { id: '1nk19F35ZJYlVfNr_JcRSNXLCW12kajkG', name: '26.12.11_26-60067-0(1)_マルヰ産業 西原マル.pdf' },
  { id: '1jmyxG7G-dyX-KUbYnAEjeoGZuxyKOR33', name: '26.12.11_26-60067-0(2)_マルヰ産業 西原マル.pdf' },
  { id: '1Se6XCZZUW3tqu1TPCQUsJ7NCK_Lvgcpr', name: '26.12.11_26-60069-0(1)_(株)りゅうせき北部物流.pdf' },
  { id: '1zT3T2qfysFLxenPhw74LAyIvRz7Uh1Ow', name: '26.12.11_26-60979-0(1)_(株)白石 南部営業所.pdf' },
  { id: '19qCzBq2UwLwICgaiHoOq8gFa_CFfJbVi', name: '26.12.15_26-70497-0(4)_TOKAI 浜北.pdf' },
  { id: '1BE3RCr4r0V3xfBZC93OJRUhPuG8Di6Ow', name: '26.12.16_26-61148-0(1)_アストモス都城.pdf' },
  { id: '1D5n-onSwxXTvUZbjiV3D-SIwxA6b52J_', name: '26.12.16_26-61148-0(2)_アストモス都城.pdf' },
  { id: '1UTEvcZEMbnB3LdWNIzh7HdLI88mEHSAv', name: '26.12.16_26-61148-0(3)_アストモス都城.pdf' },
  { id: '1LcWqin1-fkO4JKUfp1SVT8is9lxE6vNr', name: '26.12.16_26-70495-0(2)_TOKAI 中遠.pdf' },
  { id: '18rZ_sOBDs-XuPbKPAjDACHCVI1pzHTQt', name: '26.12.16_26-70495-0(3)_TOKAI 中遠.pdf' },
  { id: '1LjBYJKbSrDBf2h6rOqGXncmx9PqV-Z4p', name: '26.12.16_26-70495-0(4)_TOKAI 中遠.pdf' },
  { id: '18S8zYEHT47nZDggwX0dGUEk5NTieIP55', name: '26.12.16_26-70495-0(5)_TOKAI 中遠.pdf' }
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
 * 別の版でチェックが済んでいて、出荷日超過に残っていたコピーをチェック完了にする(12/30 頼まれて)。
 * 26-61190-0(28) は (24)(3本)から廃却の HEP86041 を抜いて12/29 に出し直された2本。2本とも (24) でチェック済み。
 * 紙にチェックの印は足さず、どこでチェックしたかを説明欄の「_メモ」に残す。
 * 名前・置き場所が違うもの、書き込みのあるもの、もう完了しているものには触らない。
 */
var COMPLETE_CHECKED = [
  { id: '1ZWtQpHsPFsZm5LntfTZFSvlPnwFC0b7l', name: '26.12.29_26-61190-0(28)_HE南九州 熊本.pdf',
    memo: '26-61190-0(24) でチェック済み(12/25)' }
];
function completeChecked_(props) {
  COMPLETE_CHECKED.forEach(function (x) {
    var key = 'COMPLETE_DONE_' + x.id;
    if (props.getProperty(key)) return;
    var meta = Drive.Files.get(x.id, { supportsAllDrives: true, fields: 'id,name,parents,description,properties,trashed' });
    if (meta.trashed || meta.name !== x.name || isSaved_(meta) ||
        (meta.parents || []).indexOf(overdueFolderId_()) < 0 || doneAlready_(meta)) {
      console.warn('チェック完了にするのを見送り: ' + meta.name);
      props.setProperty(key, 'skip');
      return;
    }
    meta.description = withWork_(meta.description, {}) + '\n_メモ:' + x.memo;
    var done = saveDone_(x.id, meta, DriveApp.getFileById(x.id).getBlob());
    props.setProperty(key, new Date().toISOString());
    console.log('チェック完了へ: ' + done.folder + '/' + done.name + (done.trashFailed ? '(元が残った)' : ''));
  });
}

/**
 * 12/10 9:30 の FAX で 26-50631-0(3) が「(2)」の名前で保存された(中身は(3) HEP95101~95180)。
 * (3) のコピーは手で作ったので、この元から「(2)」のコピーを作らないよう、振り分けの「古い版の印」に足す。
 */
// 26.12.16_26-70496-0 は、26-70495-0(2) の対比表を自動仕分けが「70496」と読み違えて別の指図書にしたもの(12/14)
var BLOCK_PREFIXES = ['26.12.11_26-50631-0(2)_', '26.12.16_26-70496-0_',
  '27.01.05_26-61255-0(2)_'];   // 12/25 に取消(元の指図書に【取消】が付いていない)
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
  // 1本だけの指図書で容器No. が読めていなかったもの(12/29)
  { id: '1HY2Vo2ga1q2Akcp20ut6pNQ5_szpR0bi', name: '27.01.05_26-61255-0(7)_熊本クミアイ 城南.pdf', info: { '容器No': 'HEP86446~HEP86446' } },
  { id: '1pqzURyT9biUGS4ZDRqG0C0IPKRqHianI', name: '27.01.05_26-61255-0(8)_熊本クミアイ 城南.pdf', info: { '容器No': 'HEP86421~HEP86421' } },
  { id: '1Fl1Umxbo8FsB6P3mi3KDJPZCY5vDhxZf', name: '26.12.16_26-70495-0(3)_(株)TOKAI.pdf', info: { '数量': '72' } },
  { id: '1FarBbBg835Ot-EuP6vCzWlYoyynRUyqh', name: '26.12.16_26-70495-0(4)_(株)TOKAI 中遠支店.pdf',
    info: { '容器No': 'HEP94374~HEP94444' } },
  // 1本(HEP85235)なのに容器No. を HEP85235~HEP85236 と読んでいた(12/21)
  { id: '1Wy-U9JElM0fInR4hP5PhWSv5p4RnZtOf', name: '26.12.23_26-30894-0(7)_トーエル 厚木.pdf',
    info: { '容器No': 'HEP85235~HEP85235' } },
  // 3本(HEP85601~HEP85603)なのに HEP85601~HEP85602 と読んでいた。原本の写真で確かめた(12/24)
  { id: '1YC_eLeA_NeY7IhDMC1ojkkCsQ2AVHs1G', name: '26.12.25_26-30818-0(19)_佐藤鉄工産業 月見.pdf',
    info: { '容器No': 'HEP85601~HEP85603' } },
  // 12/24 容器No. が読めていなかった(読み違えていた)指図書を読み直した分(表紙の範囲 + 対比表、本数と合うもの)
  { id: "1fPBuC9swkUqxaus9nhOOj1sV2Ho2fbT8", name: "26.12.28_26-61230-0(6)_岩谷 宮崎.pdf", info: {"容器No": "HEP85720~HEP85720"} },
  { id: "1IlPmQShqiMZfw89aGqzxg2VN3ekuXa_H", name: "26.12.28_26-61231-0(13)_ホームエネルギー都城.pdf", info: {"容器No": "HEP85857~HEP85857"} },
  { id: "18hrLJK9YVckmf6rMqgiuRmSp2kVHOz5b", name: "26.12.28_26-61233-0(6)_ホームエネルギー都城.pdf", info: {"容器No": "HEP85993~HEP85993"} },
  { id: "1rf-I9_K0mBqiJTY3z4mN4wiAZzvcIZ9_", name: "26.12.28_26-61233-0(7)_ホームエネルギー都城.pdf", info: {"容器No": "HEP85996~HEP85996"} },
  { id: "1PwNE2Lr3xWhdJnywOJ7FORaScGsbG1eh", name: "26.12.25_26-61180-0(9)_福岡LPG 東事業所.pdf", info: {"容器No": "HEP84801~HEP84801"} },
  { id: "1wTi-DOGk_iLspaNfJ86srRlRB6r42-qD", name: "26.12.25_26-61180-0(7)_福岡LPG 東事業所.pdf", info: {"容器No": "HEP84795~HEP84795"} },
  { id: "101W7jw6mF5BR4LEEtfuYFrdIFEbb69Z7", name: "26.12.23_26-30901-0(12)_エア・W東日本 水戸.pdf", info: {"容器No": "HEP85474~HEP85474"} },
  { id: "1vnwhxK6hS3c0LeFAMeByM0wNECLfmZHp", name: "26.12.23_26-30900-0(13)_エア・W東日本 水戸.pdf", info: {"容器No": "HEP85355~HEP85355"} },
  { id: "1ACElIkq2tHVBPW2jtSlwSuqkrVEG_8TL", name: "26.12.23_26-10845-0(1)_エネアーク関西大阪北.pdf", info: {"容器No": "HER09601~HER09800"} },
  { id: "1dFaUD7hUQXe8maLDa1AXHvAq0Mdv2TG8", name: "26.12.23_26-30894-0(4)_トーエル 厚木.pdf", info: {"容器No": "HEP85214~HEP85214"} },
  { id: "1f71LJOg056ymWdqkdkzisaBZq6shjAPD", name: "26.12.23_26-20508-0(1)_エネルギーセンタ鳥取.pdf", info: {"容器No": "HER09268~HER09287"} },
  { id: "1PCVnIVPQ-7azJQQH-8CfUZCrGKT2fjaZ", name: "26.12.23_26-70543-0(1)_共栄液化瓦斯.pdf", info: {"容器No": "HER09001~HER09080"} },
  { id: "10vw7uAbdiEVKcBwkzEDwBIvWOXu6imBF", name: "26.12.21_26-70555-0(2)_HE東海 岡崎.pdf", info: {"容器No": "HEP97434~HEP97450"} },
  { id: "1thP2FICuAPnu7yzWE2ZdXOIrxZ28w1CY", name: "26.12.21_26-70555-0(1)_HE東海 岡崎.pdf", info: {"容器No": "HEP97400~HEP97432"} },
  { id: "1EQPwiyPrRf_T7HBafjb5fH4NeUklZy1t", name: "26.12.21_26-70487-0(5)_花川エネルギーセンタ.pdf", info: {"容器No": "HEP96228~HEP96228"} },
  { id: "1sE-0zl0IVeSyuLKCnGAd3XUBbbc4EI6F", name: "26.12.18_26-30812-0(1)_HE北陸 金沢.pdf", info: {"容器No": "HEP97744~HEP97761"} },
  { id: "1Ry2IIo7UE-OEx85QAS7s9BJKyeQxW3pj", name: "26.12.18_26-70514-0(1)_静岡ガスエネ 富士川.pdf", info: {"容器No": "HEP97501~HEP97550"} },
  { id: "1Q84KnfNFwF1rHb6SYpQXQtTiDlkWvRc1", name: "26.12.17_26-11203-0(2)_HE北陸 金沢.pdf", info: {"容器No": "HEP97665~HEP97682"} },
  { id: "1CBzFoPrGrxTbbDr2Yd1MaalUQR4k75e-", name: "26.12.17_26-11203-0(1)_HE北陸 金沢.pdf", info: {"容器No": "HEP97662~HEP97663"} },
  { id: "1aj7wOzZOt7ZF-zErONDbHjgdYMBtWnbU", name: "26.12.17_26-61157-0(1)_(株)ダイプロ 北部販売.pdf", info: {"容器No": "HEP97703~HEP97707"} },
  { id: "18_V5COleUWW8lmY7joVWisGtm1W1WICv", name: "26.12.15_26-70497-0(3)_TOKAI 浜北.pdf", info: {"容器No": "HEP92644~HEP92650"} },
  { id: "1M5kNkLNFTKQQLELzLMkILITFN_c3DsiJ", name: "26.12.16_26-20488-0(1)_岩谷 平田.pdf", info: {"容器No": "HEP96251~HEP96270"} },
  { id: "1lix_3Rtjc4P5xA0rSlU1UkzSp5XMQ7Vf", name: "26.12.16_26-11217-0(1)_ホームエネ 明石.pdf", info: {"容器No": "HEP87596~HEP87600"} },
  { id: "10uCYw9QJ0WIergM5SKaOpxrDbzgxDs0J", name: "26.12.16_26-20429-0_倉敷ガス工業.pdf", info: {"容器No": "HEP94701~HEP94800"} },
  { id: "1fgSEd_xbb9xv3w-09dHQAwMbiSNnyt_V", name: "26.12.16_26-20478-0(1)_玉野興産.pdf", info: {"容器No": "HEP93191~HEP93200"} },
  { id: "18x0bq60a-kA0fuAy0spYd5vbuOpFMOtt", name: "26.12.16_26-20494-0(1)_エネルギーセンター.pdf", info: {"容器No": "HEP96401~HEP96550"} },
  { id: "1ZDo3tpX5BDggPvxcuXZWeW0uCkjr1f3Q", name: "26.12.16_26-20475-0(1)_HE山陰 米子.pdf", info: {"容器No": "HEP94601~HEP94696"} },
  { id: "1WvimF-vldWn7Ju6PV0lZ-z6gS1_h-5t_", name: "26.12.16_26-30786-0(3)_田邊工業 佐野工場.pdf", info: {"容器No": "HEP94016~HEP94100"} },
  { id: "1MrUEnynmLlysurQMtYZdzB02Zgev5Om4", name: "26.12.16_26-30821-0(2)_シナネン 土浦下坂田.pdf", info: {"容器No": "HEP90280~HEP90300"} },
  { id: "10DPSZGU8qeP7ZZFJDzMb8wpdYb56ezzX", name: "26.12.16_26-11134-0(2)_テルサウェイズ.pdf", info: {"容器No": "HEP94590~HEP94600"} },
  { id: "1vtU4M8PzfJeMLhP4vtlBtrsSEI_0Qah-", name: "26.12.15_26-61145-0(2)_(株)萩マルヰガス.pdf", info: {"容器No": "HEP93101~HEP93111"} },
  { id: "10iK_fw4-pp_JRUpibBnoz9JVqtwhL5gL", name: "26.12.15_26-11172-0(1)_全農広島三原燃料基地.pdf", info: {"容器No": "HEP93201~HEP93210"} },
  { id: "1-OonA0GOwiwgcrLZ4CgwE0hnEpuX2M9J", name: "26.12.15_26-11165-0(2)_イワタニ北陸ガスセン.pdf", info: {"容器No": "HEP93230~HEP93261"} },
  { id: "1HuvK-_IFWb1vnrDO85t4QRjF3tw__ley", name: "26.12.15_26-11178-0(1)_岩谷 淡路.pdf", info: {"容器No": "HEP93262~HEP93291"} },
  { id: "1UTEvcZEMbnB3LdWNIzh7HdLI88mEHSAv", name: "26.12.16_26-61148-0(3)_アストモス都城.pdf", info: {"容器No": "HEP90248~HEP90278"} },
  { id: "1iyB_sGLdYJePjV9n0w2tiZa_LqKQ5kNw", name: "26.12.15_26-61145-0(1)_(株)萩マルヰガス.pdf", info: {"容器No": "HEP92398~HEP92400"} },
  { id: "1BE3RCr4r0V3xfBZC93OJRUhPuG8Di6Ow", name: "26.12.16_26-61148-0(1)_アストモス都城.pdf", info: {"容器No": "HEP90205~HEP90214"} },
  { id: "1FXuHWc19y2_Q9rBSqlPgsErvewo8dlDe", name: "26.12.15_26-50632-0(6)_ひかり工機株式会社.pdf", info: {"容器No": "HEP95501~HEP95580"} },
  { id: "1lQ-ewZk0cmhNxLAuFkLsQocLOxF3uwzK", name: "26.12.15_26-70472-0(2)_花川エネルギーセンタ.pdf", info: {"容器No": "HEP93501~HEP93540"} },
  { id: "1O6oUtS9wyLq95P-wDDwoUQANptc5ziva", name: "26.12.15_26-70472-0(1)_花川エネルギーセンタ.pdf", info: {"容器No": "HEP90791~HEP90791"} },
  { id: "17eV7uBJgc_Z2ugidALARdh6WRAK8Q_PL", name: "26.12.14_26-10899-0(1)_北日本物産富山充填所.pdf", info: {"容器No": "HEP90801~HEP90970"} },
  { id: "1ewNqgVQw5YX4mx-yWhbC8M1KkUgn-FuN", name: "26.12.14_26-11137-0(1)_イワタニ四国 徳島.pdf", info: {"容器No": "HEP93496~HEP93500"} },
  { id: "18V8SXDnv9qf2Wi1T78Ls23hRU7syUlST", name: "26.12.14_26-11156-0(1)_(株)ヒワサキ 物部.pdf", info: {"容器No": "HEP93461~HEP93490"} },
  { id: "1ZdJvlmwsSiyzZbkZji4Cb4hYSS4PHi5r", name: "26.12.14_26-70474-0(2)_EGE岐阜(笠松).pdf", info: {"容器No": "HEP93690~HEP93700"} },
  { id: "1Y2F_IJKl3sSXH5DM9XPQfBb4KmHJTIl6", name: "26.12.14_26-11163-0(1)_HE北陸 富山センタ.pdf", info: {"容器No": "HEP93301~HEP93396"} },
  { id: "190Jh4MI992NT9bezuzCnYktKWkAQaTQL", name: "26.12.14_26-70494-0(3)_TOKAI 榛原.pdf", info: {"容器No": "HEP92543~HEP92550"} },
  { id: "1NOQ7-lrhoEWvMJDqdRnjJaMdRdHqIRBG", name: "26.12.14_26-11224-0(4)_HE山陽 広島.pdf", info: {"容器No": "HEP96304~HEP96400"} },
  { id: "1CvytN3fzUFixmGpFIPiUkUH83AwC_6ps", name: "26.12.14_26-11224-0(3)_HE山陽 広島.pdf", info: {"容器No": "HEP96301~HEP96302"} },
  { id: "1mJ4f4W8B7J_XIB0HrCWSa84z8iKqE9GE", name: "26.12.14_26-11224-0(2)_HE山陽 広島.pdf", info: {"容器No": "HEP87595~HEP87595"} },
  { id: "1Pgs3l5b1EQ-i2ZdSlEffQfcan20g0KA9", name: "26.12.14_26-61055-0(1)_本渡液化ガス(株).pdf", info: {"容器No": "HEP92361~HEP92370"} },
  { id: "1OU7q8JTGxBvCkaxdcUN5hb7rnw_6THA2", name: "26.12.14_26-61053-0(1)_本渡液化ガス(株).pdf", info: {"容器No": "HEP92371~HEP92374"} },
  { id: "1YUWn5p3q5S8ZoAxHeajffDPGN3_IdGJA", name: "26.12.14_26-61045-0(2)_吉村アクティブ 月隈.pdf", info: {"容器No": "HEP92401~HEP92431"} },
  { id: "1zT3T2qfysFLxenPhw74LAyIvRz7Uh1Ow", name: "26.12.11_26-60979-0(1)_(株)白石 南部営業所.pdf", info: {"容器No": "HEP81963~HEP81997"} },
  { id: "1ncaGsw6Cu4FtfiXIU5Nctvv5ADbGZ8kF", name: "26.12.11_26-20452-0(1)_つばめガス 本社.pdf", info: {"容器No": "HEP91801~HEP91900"} },
  { id: "1eMaaNnEEGiPvy3TtxHqJ0A4VqNuqfxhJ", name: "26.12.11_26-11132-0(1)_福井ガスセンター.pdf", info: {"容器No": "HEP91462~HEP91466"} },
  { id: "11_yIeRX21gomlF0B-biYYtUhKMp14oh3", name: "26.12.11_26-11131-0(1)_福井ガスセンター.pdf", info: {"容器No": "HEP91431~HEP91435"} },
  { id: "1x_yIB0qx1HuVEcP9H8FqmueRsn2oMLqn", name: "26.12.11_26-60879-0(3)_九州酸素(株).pdf", info: {"容器No": "HEP88678~HEP88678"} },
  { id: "11Js-NIQFA8NhbuwG5w-S31JJbhBHe2-F", name: "26.12.04_26-70423-0(3)_東愛知ガス供給ネット.pdf", info: {"容器No": "HEP69032~HEP69032"} },
  { id: "1YSmEKjBIEibjgzBc1spvlv3nvsHj0TTS", name: "26.12.11_26-70431-0(3)_HE西関東 伊豆.pdf", info: {"容器No": "HEP91040~HEP91052"} },
  { id: "1L8O6SlMq07JPggZss-qNivT2062ahDj2", name: "26.12.11_26-70431-0(2)_HE西関東 伊豆.pdf", info: {"容器No": "HEP91001~HEP91038"} },
  { id: "1yhTGuGx5GvCeKFxeq0fcsAL6J26_Dl31", name: "26.12.10_26-20468-0(1)_エネルギーセンタ鳥取.pdf", info: {"容器No": "HEP88426~HEP88427"} },
  { id: "1IaiE0ca5-Ex7CMgRipsq7UFj78fFZ2mJ", name: "26.12.10_26-20463-0(1)_エネルギーセンタ鳥取.pdf", info: {"容器No": "HEP90486~HEP90500"} },
  { id: "1V58fXjD-a0Umq1uXH57rmxOo5HkjwIlM", name: "26.12.10_26-61136-0(1)_熊本クミアイ 城北.pdf", info: {"容器No": "HEP90461~HEP90470"} },
  { id: "1bpHzQkMbrFCBNcQ1KEUdnTQbIIZSmKcj", name: "26.12.10_26-70447-0(13)_ホームエネルギー静岡.pdf", info: {"容器No": "HEP88677~HEP88677"} },
  { id: "1mF2uFd08Iq0rR0qzqRShxQx3-kbN74Wz", name: "26.12.10_26-70447-0(12)_ホームエネルギー静岡.pdf", info: {"容器No": "HEP90141~HEP90155"} },
  { id: "1V2M3o_SSzhcDoFPtjP1HtV3uOKLtGBNp", name: "26.12.10_26-11105-0(1)_イワタニ四国 徳島.pdf", info: {"容器No": "HEP90701~HEP90750"} },
  { id: "11hs-09tokBGpLg84Qy61kYTor4EoDVKy", name: "26.12.10_26-20460-0(1)_山陰LPガス共同.pdf", info: {"容器No": "HEP90751~HEP90770"} },
  { id: "1jkghDRRsAzu5LZxF_S_UDMOwn8tbIxXL", name: "26.12.10_26-11124-0(1)_HE山陽 西広島.pdf", info: {"容器No": "HEP90796~HEP90800"} },
  { id: "14ZPbtW-UiF9pZwCpF6WZzCiMOPlG3cON", name: "26.12.09_26-10899-0(2)_北日本物産富山充填所.pdf", info: {"容器No": "HEP90971~HEP91000"} },
  { id: "1fJZ0FaNc6ttCwL0ITQzf_PQeVQTCV-ol", name: "26.12.09_26-30758-0(11)_シナネン 三和.pdf", info: {"容器No": "HEP90044~HEP90054"} },
  { id: "1F6WBqwF06xL-duv6Tmc6N4kmDDh4IJCf", name: "26.12.09_26-30758-0(9)_シナネン 三和.pdf", info: {"容器No": "HEP89901~HEP90042"} },
  { id: "1KPfmaIiNMwKNx4N0ak3XrLaZGjtwesj8", name: "26.12.10_26-11050-0(1)_ホームエネルギー山陽.pdf", info: {"容器No": "HEP90301~HEP90396", "数量": "96"} },
  { id: "1nP176Fz-8W8fJZleVE_WwnDSf6lvn997", name: "26.12.09_26-30767-0(2)_三ツ輪産業 埼玉.pdf", info: {"容器No": "HEP88275~HEP88300"} },
  { id: "1C4uF8e0-bAWaQabA8zkrErYqDHFbHTZZ", name: "26.12.08_26-11082-0(1)_(株)ヒワサキ 物部.pdf", info: {"容器No": "HEP87564~HEP87593"} },
  { id: "1JgkDOKhZkd6UOwwP8poiIWZntnVgw7xp", name: "26.12.09_26-30758-0(1)_シナネン 三和.pdf", info: {"容器No": "HEP87299~HEP87299"} },
  { id: "1AaQKGLPiu5nJXm3Fbf9fc3-7FA8Zv128", name: "26.12.09_26-61109-0(1)_大内田商店.pdf", info: {"容器No": "HEP88449~HEP88458"} },
  { id: "1WF9IA3bt_v75onGPENFhMkICTBqPr9oP", name: "26.12.08_26-11078-0(1)_伊藤忠エネクス 徳島.pdf", info: {"容器No": "HEP88301~HEP88350"} },
  { id: "1ZpIyU0NsbisXICaLmNjyL7tmu33vulyo", name: "26.12.08_26-11084-0(1)_太陽石油販売 八幡浜.pdf", info: {"容器No": "HEP88401~HEP88410"} },
  { id: "1CbUC79tErFBVoA5eqBX-Volg4CLGfVlG", name: "26.12.08_26-70457-0(1)_サイサン 磐田.pdf", info: {"容器No": "HEP88951~HEP89000"} },
  { id: "1-dzk-GTSI1obrw5GKgKVStJclBH6839k", name: "26.12.07_26-10993-0(1)_HE近畿 姫路.pdf", info: {"容器No": "HEP87280~HEP87287"} },
  { id: "1YGIXeyhFy7wvehnrZOw_81wl4H2n3CJT", name: "26.12.07_26-30753-0(1)_HE関東 岩槻.pdf", info: {"容器No": "HEP87288~HEP87297"} },
  { id: "1LuCH1YTcN-Kjf8EbRLahxsCzkR06awSC", name: "26.12.07_26-61062-0(1)_(株)三愛ガスサービス.pdf", info: {"容器No": "HEP84176~HEP84200"} },
  { id: "1n1H5OukuhR3ezq9CCFtJaY49prq2I_Rw", name: "26.12.08_26-30796-0(3)_北日本物産 熊谷.pdf", info: {"容器No": "HEP87555~HEP87558"} },
  { id: "1KNIGO2GwEBx4olELE81cy7UVXXUT9Bp3", name: "26.12.08_26-30796-0(1)_北日本物産 熊谷.pdf", info: {"容器No": "HEP87504~HEP87537"} },
  { id: "1d9NCdKaNQTS_UiuIgD_GuuLWyNisOTbz", name: "26.12.04_26-11059-0(1)_四国ガス燃料 高松.pdf", info: {"容器No": "HEP87174~HEP87198"} },
  { id: "12an_5k7e4FaUD3EGoExRbg3V9p3Vy8m_", name: "26.12.03_26-30691-0(1)_HE関東 小山.pdf", info: {"容器No": "HEP84171~HEP84175"} },
  { id: "19V-D2mVSBx8pOFndZktwDBn4b-C1vBEc", name: "26.12.03_26-10898-0(3)_北日本物産富山充填所.pdf", info: {"容器No": "HEP81601~HEP81617"} },
  { id: "1shNp4y5m5BUuWDynnShnv7__YgM83XYS", name: "26.12.03_26-10898-0(1)_北日本物産富山充填所.pdf", info: {"容器No": "HEP80710~HEP80710"} },
  { id: "1L9RR-iYYyr6NjPw11FKMNMk3xmBZyCoR", name: "26.12.04_26-70479-0(18)_東愛知ガス供給ネット.pdf", info: {"容器No": "HEP80983~HEP80991"} },
  { id: "1Ax1b3w6k_rP23nxjQO43FzjL7O9ls2FR", name: "26.12.04_26-70479-0(14)_東愛知ガス供給ネット.pdf", info: {"容器No": "HEP69180~HEP69191"} },
  { id: "1SOn-L7YbHEyOn8iA-LLC5ayNnXPFb1va", name: "26.12.04_26-70479-0(11)_東愛知ガス供給ネット.pdf", info: {"容器No": "HEP69169~HEP69169"} },
  { id: "1JG92Ixpd_0LbH2T7ypMRwk1C6aFWUKjA", name: "26.12.04_26-70479-0(9)_東愛知ガス供給ネット.pdf", info: {"容器No": "HEP69164~HEP69164"} },
  { id: "1IPC1PSMOLjvD98sX1qr792x6XCekTV3B", name: "26.12.04_26-70423-0(5)_東愛知ガス供給ネット.pdf", info: {"容器No": "HEP69036~HEP69047"} },
  { id: "1sGc0qm-RyoXLPT1v5U5Lqt520zPELaxH", name: "26.12.02_26-61038-0(1)_フォーネストガス.pdf", info: {"容器No": "HEP83192~HEP83200"} },
  { id: "15hGMEFzX9J3YK_E7BSLW3BD9ob1pHzId", name: "26.12.03_26-60782-0(2)_ヤマサンガス 山口.pdf", info: {"容器No": "HEP83597~HEP83599"} },
  { id: "1M7hEceBd9VJRq1HCo7J9Lo0Xy63t5Jl3", name: "26.12.03_26-60782-0(1)_ヤマサンガス 山口.pdf", info: {"容器No": "HEP83576~HEP83582"} },
  { id: "1XwM6muhX7vhzens0RtX3Jh-vstRPqySN", name: "26.12.02_26-61071-0(1)_フォーネストガス.pdf", info: {"容器No": "HEP84621~HEP84690"} },
  { id: "1J04x8Z5ffaT69mAxlZ29X1S2Ce8svef8", name: "26.12.04_26-61085-0(1)_南九州ガスターミナル.pdf", info: {"容器No": "HEP81751~HEP81900"} },
  { id: "15vt7syJVszhoztjRuohFALTw2xC0WdCh", name: "26.11.25_26-20403-0(1)_大和マルヰ 吉備.pdf", info: {"容器No": "HEP84001~HEP84150"} },
  { id: "1ujRJatoDdLTmZwwS_hLaZLanp-tGNFBa", name: "26.11.25_26-10936-0(1)_エネロ.pdf", info: {"容器No": "HEP83186~HEP83188"} },
  { id: "1uCs3oVrruB6RLypC5G3ElOatBo6o6cZV", name: "26.11.24_26-40453-0_エア・ウォーター物流(株)石狩流通センター.pdf", info: {"容器No": "HHZ32996~HHZ33000"} },
  { id: "1CwRrVHTobOwjIp7DI5wdh8XTX7ZAMqa0", name: "26.11.24_26-61018-0(2)_熊本クミアイ 天草配.pdf", info: {"容器No": "HEP76751~HEP76800"} },
  { id: "1O0XWi0WNS-nA3Cw-N5JJZRofLhDyI_FY", name: "26.11.24_26-70413-0(1)_花川エネルギーセンタ.pdf", info: {"容器No": "HEP75881~HEP75881"} },
  { id: "1hx4zD7FuXwrek0otRWl4TepaffgKHIHB", name: "26.11.24_26-50573-0(2)_ひかり工機株式会社.pdf", info: {"容器No": "HEP75917~HEP75918"} },
  { id: "1rLxoqq9BAZ3a4coOXKuXDglEjOcqg-vc", name: "26.11.24_26-50573-0(3)_ひかり工機株式会社.pdf", info: {"容器No": "HEP75920~HEP75933"} },
  { id: "1e5WPy9r46qPLLCruverkzBWxVX6Qs5V4", name: "26.11.24_26-50573-0(8)_ひかり工機株式会社.pdf", info: {"容器No": "HEP75998~HEP76021"} },
  { id: "18jVy5N95yvBnSR06Pgpw43xysc_hmnoQ", name: "26.11.24_26-50573-0(1)_ひかり工機株式会社.pdf", info: {"容器No": "HEP75901~HEP75915"} },
  { id: "1MrO6Sin5Nh-YChdK131Hqsa6pDn_IQxe", name: "26.11.24_26-11019-0(1)_ホームエネ 明石.pdf", info: {"容器No": "HEP73794~HEP73800"} },
  { id: "11urJEJWxy4O2IQS8hPjfhft75Laoj4vb", name: "26.11.16_26-70375-0(4)_LP配送G中遠営業所_2.pdf", info: {"容器No": "HEP75162~HEP75200"} },
  { id: "19w7BB8Z6E95tUt5vT2LVvVO4e04F3plb", name: "26.11.12_26-60931-0(1)_(株)エネライフ長崎.pdf", info: {"容器No": "HHZ33171~HHZ33190"} },
  { id: "1BT_HyXkxH5FzR56UPLsbKTUgXlLpKYbv", name: "26.11.13_26-30651-0(2)_堀川産業 羽生.pdf", info: {"容器No": "HEP73001~HEP73037"} },
  { id: "1TvtilNjj3i8-KlDIt8GJMLojvQmb830A", name: "26.11.11_26-30650-0(1)_堀川産業 草加.pdf", info: {"容器No": "HEP71427~HEP71428"} },
  { id: "1uNfR6bTss6Vsuc9g00kU7jw0-e-FvwFD", name: "26.11.11_26-30650-0(3)_堀川産業 草加.pdf", info: {"容器No": "HEP71885~HEP71892"} },
  { id: "1O493Tq2p_q6kSL3ni0VMVaexcBfO-m1s", name: "26.11.13_26-30626-0(3)_堀川産業 越谷.pdf", info: {"容器No": "HEP73267~HEP73300"} },
  { id: "1aJZtO3mYPI8iBIvVf-YXHzna5M-PJOyq", name: "26.11.11_26-30650-0(4)_堀川産業 草加.pdf", info: {"容器No": "HEP71894~HEP71900"} },
  { id: "1j9yIRkDfzg8yuNpNHf5GHuiWb813CSkS", name: "26.11.30_26-11062-0(2)_イワタニ四国 松山.pdf", info: {"容器No": "HEP79822~HEP79848"} },
  { id: "183FEwO126NS8Cf6D_J96stukTqyN_lJm", name: "26.11.30_26-11062-0(1)_イワタニ四国 松山.pdf", info: {"容器No": "HEP75278~HEP75300"} },
  { id: "19NZZqn7IWPoYlYuzi0wgudmHW1k5kwRi", name: "26.11.30_26-30769-0(6)_アストモスGC小美玉.pdf", info: {"容器No": "HEP83690~HEP83700"} },
  { id: "14QrUQoz2MS0NbBLqRCPdxayaffRpU_-N", name: "26.11.30_26-60944-0(1)_りゅうせき 浦添.pdf", info: {"容器No": "HEP82001~HEP82100"} },
  { id: "1Eymdoh_ECeXJFM7i5TR6Oma_JZfEsss5", name: "26.11.27_26-30791-0(1)_JA茨城エネルギー.pdf", info: {"容器No": "HEP80928~HEP80928"} },
  { id: "1cDHcfw-yoXL6W8alVYTcJVG612Bya_Mq", name: "26.11.27_26-30790-0(2)_JA茨城エネルギー.pdf", info: {"容器No": "HEP80901~HEP80904"} },
  { id: "1lxmebBtHAnmBkox9yqNYJLQZmJnDAg8M", name: "26.11.27_26-30789-0(6)_JA茨城エネルギー.pdf", info: {"容器No": "HEP80664~HEP80676"} },
  { id: "1dezXH0xSGrCDK10cf391EeI-hqA2maNK", name: "26.11.27_26-30789-0(4)_JA茨城エネルギー.pdf", info: {"容器No": "HEP80184~HEP80200"} },
  { id: "1aZF9Il4VuP1ck0NXK4uLINo3wTX6VAxJ", name: "26.11.27_26-30789-0(2)_JA茨城エネルギー.pdf", info: {"容器No": "HEP79849~HEP79850"} },
  { id: "13VsDvXkzwmitgISLNeMUNIUL3_28PT8l", name: "26.11.27_26-30778-0(1)_池田商店 充填所.pdf", info: {"容器No": "HEP73736~HEP73745"} },
  { id: "1H6-kJgsIV6b91Xsx26HsIHw_B9Prfjng", name: "26.11.27_26-30788-0(18)_JA茨城エネルギー.pdf", info: {"容器No": "HEP73786~HEP73790"} },
  { id: "1kbHGIoedjx9by2l6ABDT6JCdp8SLYUDb", name: "26.11.27_26-30788-0(17)_JA茨城エネルギー.pdf", info: {"容器No": "HEP73781~HEP73784"} },
  { id: "1DgJ1SM4aitSEpl2zMgQb9GnuRgFeap06", name: "26.11.27_26-30788-0(16)_JA茨城エネルギー.pdf", info: {"容器No": "HEP73746~HEP73748"} },
  { id: "1uS-3D4bAhpZBaEdRxME06u1Su52BU8IE", name: "26.11.27_26-30788-0(9)_JA茨城エネルギー_2.pdf", info: {"容器No": "HEP64200~HEP64200"} },
  { id: "17ntQY3fTvJxnn1m_b6LxlyJCoADQoxrk", name: "26.11.27_26-30788-0(2)_JA茨城エネルギー_2.pdf", info: {"容器No": "HEP45562~HEP45564"} },
  { id: "1RzzPJXoqddVK4RWWOMFDCsmpX6t9SU4O", name: "26.11.27_26-30788-0(9)_JA茨城エネルギー.pdf", info: {"容器No": "HEP64200~HEP64200"} },
  { id: "1fw50YcjEtHiwqvvuFy24C-CY2E0hit49", name: "26.11.27_26-30788-0(2)_JA茨城エネルギー.pdf", info: {"容器No": "HEP45562~HEP45564"} },
  { id: "1O8xWLUUowcVin8_fjAehzLhqUi6oiDqY", name: "26.11.27_26-30776-0(1)_(株)ミツウロコ 西東京店.pdf", info: {"容器No": "HEP75213~HEP75236"} },
  { id: "1H-VcFKKhNItzDrZBO1v9ghq3bWs1iIGN", name: "26.11.27_26-61073-0(2)_エナジーサポート玖珂.pdf", info: {"容器No": "HEP75237~HEP75252"} },
  { id: "187eSnqBnEROmw9hvKbuCuGFbRSmbyiat", name: "26.11.27_26-50616-0(10)_ひかり工機株式会社.pdf", info: {"容器No": "HEP79813~HEP79820"} },
  { id: "1byyg62PciJPVy4zVoGkA8U1zEE3UPwY6", name: "26.11.27_26-50616-0(8)_ひかり工機株式会社.pdf", info: {"容器No": "HEP79801~HEP79807"} },
  { id: "1dV1YyJ4d6pI59_EQhs-ZvbU7QIA-no1L", name: "26.11.27_26-50616-0(2)_ひかり工機株式会社.pdf", info: {"容器No": "HEP75894~HEP75900"} },
  { id: "1ubjaELDRDT7Hg_iQKu5Vf-8o_Hickph6", name: "26.11.27_26-50599-0(1)_ひかり工機株式会社.pdf", info: {"容器No": "HEP84201~HEP84280"} },
  { id: "1-l2EQmSu0byE3FsDJfn4GV5tjd8x4Ivm", name: "26.11.26_26-20410-0(1)_水島ガス.pdf", info: {"容器No": "HEP72656~HEP72657"} },
  { id: "1Yfl1c-fRIksHp3uBapKfPzRJ7BGPR3oh", name: "26.11.26_26-61040-0(2)_ホームエネルギアサヒ.pdf", info: {"容器No": "HEP79601~HEP79650"} },
  { id: "18hilC6rK-_fZxF0E78dd3rmk5K6vlehP", name: "26.11.26_26-11039-0(1)_南紀プロパンガス 新.pdf", info: {"容器No": "HEP76701~HEP76720"} },
  { id: "1zvPh6MORYCbuzHPcPN4jf2vsDqDBBB6Q", name: "26.11.26_26-61040-0(1)_ホームエネルギアサヒ.pdf", info: {"容器No": "HEP76061~HEP76090"} },
  { id: "1fD1OgOz64SvOo8VIWPisyDemtLjplbNl", name: "26.11.27_26-11064-0(2)_四国ガス燃料 高松.pdf", info: {"容器No": "HEP80152~HEP80162"} },
  { id: "1kdmmJ7HEwQe7-iB-X-7CJZVTuIs3Utoh", name: "26.11.26_26-11034-0(2)_四国ガス燃料 高松.pdf", info: {"容器No": "HEP80103~HEP80151"} },
  { id: "1OYrJzqXMrfwKCyX8u_1b6N13qskBBPTo", name: "26.11.25_26-11013-0(1)_イワタニ四国 松山.pdf", info: {"容器No": "HEP79851~HEP79900"} },
  { id: "1plscvbXst5DonqTsfqzxQyslgzhYP3lG", name: "26.11.25_26-60978-0(3)_(株)白石 南部営業所.pdf", info: {"容器No": "HEP78101~HEP78120"} },
  { id: "1PD35lSTXf_IJWyEkChvgA_k3exvFQNVc", name: "26.11.25_26-10848-0(5)_エネアーク関西 京滋.pdf", info: {"容器No": "HEP83898~HEP83900"} },
  { id: "1MV3kYY4E6H1hYcOYGuFgZixZmgnESGNm", name: "26.11.25_26-30663-0(1)_アイエスジー 八街.pdf", info: {"容器No": "HEP78601~HEP78800"} },
  { id: "1expdApH4UvH8B1Ym-SYLJcFiCe6lz_ge", name: "26.11.20_26-30652-0(1)_ジャパンエナ 宇都宮.pdf", info: {"容器No": "HEP83501~HEP83540"} },
  { id: "19gPEfvhuFZvswWLk674LI7_uwp24cu26", name: "26.11.20_26-60943-0(2)_沖縄ガス 中部支社.pdf", info: {"容器No": "HEP75601~HEP75607"} },
  { id: "1Owla6uKOfsO5CHurnnxvr6kHBBOEnG8t", name: "26.11.20_26-60943-0(1)_沖縄ガス 中部支社.pdf", info: {"容器No": "HEP71157~HEP71199"} },
  { id: "18XOFzKB0DPLb0lRnyy5pfo8ec9Dw6yoA", name: "26.11.20_26-30728-0(2)_アストモスGC小美玉.pdf", info: {"容器No": "HEP76101~HEP76108"} },
  { id: "154DBLVMDju1pOG-zaRCD_8QdSzVqIQOR", name: "26.11.19_26-11015-0(3)_ホームエネ 明石.pdf", info: {"容器No": "HEP78075~HEP78094"} },
  { id: "1kVGPlqtPNGl2sM-nU07-HaFRAnacnZ_a", name: "26.11.20_26-70418-0(1)_HE東海 伊勢.pdf", info: {"容器No": "HEP77501~HEP77600"} },
  { id: "1SqsXYG16jD_hN19SKg8CjnMnb5MTs7QP", name: "26.11.20_26-10847-0(2)_エネアーク関西 神戸.pdf", info: {"容器No": "HEP82389~HEP82400"} },
  { id: "1qKZj0UomJB_vwW8uXMRfxSqmWXqr-obY", name: "26.11.19_26-11004-0(1)_青木プロパン 広島県.pdf", info: {"容器No": "HEP77151~HEP77200"} },
  { id: "1zaBCjydiapxwxxazbDNK54_m6wf9Mlih", name: "26.11.18_26-60942-0(1)_沖縄ガス 中部支社.pdf", info: {"容器No": "HEP71201~HEP71300"} },
  { id: "1wCqjOge3RDO-kOY45g6OCrwRdlMLZrc7", name: "26.11.19_26-70411-0(1)_富士ツバメ 浜松.pdf", info: {"容器No": "HEP76451~HEP76500"} },
  { id: "1gNtzY0U6trg9G86cDunbfwHVT01mQlDs", name: "26.11.18_26-10975-0(1)_イワタニ北陸ガスセン.pdf", info: {"容器No": "HEP77101~HEP77150"} },
  { id: "1HL6VZXWKBoQylZB06nWlG1DOtShXLx3y", name: "26.11.18_26-10897-0(2)_北日本物産富山充填所.pdf", info: {"容器No": "HEP75458~HEP75471"} },
  { id: "1dAXBYhij6LUjxkzqhojFKOoMD4Zg8pfw", name: "26.11.18_26-60927-0(1)_熊本LPGセンター.pdf", info: {"容器No": "HEP83301~HEP83500"} },
  { id: "16t1mrADZyuA2Ndp11qrgoQmCQ94FI7Y3", name: "26.11.17_26-60932-0(2)_小林工業所.pdf", info: {"容器No": "HEP83278~HEP83281"} },
  { id: "1j4EcJJM8L766SrxKVbwGJ0kmhGV8cnoO", name: "26.11.17_26-60932-0(1)_小林工業所.pdf", info: {"容器No": "HEP83251~HEP83276"} },
  { id: "1n3WOGo9AY1WIxfEwEUVJR_R_NV83TX_y", name: "26.11.17_26-60992-0(1)_(株)エネライフ長崎.pdf", info: {"容器No": "HEP83161~HEP83170"} },
  { id: "1zDvKG0blqRQstJVlHTNxXvkZbDw14enD", name: "26.11.16_26-30701-0(1)_サンリン(株)佐久平.pdf", info: {"容器No": "HEP76201~HEP76300"} },
  { id: "1eKpcH77vwzhP9wmzTgbUA-FiqVNFdZ1U", name: "26.11.16_26-50521-0(3)_ひかり工機株式会社.pdf", info: {"容器No": "HEP83101~HEP83160"} },
  { id: "1M6UdDugZ74RgSju7l24AYUVEtlIsskAs", name: "26.11.17_26-10997-0(2)_HE北陸 能登.pdf", info: {"容器No": "HEP72723~HEP72750"} },
  { id: "1gDdR6W2qCi4JwmxsPfYjs2vtsL-1K-Tx", name: "26.11.16_26-70375-0(4)_LP配送G中遠営業所.pdf", info: {"容器No": "HEP75162~HEP75200"} },
  { id: "1jlnY9JH74mkc3rNpDMSslELuuccGN0zm", name: "26.11.16_26-70375-0(1)_LP配送G中遠営業所.pdf", info: {"容器No": "HEP68936~HEP68937"} },
  { id: "1OrtQyFuPm1lmT-9HdHO5G9GET6nS_3jf", name: "26.11.12_26-30688-0(1)_HE西関東湘南センタ.pdf", info: {"容器No": "HEP72311~HEP72312"} },
  { id: "1Jc2qOg6C0pGZ5d-SPMXrt6klZb4DorVC", name: "26.11.12_26-10950-0(1)_イワタニ四国 松山.pdf", info: {"容器No": "HEP72301~HEP72305"} },
  { id: "1vy1JeDBUX8O67vQt5gIHpqGOdZdr4DlN", name: "26.11.11_26-60975-0(1)_両筑産業.pdf", info: {"容器No": "HEP74101~HEP74200"} },
  { id: "1hsaeg8iV2ZmlA-XTUltELpL9B1_FlepA", name: "26.11.11_26-70409-0(7)_HE東海 岡崎.pdf", info: {"容器No": "HEP73534~HEP73600"} },
  { id: "1PfW-mZ0TVSFxyyBwe-xL2a_g50XzUL16", name: "26.11.11_26-70409-0(4)_HE東海 岡崎.pdf", info: {"容器No": "HEP73387~HEP73400"} },
  { id: "1oMkz-BdEqoAol4SGKkF0b82I1BfGoY0H", name: "26.11.11_26-70409-0(2)_HE東海 岡崎.pdf", info: {"容器No": "HEP72713~HEP72715"} },
  { id: "1tNN0Eh2cP13vbRSmG_KCOqYjCtK4AEHx", name: "26.11.11_26-70409-0(1)_HE東海 岡崎.pdf", info: {"容器No": "HEP72703~HEP72712"} },
  { id: "1vdItrtvc4gRkjCEGt1Ky39zrWjknCZyH", name: "26.11.02_26-10398-0(1)_HE近畿 姫路.pdf", info: {"容器No": "HEP68926~HEP68935"} },
  { id: "1w6pGWXqSDYCLDZP4qy5_xiAp0E6xtJgL", name: "26.11.06_26-30654-0(1)_堀川産業 羽生.pdf", info: {"容器No": "HEP65789~HEP65790"} },
  { id: "1RoRNtSToXI1jWL_9zzUfwYH2F6xlevds", name: "26.11.06_26-30654-0(2)_堀川産業 羽生.pdf", info: {"容器No": "HEP69701~HEP69728"} },
  { id: "19sH7eUqPZil_n78biMjYFHlXV40_73cR", name: "26.11.06_26-70374-0(3)_サーラエナジー 浜北.pdf", info: {"容器No": "HEP69288~HEP69300"} },
  { id: "15leu9TnG0MlzKnGTqYLiGzP-jRKegUoE", name: "26.11.12_26-10959-0(1)_柿谷プロパン.pdf", info: {"容器No": "HEP72319~HEP72322"} },
  { id: "1q_-ZU37UhoPxX6ZtkgM8b0r-jS_s61by", name: "26.11.12_26-10961-0_高知マルイプロパン.pdf", info: {"容器No": "HEP72314~HEP72318"} },
  { id: "1wW9dXvIVs-6ZtqiOHJvm4VY1CRpqXMxE", name: "26.11.11_26-70373-0(3)_サーラ 大垣配送C.pdf", info: {"容器No": "HEP72554~HEP72600"} },
  { id: "1gwTIGKLSsi1dD3J2p7FvPE4i5rDAuqBc", name: "26.11.11_26-60956-0(1)_(株)ENK 鞍手営業所.pdf", info: {"容器No": "HEP72401~HEP72500"} },
  { id: "1HGXzK61oNFtbycI2ncZA6ogEMBxWQRLt", name: "26.11.06_26-60061-0(2)_マルヰ産業 西原マル.pdf", info: {"容器No": "HEP59797~HEP59800"} },
  { id: "12MulW_aciJkyaVIuVqq9KiF0sCffXEeW", name: "26.11.06_26-60061-0(1)_マルヰ産業 西原マル.pdf", info: {"容器No": "HEP59772~HEP59796"} },
  { id: "1VQscWZvZtziIElKksRGRm_5Y1ooRJ-ML", name: "26.11.05_26-70389-0(5)_甲陽商事(株).pdf", info: {"容器No": "HEP63174~HEP63174"} },
  { id: "1YTQxLAaqe3XD5N95xhw705Q3m-gYlhqq", name: "26.11.05_26-70389-0(2)_甲陽商事(株).pdf", info: {"容器No": "HEP63163~HEP63163"} },
  { id: "1sHYS5zTmaEmSD_qRsOtDAzjPiNHPraU6", name: "26.11.10_26-30669-0(2)_下伊那エルピーガス.pdf", info: {"容器No": "HEP71691~HEP71695"} },
  { id: "1j09fAZCdctX_VQdqUFDt2qxTrzUsgwa1", name: "26.11.09_26-10926-0(1)_樽岡石油 充填工場.pdf", info: {"容器No": "HEP68996~HEP68999"} },
  { id: "1u5jWxnUDcQXV94T9kY4eU2q8xwcsfdFK", name: "26.11.05_26-20391-0(1)_倉敷ガス工業.pdf", info: {"容器No": "HEP71301~HEP71400"} },
  { id: "1_opquLu0OEjXWYEOyTZ-n8Bqp5HOY6dL", name: "26.11.05_26-10906-0(1)_HE北陸 小松センタ.pdf", info: {"容器No": "HEP68961~HEP68970"} },
  { id: "17l3XFTp-7cX2YMF83Jt0LVgRGa8wQbI9", name: "26.11.02_26-60922-0(3)_HE山陽 下松.pdf", info: {"容器No": "HEP68298~HEP68300"} },
  { id: "1HtcZk93-NvZygE_FYBzXn_90XCVdpMNd", name: "26.11.04_26-20386-0(1)_寺田ガス LPガス.pdf", info: {"容器No": "HEP68940~HEP68948"} },
  { id: "1eikC8XQoZNotoWWxuCl-1jc-Mb4xW2M-", name: "26.11.04_26-60781-0(1)_ヤマサンガス 山口.pdf", info: {"容器No": "HEP68972~HEP68991"} },
  { id: "1eHtPv7e9JdQ3L60Mvlxe_XBQHfbpGvtb", name: "26.11.02_26-60870-0(1)_西日本液化G 萩.pdf", info: {"容器No": "HEP68906~HEP68925"} },
  { id: "11GQcCyymG3c_HVVwnmoFqySQsGN4Y6iD", name: "26.11.24_26-40457-0(2)_エア・ウォーター物流(株)石狩流通センター.pdf", info: {"容器No": "HBB79681~HBB79690"} },
  { id: "1i1KCHBxUFGJ5pkMoHZWTJGVE-PFE-PMA", name: "26.11.19_26-10946-0(1)_岩谷 中村.pdf", info: {"容器No": "HBB79641~HBB79680"} },
  { id: "1Jx15W1W-w2rlpp_j1oM20_q8pqFHYZaX", name: "26.11.19_26-10916-0(1)_(株)ヒワサキ 物部.pdf", info: {"容器No": "HBB79621~HBB79625"} },
  { id: "1B-UgTNBE4IRYf9KVULUh8I4i9wzSGeKJ", name: "26.11.19_26-10891-0(1)_岩谷 高知.pdf", info: {"容器No": "HBB79626~HBB79640"} },
  { id: "1z1E-QwdYEcKpDSLGiZX6xONYRLpB4BLF", name: "26.11.16_26-10643-0(1)_ホームエネ 明石.pdf", info: {"容器No": "HBB79333~HBB79382"} },
  { id: "18KgD52M2Ugocfw8okGbF8sXW6YAZzV3v", name: "26.11.04_26-70367-0(1)_HE東海 東濃LP.pdf", info: {"容器No": "HBB79186~HBB79188"} },
  { id: "1uvcW8s7vGSE__nqKdPWAyVrCpgjI3JBc", name: "26.11.02_26-10883-0(1)_金沢ガス開発.pdf", info: {"容器No": "HBB78591~HBB78595"} },
  { id: "1eygmw5QdGQAJMMNlxSF2wXEkOeKMRdvd", name: "26.11.04_26-70364-0(1)_HE東海 伊勢.pdf", info: {"容器No": "HBB79270~HBB79289"} },
  { id: "127Xxp8OTjVc92pS-j8eBjxNVk_XzCL1E", name: "26.11.04_26-70367-0(2)_HE東海 東濃LP.pdf", info: {"容器No": "HBB79190~HBB79200"} },
  { id: "1rANUDoqsu7mc27IFHtRbBq_JRc-3PqHn", name: "26.11.04_26-10882-0(2)_岩谷 高知.pdf", info: {"容器No": "HBB78931~HBB78940"} },
  { id: "1t-aANL8hTEMQcOCbNMCN0ppJmOSPIdpK", name: "26.12.03_26-11052-0(1)_エネアーク関西 神戸.pdf", info: {"容器No": "HBB79701~HBB79740"} },
  { id: "1SqcihjhlpPV5PgB_YuICyNAKw6Xb3GIt", name: "26.12.21_26-70487-0(1)_花川エネルギーセンタ.pdf", info: {"容器No": "HEP96228~HEP96228"} }
];
function fixInfo_(props) {
  var out = [], started = Date.now();
  FIX_INFO.forEach(function (x) {
    if (props.getProperty('FIX_INFO_70495') && /70495/.test(x.name)) return;   // 12/14 に済んだもの
    if (props.getProperty('FIX_INFO_' + x.id)) return;
    if (Date.now() - started > 150 * 1000) return;   // 数が多いとき(12/24 の読み直し 208件)は次の回へ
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
  try { completeChecked_(props); } catch (eC) { console.warn('チェック済みのコピーを完了にできなかった: ' + eC); }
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
