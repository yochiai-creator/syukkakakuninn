/**
 * 出荷作業指図書の振り分け
 * ------------------------------------------------------------
 * '002_出荷作業指図書/<年>年/<月>月 の PDF を読み、
 * 容器サイズごとに ◆容器種類別 配下へリネームしてコピーする。
 *
 *   元: '002_出荷作業指図書/2026年/9月/出荷作業指図書_26.09.25_26-60749-0(1).pdf
 *   先: ◆容器種類別/小型容器/10Ｋ/26.09.25_26-60749-0(1)_株式会社チョープロ 大島営業所.pdf
 *
 * 容器サイズは PDF の品名から取る。
 *   品名: 24L (10kg) LPガス容器 (PT直付)  → 10Ｋ
 *   品名: 71L (30kg) LPガス容器           → 30Ｋ
 *
 * GAS は PDF の文字を直接読めないため、Drive で Google ドキュメントへ
 * 変換(OCR)して読み、読み終えたら変換物は捨てる。
 * OCR なので読み損ねはあり得る。サイズを判別できなかったファイルは
 * どこにも入れずスキップし、最後にまとめて報告する。
 *
 * 使い方
 *   はじめに1回だけ installSortTrigger を実行する。あとは毎朝勝手に回る。
 *   すぐ回したいときは runSort を実行する。何度実行してもよい。
 *
 *   新しい得意先は、得意先マスタの表に自動で行が足される(会社名は空欄)。
 *   B列に正しい会社名を書けば、次の実行からその名前になり、
 *   既に作ったコピーの名前も直る。表の場所は openCustomerMaster で出る。
 */

// 元: '002_出荷作業指図書 (この下が <年>年/<月>月)
var SRC_ROOT_ID = '13qWXWwBXgbEO9avO5qlnZ0WHDaMSaYA_';

// 先: ◆容器種類別
var SORT_DEST_ROOT_ID = '1qCpeKIO3gvPWkVDqXApVREDEiWKU_3D6';

// ◆容器種類別/現地修正。現地で直す指図書のコピーを、容器サイズのフォルダから手で移して置く。
// 振り分けはこの中を片付けない。コピー済みかどうかを見るときだけ名前を読む(移したものを二重にコピーしない)
var GENBA_FOLDER = '現地修正';

// ◆容器種類別/その他。容器サイズが読めないもの・合うフォルダが無いもの(800Lit 液化硫化水素容器など)を入れる。
// 前はどこにも入れずに飛ばしていたので、アプリに出てこなかった(26-80024 シコク硫炭 大分)。無ければ作る
var OTHER_FOLDER = 'その他';

// 実行時間の上限(GASの6分制限に対する余裕)。
// 1件あたりの所要時間ぶんは残しておくこと。
var SORT_TIME_BUDGET_MS = 5 * 60 * 1000;

// PDF→ドキュメント変換で OCR を使うか。
// 'ja' は実際に読めることを確認済み。ただし1件17秒かかる。
// '' にすると OCR を省いて速くなるが、PDF が文字を持っている場合に
// 限る。持っていなければ何も読めずスキップになる。
var SORT_OCR_LANGUAGE = 'ja';

// 出荷日が前日以前のものは対象にしない。
// 済んだ出荷の指図書は今さらチェックしないため。
// 当日出荷のものは対象にする。前は当日も外していたので、最後の振り分け(15時)より後に届いた
// 翌日出荷の指図書が、翌朝には「当日」になってアプリに入らなかった(26-30793 龍ケ崎 12/1 17時着・12/2出荷)。
// 過去の月をまとめて取り込みたいときだけ false にする。
var SORT_SKIP_PAST = true;

// 当月に加えて何か月先まで見るか。
// 出荷日が先のものは翌月以降のフォルダに入っているため、当月だけ見ると
// これからチェックする指図書を取りこぼす。
var SORT_MONTHS_AHEAD = 2;

// 出荷日を過ぎたのに容器種類別に残っているコピーを移す先。
// '001_【出荷】/'004_要確認 の中の子フォルダ「出荷日超過」。
// 004_要確認 は指図書の自動仕分け・欠損補完チェックの「要確認_」ファイルと共用で、
// 直下に入れると見分けが付かなくなるため分けた(無ければ作る。IDはスクリプトプロパティに覚える)。
var OVERDUE_PARENT_ID = '1IhDSDZl8bT1x1iqLclanA213cENGIdD3';
var OVERDUE_CHILD_NAME = '出荷日超過';
var PROP_OVERDUE_CHILD = 'OVERDUE_CHILD_FOLDER_ID';
var SORT_MOVE_OVERDUE = true;

// ◆チェック完了 は「チェックした月」に入る。今月から何か月さかのぼって見るか。
// 振り分けるのは出荷日がまだ先のものだけなので、少しさかのぼれば足りる。
var DONE_LOOKBACK_MONTHS = 3;

// 得意先マスタ(コード→会社名)の置き場。'001_【出荷】 の直下に作る。
var MASTER_PARENT_ID = '1iSYAN13NXaxaLkhVdEywcJkJ0YdVULBu';
var PROP_MASTER_SHEET = 'CUSTOMER_MASTER_ID';

// 毎日の自動実行の時刻(時)。出社前に片付いているように朝にする。
var SORT_DAILY_HOURS = [6, 12, 15];   // 毎日この時刻ごろに runSort を回す
function dailyHoursText_() { return SORT_DAILY_HOURS.join('時・') + '時'; }

// 時間切れで残りが出たときの続きの実行。1回ぶんのトリガーの ID を持つ。
var PROP_CONTINUE_TRIGGER = 'SORT_CONTINUE_TRIGGER';
var PROP_DAILY_TRIGGER = 'SORT_DAILY_TRIGGER';
var PROP_DAILY_OFF = 'SORT_DAILY_OFF';   // removeSortTrigger で止めたときの印
var SORT_CONTINUE_AFTER_MS = 2 * 60 * 1000;


/**
 * 振り分けを1回ぶん回す。毎朝のトリガーもこれを呼ぶ。
 *
 *   1. 新しい指図書を容器種類別へコピーする
 *   2. マスタの会社名が変わっていれば、コピーの名前を直す
 *   3. チェック完了したのに容器種類別に残っているコピーをゴミ箱へ
 *   4. 出荷日を過ぎた未チェックのコピーを '004_要確認 へ移す
 *   5. マスタに無い得意先を表に書き足す(会社名は空欄)
 *
 * 時間切れで残りが出たら、2分後にもう一度自分を呼ぶ。
 */
function runSort() {
  // 毎朝のぶんと続きのぶんが重ならないようにする
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(10 * 1000)) {
    Logger.log('前の実行がまだ続いているので、今回は飛ばしました。');
    return;
  }

  try {
    // 時間の予算は実行の始まりから数える(前の片付けで使った時間も含める)
    sortStarted_ = Date.now();
    clearContinueTrigger_();

    // 出荷実績の取り込み(版ごとに1回だけ)
    var seeded = step_(applyMasterSeed_);

    // マスタを先に読んでおく。読めないまま進むと、全件 OCR したうえで
    // 会社名を崩れた読みのまま付けてしまう。読めなければここで止める
    // (トリガーの失敗はメールで知らせが来る)。
    loadCustomerMaster_();

    // 毎朝の自動実行が入っていなければ入れる(入れ忘れ・消えたときの備え)
    var daily = step_(ensureDailyTrigger_);
    var wlTrigger = step_(ensureWorkListTrigger_);

    // 片付けは先に済ませる。振り分けが時間いっぱいまで回っても、
    // 出荷日を過ぎたものが容器種類別に残らないように。
    var early = {};
    var sorted = step_(sortCheckedFiles_);
    put_(early, 'チェック完了を並べ直した', sorted);
    if (sorted && sorted.残り) early.チェック完了の読み直し残り = sorted.残り;
    // 以前 004_要確認 の直下に移したコピーを、子フォルダ「出荷日超過」へ移す(済めば何もしない)
    if (SORT_MOVE_OVERDUE) put_(early, '要確認の直下から出荷日超過へ移した', step_(migrateOverdueCopies_));
    put_(early, 'チェック済みの残りを片付けた', step_(trashCheckedLeftovers_));
    if (SORT_MOVE_OVERDUE) put_(early, '要確認へ移した', step_(moveOverdueCopies_));

    var r = sortMonths_(targetMonths_(), 100000);  // 打ち切りは時間の方で効かせる
    if (seeded !== '済み') r.出荷実績の取り込み = seeded;
    r.毎朝の自動実行 = daily;
    r.作業指示一覧表の見回り = wlTrigger;
    Object.keys(early).forEach(function (k) { r[k] = early[k]; });
    if (early.チェック完了の読み直し残り) r.残り += early.チェック完了の読み直し残り;

    put_(r, '名前を直した', step_(renameCopiesFromMaster_));
    // 途中保存の目印の付け足し(markSavedCopies_)はやめた。元の指図書があとから差し替わる(欠損補完など)と
    // 中身の指紋が変わり、開いてもいないコピーに目印を付けていた(26.11.26_26-50610-0(1) など。OneOff.js 参照)
    // 本社から届いた作業指示一覧表を容器種類別へコピーする(15分ごとにも見ている)
    put_(r, '作業指示一覧表をコピーした', step_(copyWorkLists_));
    put_(r, '作っていた追加分を片付けた', step_(removeExtraLists_));
    put_(r, '自動で作っていた一覧を片付けた', step_(removeGeneratedWorkLists_));
    put_(r, '表に足した得意先', step_(function () { return appendUnknownCustomers_(r.未登録); }));

    // いちばん時間のかかる読み足しは最後。残り時間のぶんだけ進める
    var filled = step_(fillCopyInfo_);
    put_(r, '数量などを読み足した', filled);
    if (filled && filled.残り) r.残り += filled.残り;

    if (r.残り) scheduleContinue_();

    return finishResult_(r);
  } finally {
    lock.releaseLock();
  }
}

/** 後段の処理は1つ失敗しても他を止めない。結果に理由を残す。 */
function step_(fn) {
  try { return fn(); } catch (e) { return '失敗: ' + e.message; }
}

/** { 件数, 一覧 } を結果に載せる。一覧は1件以上のときだけ。 */
function put_(result, key, v) {
  if (v && typeof v === 'object') {
    result[key] = v.件数;
    if (v.件数) result[key + '_一覧'] = v.一覧;
  } else {
    result[key] = v;
  }
}


/** 当月から SORT_MONTHS_AHEAD か月先までの [年, 月]。年またぎも扱える。 */
function targetMonths_() {
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
  var now = new Date();
  var y = Number(Utilities.formatDate(now, tz, 'yyyy'));
  var m = Number(Utilities.formatDate(now, tz, 'M'));

  var out = [];
  for (var i = 0; i <= SORT_MONTHS_AHEAD; i++) {
    var d = new Date(y, m - 1 + i, 1);
    out.push([d.getFullYear() + '年', (d.getMonth() + 1) + '月']);
  }
  return out;
}

/**
 * 複数の月をまとめて処理する。件数と時間は全体で1つぶんとして配る。
 * フォルダが無い月は黙って飛ばす(先の月はまだ作られていないことがある)。
 */
function sortMonths_(months, max) {
  if (!sortStarted_) sortStarted_ = Date.now();
  revIndex_ = buildRevisionIndex_(months);

  var all = {
    対象: [], コピー: [], 済み: 0, 対象外: 0, skip: [], 未登録: [], 残り: 0
  };
  var left = max;

  months.forEach(function (ym) {
    if (left <= 0 || Date.now() - sortStarted_ > SORT_TIME_BUDGET_MS) return;

    var r;
    try {
      r = runMonth_(ym[0], ym[1], left);
    } catch (e) {
      return;                       // その月のフォルダがまだ無い
    }

    all.対象.push(ym[0] + '/' + ym[1] + '(' + r.コピー.length + '件)');
    all.コピー = all.コピー.concat(r.コピー);
    all.skip   = all.skip.concat(r.skip);
    all.未登録 = all.未登録.concat(r.未登録);
    all.訂正版 = (all.訂正版 || []).concat(r.訂正版 || []);
    all.取消   = (all.取消 || []).concat(r.取消 || []);
    all.済み   += r.済み;
    all.対象外 += r.対象外;
    all.残り   += r.残り;

    left -= r.コピー.length + r.skip.length;
  });

  return all;
}

var sortTodayNum_ = 0;   // 20260919 の形。当日以前の判定に使う
var revIndex_ = null;    // 訂正版を見分けるための索引(buildRevisionIndex_)

/**
 * 訂正版を見分けるための索引。
 *   newest[依頼No]   元フォルダ(対象の月)で一番新しく届いた指図書の名前
 *   versions[依頼No] 今あるコピーと完了ファイル { id, key(出荷日), state, created }
 * 訂正版は「同じ依頼No. で出荷日が違う指図書が後から届く」形で来る。
 */
function buildRevisionIndex_(months) {
  var SRC = /_(\d{2}\.\d{2}\.\d{2})_(\d{2}-\d+-\d+(?:\(\d+\))?)\s*\.pdf$/i;
  var COPY = /^(\d{2}\.\d{2}\.\d{2})_([^_]+)_/;
  var idx = { newest: {}, versions: {} };

  var srcIds = [];
  months.forEach(function (ym) {
    var y = findChildFolder_(SRC_ROOT_ID, ym[0]);
    var m = y && findChildFolder_(y, ym[1]);
    if (m) srcIds.push(m);
  });
  listPdfMetaIn_(srcIds).forEach(function (f) {
    var m = f.name.match(SRC);
    if (!m) return;
    var have = idx.newest[m[2]];
    if (!have || f.createdTime > have.created) idx.newest[m[2]] = { name: f.name, created: f.createdTime };
  });

  var places = {};
  var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
  Object.keys(index).forEach(function (kg) { places[index[kg].id] = 'copy'; });
  places[overdueFolderId_()] = 'copy';
  checkedFolders_().forEach(function (fo) { places[fo.id] = 'done'; });
  listPdfMetaIn_(Object.keys(places)).forEach(function (f) {
    var m = f.name.match(COPY);
    if (!m || isWorkListName_(f.name)) return;
    var where = places[(f.parents || []).filter(function (p) { return places[p]; })[0]];
    var state = where === 'done' ? '完了' : isSaved_(f) ? '途中保存' : '未';
    (idx.versions[m[2]] = idx.versions[m[2]] || []).push({
      id: f.id, key: m[1], no: m[2], state: state, created: f.createdTime, name: f.name,
      first: firstContainer_(readInfo_(f.description)[INFO_RANGE])
    });
  });
  return idx;
}

/**
 * いちばん新しい前の版。無ければ null。
 * - 同じ依頼No. で出荷日が違うもの
 * - 依頼No. の (1) の有無だけ違い、最初の容器No. が同じもの(出荷日は同じでも違っても)。
 *   26-60884-0(1) が名前を 26-60884-0 に変えて届き直したことがある。
 *   26-10927-0(1) は出荷日も 11/25 → 11/24 に変わり、表紙が読めず (1) の無い名前で届いた。
 *   26-30618-0 と -0(1) のように別の注文のこともあるので、容器No. で見分ける
 *   (同じ容器が2つの注文に載ることはない)
 */
function previousVersion_(orderNo, date, first) {
  var idx = revIndex_ || { versions: {} };
  var prev = null;
  var pick = function (v) { if (!prev || v.created > prev.created) prev = v; };
  (idx.versions[orderNo] || []).forEach(function (v) { if (v.key !== date) pick(v); });
  if (prev || !first) return prev;
  // (1) の有無だけ違うものに限る。(2) を取り消して (4)(5) に分け直したとき、(4) を (2) の訂正版として
  // 80本の前の版のページを19本の (4) の後ろにつないでいた(26-50631、12/10)
  var base = orderBase_(orderNo), plain = orderNo.replace(/\(1\)$/, '');
  if (plain !== base) return prev;
  Object.keys(idx.versions).forEach(function (no) {
    if (no === orderNo || no.replace(/\(1\)$/, '') !== base) return;
    idx.versions[no].forEach(function (v) { if (v.first === first) pick(v); });
  });
  return prev;
}

/**
 * 先頭の1文字を落として読んだコード(I111 を 111)を戻す。
 * 3文字でマスタに無いとき、頭に1文字足すとマスタにあり、出荷先の名前も
 * 合うものが1つだけならそれにする。
 */
function restoreDroppedHead_(code, dest) {
  if (!code || !dest || !/^[0-9A-Z]{3}$/.test(code)) return code;
  if (loadCustomerMaster_()[codeKey_(code)]) return code;
  var c = customerNames_(), hits = [];
  Object.keys(c.names).forEach(function (k) {
    if (k.length !== 4 || k.slice(1) !== code) return;
    var best = 0;
    c.names[k].forEach(function (n) { best = Math.max(best, nameScore_(n, dest)); });
    if (best >= 0.3) hits.push(k);
  });
  return hits.length === 1 ? hits[0] : code;
}

/**
 * 1文字落として読んだコードが、たまたまマスタの別の得意先に当たったもの(1659 トーエル を 165 伊藤忠 網走)を戻す。
 * マスタにあっても、その名前が出荷先の読みとまったく合わないとき(0.2 未満)だけ見る。
 * 前か後ろに1文字足すとマスタにあり、名前もよく合う(0.3 以上)ものにする。
 */
var MISREAD_NAME_MAX = 0.2, MISREAD_NAME_MIN = 0.3;
function fixShortCode_(code, dest) {
  if (!code || !dest) return code;
  var c = customerNames_(), key = codeKey_(code);
  var own = c.names[key];
  if (!own) return code;
  var score = function (k) {
    var best = 0;
    (c.names[k] || []).forEach(function (n) { best = Math.max(best, nameScore_(n, dest)); });
    return best;
  };
  if (score(key) >= MISREAD_NAME_MAX) return code;
  // 候補が複数(トーエル 土浦 と トーエル 水戸 など)なら、名前が一番合うものが2番目より はっきり(0.2 以上)合うときだけ
  var hits = Object.keys(c.names).filter(function (k) {
    return k.length === key.length + 1 && (k.slice(0, -1) === key || k.slice(1) === key) &&
           score(k) >= MISREAD_NAME_MIN;
  }).map(function (k) { return { k: k, s: score(k) }; })
    .sort(function (x, y) { return y.s - x.s; });
  if (!hits.length) return code;
  if (hits.length > 1 && hits[0].s - hits[1].s < 0.2) return code;
  return hits[0].k;
}

/** HXP99261~HXP99285 → 25。頭の英字が違う・逆順・1000本以上なら 0(数えない) */
function countRange_(range) {
  var m = String(range || '').match(/^([A-Z]{1,4})(\d{3,7})~([A-Z]{1,4})(\d{3,7})$/);
  if (!m || m[1] !== m[3] || m[2].length !== m[4].length) return 0;
  var n = Number(m[4]) - Number(m[2]) + 1;
  return n >= 1 && n < 1000 ? n : 0;
}

/**
 * 取り消された指図書のコピーを片付ける。
 *   書き込んでいないコピー … ゴミ箱(30日は戻せる)
 *   書き込んだ(途中保存)コピー … '004_要確認/取消 へ移す(書いたものは消さない)
 *   チェック完了したもの … 触らない。結果に「チェック完了済み」と出して知らせる
 * 容器種類別と 要確認/出荷日超過 を見る。片付け済みなら何もしない。
 */
var CANCEL_FOLDER = '取消';
var cancelPlaces_ = null;     // 1回の実行で1度だけ読む { files:[], cancelId }
function cancelCopies_(date, orderNo, doneNames, result) {
  var prefix = date + '_' + orderNo + '_';
  if (!cancelPlaces_) {
    var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
    var ids = Object.keys(index).map(function (kg) { return index[kg].id; }).concat([overdueFolderId_()]);
    cancelPlaces_ = { files: listPdfMetaIn_(ids), cancelId: '' };
  }
  var out = result.取消 = result.取消 || [];
  var gone = {};
  cancelPlaces_.files.forEach(function (f) {
    if (f.name.indexOf(prefix) !== 0 || f.gone) return;
    if (isSaved_(f)) {
      if (!cancelPlaces_.cancelId) cancelPlaces_.cancelId = childFolder_(OVERDUE_PARENT_ID, CANCEL_FOLDER);
      DriveApp.getFileById(f.id).moveTo(DriveApp.getFolderById(cancelPlaces_.cancelId));
      out.push(f.name + '  → 要確認/取消 へ(書き込みあり)');
    } else {
      Drive.Files.update({ trashed: true }, f.id, null, { supportsAllDrives: true });
      out.push(f.name + '  → ゴミ箱');
    }
    f.gone = true;
    gone[f.name] = true;
  });
  // チェック完了済みのものは知らせるだけ。出荷日を過ぎたら毎回は出さない
  if (shipDateNum_(date) >= sortTodayNum_) {
    doneNames.forEach(function (n) {
      if (n === prefix || n.indexOf(prefix) !== 0 || gone['done:' + n]) return;   // n === prefix は覚えた古い版の印
      if (cancelPlaces_.files.some(function (f) { return f.name === n; })) return;  // 容器種類別にあるコピー
      gone['done:' + n] = true;
      out.push(n + '  (チェック完了済み。取消になっています)');
    });
  }
  return 'cancelled';
}

/** 届き直して置き換わった古い版の「出荷日_依頼No_」。もうコピーしない */
var PROP_SUPERSEDED = 'SUPERSEDED_PREFIXES';
// この仕組みを入れる前に届き直したもの(古い版のコピーは手でゴミ箱へ入れた)
var SUPERSEDED_FIRST = ['26.10.26_26-60884-0(1)_'];
function supersededPrefixes_() {
  try {
    var v = PropertiesService.getScriptProperties().getProperty(PROP_SUPERSEDED);
    return v ? JSON.parse(v) : SUPERSEDED_FIRST.slice();
  }
  catch (e) { return []; }
}
function rememberSuperseded_(prefix) {
  var list = supersededPrefixes_();
  if (list.indexOf(prefix) >= 0) return;
  list.push(prefix);
  PropertiesService.getScriptProperties()
    .setProperty(PROP_SUPERSEDED, JSON.stringify(list.slice(-300)));   // 古いものから捨てる
}

/** 26-60884-0(1) → 26-60884-0 */
function orderBase_(orderNo) {
  return String(orderNo).replace(/\(\d+\)$/, '');
}

/** 最初の容器No.(HEP64142 など)。空白で割れて読まれることがある(HEP 6 4 1 4 2) */
function firstContainer_(s) {
  var m = String(s || '').replace(/[\s　]+/g, '').match(/([A-Z]{3})(\d{5})/);
  return m ? m[1] + m[2] : '';
}
var sortStarted_  = 0;   // 実行の開始時刻。複数の月にまたがっても1つで数える

/** 1か月ぶんを処理する。開始時刻は sortStarted_ を共有する。 */
function runMonth_(yearName, monthName, max) {
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
  sortTodayNum_ = Number(Utilities.formatDate(new Date(), tz, 'yyyyMMdd'));

  var src = findChildFolder_(SRC_ROOT_ID, yearName);
  if (!src) throw new Error('元フォルダが見つかりません: ' + yearName);
  src = findChildFolder_(src, monthName);
  if (!src) throw new Error('元フォルダが見つかりません: ' + yearName + '/' + monthName);

  var sizeFolders = buildSizeIndex_(SORT_DEST_ROOT_ID);
  if (!Object.keys(sizeFolders).length) {
    throw new Error('振り分け先の容器サイズフォルダが見つかりません');
  }

  // 振り分け先にある名前を先に全部読んでおく。
  // Drive の name contains は素直な部分一致ではなく、括弧を含む名前で
  // 取りこぼして二重コピーが起きた。手元で突き合わせる方が確実で、
  // 問い合わせも1回で済む。
  // チェック完了したものは容器種類別から消えるので、◆チェック完了 の
  // 名前も入れる。入れないと、次の実行でまっさらなコピーをもう一度作り、
  // 同じ指図書を二度チェックすることになる。
  // 振り分けるのは出荷日が明日以降のものだけなので、チェック完了も出荷日が
  // 今月以降の月フォルダだけ見れば足りる(先月以前は読まない)
  var doneNames = collectDestNames_(sizeFolders).concat(collectCheckedNames_(true))
    .concat(collectGenbaNames_()).concat(collectNamesIn_(OTHER_FOLDER)).concat(supersededPrefixes_());

  var result = { コピー: [], 済み: 0, 対象外: 0, skip: [], 未登録: [], 残り: 0, 訂正版: [], その他: [] };
  var files = DriveApp.getFolderById(src).getFilesByType(MimeType.PDF);
  var done = 0;

  while (files.hasNext()) {
    var file = files.next();

    // 打ち切ったあとは数えるだけ。もう一度実行すれば続きから進む。
    // 日付はファイル名から取れるので、打ち切り後もここだけは見る。
    // 見ないと、二度と対象にならない過去日まで「残り」に入って
    // 実態とかけ離れた数になる。
    if (done >= max || Date.now() - sortStarted_ > SORT_TIME_BUDGET_MS) {
      if (SORT_SKIP_PAST && isPastFile_(file.getName())) result.対象外++;
      else result.残り++;
      continue;
    }

    try {
      // コピー済みを飛ばした場合は OCR していないので件数に数えない
      if (sortOne_(file, sizeFolders, doneNames, result) === 'copied') {
        done++;
        if (done <= 10 || done % 10 === 0) Logger.log('[' + done + '] ' + file.getName());
      }
    } catch (e) {
      done++;  // 失敗でも OCR は走っている可能性があるので1件ぶんと数える
      result.skip.push(file.getName() + ' — ' + e.message);
      Logger.log('skip: ' + file.getName() + ' — ' + e.message);
    }
  }

  return result;
}

/** 未登録のまとめとメモ書きを付けて、実行ログに出す。 */
function finishResult_(result) {
  // 未登録はコードごとにまとめる。同じ得意先が何件も並ぶと見づらい。
  var seen = {}, rows = [];
  result.未登録.forEach(function (u) {
    var key = u.コード;
    if (seen[key]) { seen[key].件数++; return; }
    seen[key] = { コード: key, OCRの名前: u.OCRの名前, 出荷先の行: u.出荷先の行, 件数: 1, 例: u.元 };
    rows.push(seen[key]);
  });
  result.未登録 = rows;

  var memo = [];
  memo.push(result.残り
    ? '残り ' + result.残り + ' 件。2分後に続きを自動で回します。'
    : '対象の月は全部終わりました。');

  if (/^入れました/.test(result.毎朝の自動実行 || '')) {
    memo.push('自動実行を入れ直しました。毎日 ' + dailyHoursText_() + 'ごろに回ります。');
  }
  if (result.出荷実績の取り込み > 0) {
    memo.push('出荷実績から得意先マスタを ' + result.出荷実績の取り込み + ' 行足したり直したりしました(手で直した会社名はそのまま)。');
  }
  if (result.途中保存の目印を付けた > 0) {
    memo.push('前から上書きしてあった ' + result.途中保存の目印を付けた + ' 件に、途中保存の目印を付けました。');
  }
  if (result.名前を直した > 0) {
    memo.push('マスタに合わせてコピーの名前を ' + result.名前を直した + ' 件直しました。');
  }
  if (result.その他 && result.その他.length) {
    memo.push('容器サイズが決まらない ' + result.その他.length + ' 件を「その他」に入れました。');
  } else {
    delete result.その他;
  }
  if (result.訂正版 && result.訂正版.length) {
    memo.push('訂正版が ' + result.訂正版.length + ' 件届きました。前の版はアプリで最初に開いたときに後ろへつなぎます。');
  } else {
    delete result.訂正版;
  }
  if (result.数量などを読み足した > 0) {
    memo.push('作業指示一覧のために、' + result.数量などを読み足した + ' 件のコピーから数量などを読み取りました。');
  }
  if (result.チェック完了を並べ直した > 0) {
    memo.push('チェック完了 ' + result.チェック完了を並べ直した + ' 件を、出荷日の月・容器サイズのフォルダへ並べ直しました。');
  }
  if (result.チェック済みの残りを片付けた > 0) {
    memo.push('チェック完了済みなのに残っていたコピー ' + result.チェック済みの残りを片付けた +
              ' 件をゴミ箱へ移しました(30日間は戻せます)。');
  }
  if (result.要確認へ移した > 0) {
    memo.push('出荷日を過ぎたまま残っていた ' + result.要確認へ移した + ' 件を 要確認 へ移しました。');
  }
  if (result.表に足した得意先 > 0) {
    memo.push('新しい得意先を ' + result.表に足した得意先 + ' 件、得意先マスタに足しました。' +
      'B列(会社名)が空欄の行に正しい名前を書いてください。');
  }
  result.メモ = memo.join(' ');

  Logger.log(JSON.stringify(result, null, 2));
  return result;
}

/* ---------------- 自動で回す ---------------- */

/**
 * 毎日 SORT_DAILY_HOURS の時刻に runSort が走るようにする。1回実行すればよい。
 * 何度実行しても、トリガーは1つにまとまる。
 */
function installSortTrigger() {
  removeSortTrigger();
  createDailyTriggers_();
  PropertiesService.getScriptProperties().deleteProperty(PROP_DAILY_OFF);

  var msg = '毎日 ' + dailyHoursText_() + 'ごろに振り分けが自動で回るようにしました。';
  Logger.log(msg);
  return msg;
}

/** SORT_DAILY_HOURS の時刻ごとにトリガーを作り、ID をまとめて覚える */
function createDailyTriggers_() {
  var ids = SORT_DAILY_HOURS.map(function (h) {
    return ScriptApp.newTrigger('runSort')
      .timeBased().everyDays(1).atHour(h)
      .inTimezone(Session.getScriptTimeZone() || 'Asia/Tokyo')
      .create().getUniqueId();
  });
  PropertiesService.getScriptProperties().setProperty(PROP_DAILY_TRIGGER, ids.join(','));
}

/** 自動実行を止める。以前の10分おきのトリガーもまとめて消す。 */
function removeSortTrigger() {
  var names = { runSort: 1, sortShippingOrdersBulk: 1, sortShippingOrders: 1 };
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (names[t.getHandlerFunction()]) { ScriptApp.deleteTrigger(t); n++; }
  });
  PropertiesService.getScriptProperties().deleteProperty(PROP_CONTINUE_TRIGGER);
  PropertiesService.getScriptProperties().deleteProperty(PROP_DAILY_TRIGGER);
  PropertiesService.getScriptProperties().setProperty(PROP_DAILY_OFF, '1');

  var msg = n + ' 件の自動実行を止めました。';
  Logger.log(msg);
  return msg;
}

/**
 * 毎朝のトリガーがあるか確かめ、無ければ入れる。runSort のたびに見る。
 * (以前は installSortTrigger を別に実行する必要があり、入れ忘れると
 *  毎朝の振り分けも要確認への移動も止まったままになっていた)
 */
function ensureDailyTrigger_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(PROP_DAILY_OFF)) return '止めてあります(installSortTrigger で再開)';
  var ids = String(props.getProperty(PROP_DAILY_TRIGGER) || '').split(',').filter(String);
  var live = {};
  ScriptApp.getProjectTriggers().forEach(function (t) { live[t.getUniqueId()] = true; });
  var have = ids.length === SORT_DAILY_HOURS.length && ids.every(function (id) { return live[id]; });
  if (have) return '入っています(毎日 ' + dailyHoursText_() + ')';

  // 足りない・時刻が変わったときは、続き用以外の runSort のトリガーを消して作り直す
  var cont = props.getProperty(PROP_CONTINUE_TRIGGER);
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'runSort' && t.getUniqueId() !== cont) ScriptApp.deleteTrigger(t);
  });
  createDailyTriggers_();
  return '入れました(毎日 ' + dailyHoursText_() + 'ごろ)';
}

/** 時間切れで残ったぶんを、少し後にもう一度回す。 */
function scheduleContinue_() {
  var t = ScriptApp.newTrigger('runSort').timeBased().after(SORT_CONTINUE_AFTER_MS).create();
  PropertiesService.getScriptProperties().setProperty(PROP_CONTINUE_TRIGGER, t.getUniqueId());
}

/**
 * 前回の続き用トリガーを消す。1回ぶんのトリガーは発火後も残るため。
 * 毎朝のトリガーは ID が違うので消さない。
 */
function clearContinueTrigger_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PROP_CONTINUE_TRIGGER);
  if (!id) return;

  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getUniqueId() === id) ScriptApp.deleteTrigger(t);
  });
  props.deleteProperty(PROP_CONTINUE_TRIGGER);
}


/* ---------------- 1ファイルぶんの処理 ---------------- */

function sortOne_(file, sizeFolders, doneNames, result) {
  var srcName = file.getName();

  // 日付と依頼Noはファイル名から取れる。ここは OCR に頼らない。
  //   出荷作業指図書_26.09.25_26-60749-0(1).pdf
  var m = srcName.match(/_(\d{2}\.\d{2}\.\d{2})_(\d{2}-\d+-\d+)(\(\d+\))?\s*\.pdf$/i);
  if (!m) {
    // 取り消された指図書は、元の名前の後ろに【取消】が付いて届き直す
    var cx = srcName.match(/_(\d{2}\.\d{2}\.\d{2})_(\d{2}-\d+-\d+)(\(\d+\))?\s*【取消】\s*\.pdf$/i);
    if (cx) return cancelCopies_(cx[1], cx[2] + (cx[3] || ''), doneNames, result);
    throw new Error('ファイル名から日付と依頼Noを読めません');
  }

  var date = m[1];                 // 26.09.25
  var orderNo = m[2] + (m[3] || ''); // 26-60749-0(1)

  // 出荷日が前日以前なら何もしない(当日出荷はコピーする)。日付はファイル名から取れるので
  // OCR を通す前に判定でき、そのぶん変換も走らない。
  if (SORT_SKIP_PAST && shipDateNum_(date) < sortTodayNum_) {
    result.対象外++;
    return 'past';
  }

  var prefix = date + '_' + orderNo + '_';

  // 同じ依頼No. の訂正版が後から届いていれば、こちら(古い版)はコピーしない
  var newest = revIndex_ && revIndex_.newest[orderNo];
  if (newest && newest.name !== srcName) { result.済み++; return 'older'; }

  // コピー済みなら OCR せずに飛ばす。
  // 出荷先は OCR 由来で実行ごとに揺れるため、完全一致では見ない。
  // 末尾の _ があるので 26-60754-0_ が 26-60754-0(1)_ に当たることはない。
  if (alreadyCopied_(prefix, doneNames)) { result.済み++; return 'already'; }

  var text = readPdfText_(file);

  var size = extractSizeKg_(text);

  var dest = size ? sizeFolders[size] : null;
  if (size && !dest && size !== BULK_KG) {
    // kg が容器の重さなど別の数(38kg など)だったときは、容量から引いたサイズで探す
    var lsize = literSizeKg_(text);
    if (lsize && sizeFolders[lsize]) { size = lsize; dest = sizeFolders[size]; }
  }
  if (!dest && size === BULK_KG) {
    // バルクのフォルダが無ければ作る
    var bid = childFolder_(SORT_DEST_ROOT_ID, BULK_FOLDER);
    dest = sizeFolders[size] = { id: bid, path: BULK_FOLDER };
    try { CacheService.getScriptCache().remove('sizeIndex:' + SORT_DEST_ROOT_ID); } catch (e) {}
  }
  if (!dest) {
    // サイズが読めない・合うフォルダが無いものは「その他」へ(飛ばすとアプリに出てこない)
    result.その他.push(srcName + (size ? ' — ' + size + 'kg' : ' — サイズ読めず'));
    size = 0;
    dest = { id: childFolder_(SORT_DEST_ROOT_ID, OTHER_FOLDER), path: OTHER_FOLDER };
  }

  // 出荷先はマスタを優先する。OCR の読みは会社名が崩れるため、
  // 得意先コードで引き当てて正しい表記に置き換える。
  var code = extractCustomerCode_(text);
  // 1774 と I774 のように、読み違えると別の得意先になるコードは出荷先の名前で選ぶ
  var destRead = extractDestination_(text);
  code = pickCustomerByName_(code, destRead);
  code = restoreDroppedHead_(code, destRead);
  code = fixShortCode_(code, destRead);
  var to = lookupCustomer_(code, destRead);

  if (!to) {
    to = extractDestination_(text);                 // マスタに無ければOCRの読み
    var raw = text.match(/出荷先[^\r\n]{0,40}/);
    result.未登録.push({
      コード: code || '読めず',
      OCRの名前: to,
      出荷先の行: raw ? raw[0] : '(出荷先が見つからない)',
      元: srcName
    });
  }

  var newName = copyName_(prefix, to);

  // 作る直前に、チェック完了にもう同じ指図書が無いかを名前の頭で直接確かめる(まとめて読んだ一覧の取りこぼしに備える)
  var had = doneAlready_({ name: newName, parents: [dest.id] });
  if (had) {
    console.log('もうチェック完了にあるのでコピーしない: ' + had.name + '(' + had.at + ')');
    doneNames.push(newName);
    result.済み++;
    return 'done-already';
  }

  var copy = DriveApp.getFolderById(dest.id).createFile(file.getBlob().setName(newName));

  // 得意先コードと数量などをファイルの説明に残す。あとでマスタの会社名が
  // 直されたとき、OCR をやり直さずにこのコピーの名前を直せる。
  // 数量・容器No. はアプリの日にちの一覧に出す。
  var info = extractOrderInfo_(text);
  // 自動仕分けが表紙・対比表を照らし合わせて(食い違えば AI で読み直して)決めた数量・容器No. があれば、それを使う
  try {
    var sp = Drive.Files.get(file.getId(), { supportsAllDrives: true, fields: 'properties' }).properties || {};
    if (sp.penQty) info[INFO_QTY] = String(Number(sp.penQty));
    if (sp.penRange) info[INFO_RANGE] = sp.penRange;
    if (sp.penHandDate) info[INFO_HAND] = sp.penHandDate;
  } catch (eP) { /* 読めなければ自分で読んだもの */ }
  if (code) info[INFO_CODE] = code;
  info[INFO_SIZE] = size ? sizeLabel_(size) : OTHER_FOLDER;   // 振り分けで決めたサイズ。チェック完了の仕分けに使う
  if (destRead) info[INFO_DEST] = destRead.slice(0, 40);

  // 訂正版: 前の版を説明欄で結び、まだチェック前の前の版のコピーはゴミ箱へ
  // (ページはアプリで最初に開いたときにつなぐ。ゴミ箱でも30日は読める)
  var first = firstContainer_(info[INFO_RANGE]) ||
              firstContainer_(toHalfAlnum_(text).slice(Math.max(0, toHalfAlnum_(text).indexOf('容器No'))));
  var prev = previousVersion_(orderNo, date, first);
  if (prev) {
    info[INFO_PREV] = prev.id;
    info[INFO_PREV_DATE] = prev.key;
    info[INFO_PREV_STATE] = prev.state;
    if (prev.state !== '完了') {
      Drive.Files.update({ trashed: true }, prev.id, null, { supportsAllDrives: true });
      // 依頼No. の違う前の版(60884-0(1) → 60884-0)は、元の指図書の名前では
      // 新しい版と結べない。コピーを消すと次の実行でまたコピーされるので覚えておく
      if (prev.no !== orderNo) rememberSuperseded_(prev.key + '_' + prev.no + '_');
    }
    result.訂正版 = (result.訂正版 || []).concat(
      newName + '  ← 前の版 ' + prev.key + '(' + prev.state + ')');
  }
  copy.setDescription(writeInfo_(info));

  doneNames.push(newName);   // 同じ実行の中でも二重にコピーしない
  result.コピー.push(dest.path + '/' + newName);
  return 'copied';
}


/** コピーの名前。振り分け時と、あとで直すときで同じ付け方にする。 */
function copyName_(prefix, to) {
  return prefix + (to || '出荷先不明') + '.pdf';
}

/* ---------------- コピーの説明欄 ----------------
 * 1行に1項目、「名前:値」で書く。1行目は得意先コード。
 *   得意先コード:5200
 *   数量:40
 *   容器No:HXP84961~HXP85000
 *   時間指定:9:00以降
 *   品名:新軽量47L (20kg)
 * 以前のコピーは「得意先コード:5200」の1行だけ。そのままでも読める。
 */
var INFO_CODE = '得意先コード', INFO_QTY = '数量', INFO_RANGE = '容器No',
    INFO_TIME = '時間指定', INFO_ITEM = '品名', INFO_SIZE = '容器サイズ',
    INFO_DEST = '出荷先の読み',     // OCR で読んだ出荷先(似たコードの見分けに使う)
    INFO_HAND = '手書きの出荷日',    // 自動仕分けが AI で読んだ、手書きで書き直された出荷日(「12/23(印字 12/15)」)
    INFO_GROUP = 'グループNO';      // 指図書の「グループNO」(置場のロット)。アプリの「まとめて開く」に使う(12/24)
// 訂正版のとき: 前の版のファイル ID・出荷日・状態(未/途中保存/完了)、
// アプリで前の版のページをつないだら 結合:済
var INFO_PREV = '前の版', INFO_PREV_DATE = '前の版の出荷日', INFO_PREV_STATE = '前の版の状態',
    INFO_MERGED = '結合';
// チェック完了のときに現場で入れる作業量(作業内容一覧のうち、指図書から分からない列)。
// 書くのは Code.js の withWork_。ここに並べておかないと、振り分けがチェック完了の
// 説明欄を書き直したとき(容器サイズ・得意先コードの読み足し)に消えてしまう。
var INFO_TOUCHUP = 'タッチアップ', INFO_NEJI = 'ネジ山修正', INFO_PNURI = 'P塗り',
    INFO_OFFLINE = 'オフライン対応', INFO_EXTRA = '追加作業', INFO_EXTRA_QTY = '追加作業数',
    INFO_DONE_AT = 'チェック完了日時';
var INFO_WORK_NUM_KEYS = [INFO_TOUCHUP, INFO_NEJI, INFO_PNURI, INFO_OFFLINE];
var INFO_WORK_KEYS = INFO_WORK_NUM_KEYS.concat([INFO_EXTRA, INFO_EXTRA_QTY, INFO_DONE_AT]);
var INFO_KEYS = [INFO_CODE, INFO_QTY, INFO_RANGE, INFO_TIME, INFO_ITEM, INFO_SIZE, INFO_DEST, INFO_HAND, INFO_GROUP,
                 INFO_PREV, INFO_PREV_DATE, INFO_PREV_STATE, INFO_MERGED].concat(INFO_WORK_KEYS);

function readInfo_(desc) {
  var out = {};
  String(desc || '').split(/\r?\n/).forEach(function (line) {
    var i = line.indexOf(':');
    if (i > 0) out[line.slice(0, i).trim()] = line.slice(i + 1).trim();
  });
  return out;
}

function writeInfo_(info) {
  // _読めず などの印(先頭が _ の行)も残す
  var keys = INFO_KEYS.filter(function (k) { return info[k]; })
    .concat(Object.keys(info).filter(function (k) { return k.charAt(0) === '_' && info[k]; }));
  return keys.map(function (k) { return k + ':' + info[k]; }).join('\n');
}

/**
 * 指図書の本文から、作業指示一覧に載せる項目を取る。読めないものは入れない。
 *   数量 … 対比表の「数量 40本」を先に見る。無ければ 1枚目の「数量: 40」
 */
/**
 * 数量と容器No. を、指図書の中の別々の書き方で照らし合わせて決める。
 *   表紙の「数量」/ 対比表の「72 本」/ 容器No. の続き番号の本数 / 対比表に並んだ容器No. の数
 * 2つ以上が同じ数を指していれば、それを採る(どれも1つずつなら表紙の数量のまま)。
 *   26-70495-0(3): 表紙を 12 と読んだが、「72 本」と容器No.(HEP94301~94372)は 72 → 72
 *   26-11053: 容器No. を 2本分と読み違えたが、表紙と対比表は 50 → 数量 50 のまま。対比表の並びが
 *             50本の続き番号なら、容器No. もそこから直す
 */
function reconcileQty_(t, info) {
  var votes = {}, vote = function (n) { if (n > 0 && n < 1000) votes[n] = (votes[n] || 0) + 1; };
  var cover = Number(info[INFO_QTY]) || 0;
  vote(cover);
  var rn = countRange_(info[INFO_RANGE]);
  vote(rn);
  // 「◯本」で一番多く出てくる数(同数で並んだら使わない)
  var hon = {}, m, re = /(^|[^\d])(\d{1,3})\s*本/g;
  while ((m = re.exec(t))) hon[m[2]] = (hon[m[2]] || 0) + 1;
  var honTop = 0, honN = 0, tie = false;
  Object.keys(hon).forEach(function (k) {
    if (hon[k] > honN) { honTop = Number(k); honN = hon[k]; tie = false; } else if (hon[k] === honN) tie = true;
  });
  if (!tie) vote(honTop);
  // 対比表に並んだ容器No.(頭の記号が一番多いもの)。抜けなく続き番号なら、その数
  var list = listedContainers_(t);
  // (表紙の「容器No: A ~ B」の2つだけでは数えない。読み違えた範囲そのものを数えてしまうので3つ以上のとき)
  if (list && list.full && list.n >= 3) vote(list.n);

  var best = cover, bestV = 0;
  Object.keys(votes).forEach(function (k) {
    if (votes[k] > bestV || (votes[k] === bestV && Number(k) === cover)) { best = Number(k); bestV = votes[k]; }
  });
  if (bestV < 2) return;                      // 照らし合わせても決まらない
  if (best !== cover) info[INFO_QTY] = String(best);
  if (rn !== best && list && list.full && list.n >= 3 && list.n === best) info[INFO_RANGE] = list.from + '~' + list.to;
}

/** 文書に出てくる容器No.(HEP93293 など)のうち、頭の記号が一番多いもの。{n, from, to, full(抜けなく続き番号)} */
function listedContainers_(t) {
  var codes = String(t).replace(/\s/g, '').match(/[A-Z]{3}\d{5}/g) || [];
  var by = {};
  codes.forEach(function (c) { (by[c.slice(0, 3)] = by[c.slice(0, 3)] || {})[c.slice(3)] = true; });
  var pre = null, most = 0;
  Object.keys(by).forEach(function (k) { var n = Object.keys(by[k]).length; if (n > most) { most = n; pre = k; } });
  if (!pre || most < 2) return null;
  var nums = Object.keys(by[pre]).map(Number).sort(function (a, b) { return a - b; });
  var lo = nums[0], hi = nums[nums.length - 1];
  var pad = function (n) { return pre + ('00000' + n).slice(-5); };
  return { n: nums.length, from: pad(lo), to: pad(hi), full: hi - lo + 1 === nums.length };
}

function extractOrderInfo_(text) {
  var t = toHalfAlnum_(text), info = {}, m;

  m = t.match(/数量[\s:：]*(\d{1,4})\s*本/) || t.match(/数量\s*[:：]\s*(\d{1,4})(?!\d)/);
  if (m) info[INFO_QTY] = String(Number(m[1]));

  m = t.match(/容器(?:No|NO|№)\.?\s*[:：]?\s*([A-Z]{1,4}\d{3,7})[\s\\~〜～\-]+([A-Z]{1,4}\d{3,7})/);
  if (m) info[INFO_RANGE] = m[1] + '~' + m[2];
  if (!info[INFO_RANGE]) {
    // 「容器No:」と2つの番号のあいだに ~ が読めず、改行で分かれていることがある(26-70495-0(4) HEP94374 / HEP94444)。
    // 「容器No」のすぐ後ろに、頭の記号が同じで後ろの方が大きい番号が2つ並んでいれば範囲とみなす
    var re = /容器(?:No|NO|№)/g, hit;
    while (!info[INFO_RANGE] && (hit = re.exec(t))) {
      var codes = t.slice(hit.index, hit.index + 80).match(/[A-Z]{1,4}\d{3,7}/g) || [];
      if (codes.length < 2) continue;
      var a = codes[0].match(/^([A-Z]+)(\d+)$/), b = codes[1].match(/^([A-Z]+)(\d+)$/);
      if (a && b && a[1] === b[1] && a[2].length === b[2].length &&
          (Number(b[2]) > Number(a[2]) || (b[2] === a[2] && Number(info[INFO_QTY] || 1) === 1))) {
        info[INFO_RANGE] = codes[0] + '~' + codes[1];
      }
    }
  }

  // 1本だけの指図書(表紙が「HEP86446 ~ HEP86446」)で片方しか読めなかったとき。
  // 数量が 1 で、文書に出てくる容器No. がどれも同じなら、その1本に決める(26-61255-0(7) など 12/25)
  if (!info[INFO_RANGE] && Number(info[INFO_QTY]) === 1) {
    var all = t.match(/[A-Z]{3}\d{5}(?!\d)/g) || [];
    if (all.length && all.every(function (c) { return c === all[0]; })) info[INFO_RANGE] = all[0] + '~' + all[0];
  }

  reconcileQty_(t, info);

  // 数量の欄が読めなくても、容器No. が続き番号なら本数は数えられる
  // (数量の数字が Tel の行の下に回って読めなかった 26-60891 など)
  if (!info[INFO_QTY]) {
    var n = countRange_(info[INFO_RANGE]);
    if (n) info[INFO_QTY] = String(n);
  }

  var grp = extractGroupNo_(t);
  if (grp) info[INFO_GROUP] = grp;

  m = t.match(/時間指定[ \t:：]*([^\r\n]{1,20})/);
  if (m && /\d/.test(m[1])) info[INFO_TIME] = m[1].replace(/\s+/g, '').trim();

  // 品名は容量(◯◯L か ◯◯kg)を含む行だけ採る。「品名:」の次の行に
  // 別の欄(数量など)が読まれていることがあるため、3行先まで探す
  m = t.match(/品名[\s:：]*((?:[^\r\n]*\r?\n?){1,3})/);
  if (m) {
    var line = m[1].split(/\r?\n/).filter(function (l) { return /\d\s*(L|kg)/i.test(l); })[0];
    if (line) info[INFO_ITEM] = line.replace(/^.*?品名[\s:：]*/, '').replace(/LP\s*\S*容器.*$/, '')
                                   .replace(/\s+/g, ' ').trim().slice(0, 40);
  }

  return info;
}


/**
 * 「グループNO: 850」(表紙)・「グループNo 850」(対比表)の番号。
 * OCR は「グループ」をよく崩す(「伊儿-NO:」「7°NO: 127」)。次の3通りで探し、いちばん多く出た番号にする。
 *   1. 「グル?プ NO: 850」
 *   2. 崩れた見出し + 「NO:」+ 数字(容器No・整理No・依頼No・ONO は除く。間に改行があってもよい。数字の後ろは空白か終わり)
 *   3. 対比表の見出し行「… グループNo」(崩れていてもよい)の次の行「2026/12/29 支給品 127」(日付の後ろの数字)
 * 0 はグループ無し(その他の容器など)。
 */
function extractGroupNo_(t) {
  var count = {}, first = '';
  function add(v) {
    var g = String(Number(v));
    if (g === '0' || g === 'NaN') return;
    if (!first) first = g;
    count[g] = (count[g] || 0) + 1;
  }
  var hit, re1 = /グル.?プ\s*N\s*[oO0]\.?[\s:：]*(\d{1,4})(?![\d\/.])/g;
  while ((hit = re1.exec(t))) add(hit[1]);
  var re2 = /(\S{0,6}?)N\s*[oO0][ \t]*[:：]\s*(\d{1,4})(?=\s|$)/g;   // 「NO:」と数字が行で分かれることもある(「一 NO:\n\n857」)
  while ((hit = re2.exec(t))) {
    if (/容器|整理|依|頼|賴|^O$|ONO|BCD/.test(hit[1])) continue;
    add(hit[2]);
  }
  // 対比表の見出しは崩れていてもよい(「发儿- No\n\n2026/12/28 自社製 858」)。見出し行が「No」で終わり、次の行が日付で始まるもの
  var re3 = /N[oO0][ \t]*\n\s*\d{4}\/\d{1,2}\/\d{1,2}[^\d\n]*(\d{1,4})(?=\s|$)/g;
  while ((hit = re3.exec(t))) add(hit[1]);
  if (!first) return '';
  var best = first;
  Object.keys(count).forEach(function (g) { if (count[g] > count[best]) best = g; });
  return best;
}


/* ---------------- 得意先マスタ ---------------- */

/**
 * 得意先マスタの表の URL を実行ログに出す。表を開きたいとき用。
 *
 * 表の見方
 *   A列 得意先コード / B列 会社名 / C列 OCRの読み(参考) / D列 例
 *   B列が空欄の行は、振り分けで見つかった新しい得意先。
 *   C列の読みと原本を見比べて、B列に正しい会社名を書く。
 *   書いた名前は次の実行から使われ、既に作ったコピーの名前も直る。
 */
function openCustomerMaster() {
  var url = 'https://docs.google.com/spreadsheets/d/' + masterId_() + '/edit';
  Logger.log(url);
  return url;
}

/**
 * 得意先マスタの ID。無ければ作る。
 *
 * CSV を Drive に投げると変換されてスプレッドシートになる。
 * SpreadsheetApp を使うと spreadsheets スコープが要り、再認可で
 * ウェブアプリにも影響が出るため、この作り方にしている。
 */
function masterId_() {
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PROP_MASTER_SHEET);

  if (id) {
    try {
      if (!DriveApp.getFileById(id).isTrashed()) return id;
    } catch (e) { /* 消されていれば作り直す */ }
  }

  var ss = Drive.Files.create(
    {
      name: '得意先マスタ（指図書振り分け用）',
      mimeType: MimeType.GOOGLE_SHEETS,
      parents: [MASTER_PARENT_ID]
    },
    Utilities.newBlob(MASTER_HEADER.join(',') + '\n', 'text/csv', 'master.csv'),
    { supportsAllDrives: true }
  );
  props.setProperty(PROP_MASTER_SHEET, ss.id);
  return ss.id;
}

var MASTER_HEADER = ['得意先コード', '会社名', 'OCRの読み・以前の名前(参考)', '例・出荷実績'];
var OLD_NAME_SEP = ' / ';
var PROP_MASTER_SEED = 'MASTER_SEED_VERSION';

/**
 * 出荷実績(MasterSeed.js)を得意先マスタに取り込む。版ごとに1回だけ。
 *
 * 会社名(B列)は実績の略称にそろえる。それまでの名前は C列に残す
 * (コードの記録が無い古いコピーを、その名前から探して付け替えるため)。
 * 実績に無いコードの行はそのまま残す。
 * 会社名が空欄だった行(振り分けで見つかった未登録の得意先)も埋まる。
 *
 * @return {number|string} 変えた行の数。取り込み済みなら '済み'
 */
function applyMasterSeed_() {
  var props = PropertiesService.getScriptProperties();
  if (props.getProperty(PROP_MASTER_SEED) === MASTER_SEED_VERSION) return '済み';

  var rows = readMasterRows_();
  var at = {};
  rows.forEach(function (r, i) { at[codeKey_(r[0])] = i; });

  var changed = 0;
  MASTER_SEED.forEach(function (s) {
    var code = s[0], name = s[1], note = '出荷実績 ' + s[3] + '件・最終 ' + s[2];
    var i = at[codeKey_(code)];
    if (i === undefined) {
      rows.push([code, name, '', note]);
      at[codeKey_(code)] = rows.length - 1;
      changed++;
      return;
    }
    var r = rows[i];
    // B列は、空欄か、前の版の略称のまま(手で直していない)ときだけ新しい略称にする。
    // 手で直した会社名は上書きしない
    var prev = s[4] || '';
    if (r[1] !== name && (!r[1] || (prev && r[1] === prev))) {
      if (r[1]) r[2] = addOldName_(r[2], r[1]);
      r[1] = name;
      changed++;
    }
    r[3] = note;
  });

  // 会社名が空欄の行を上に、あとはコード順
  rows.sort(function (a, b) {
    if (!a[1] !== !b[1]) return a[1] ? 1 : -1;
    var x = codeKey_(a[0]), y = codeKey_(b[0]);
    var nx = /^\d+$/.test(x), ny = /^\d+$/.test(y);
    if (nx && ny) return Number(x) - Number(y);
    if (nx !== ny) return nx ? -1 : 1;
    return x < y ? -1 : x > y ? 1 : 0;
  });

  var csv = [MASTER_HEADER].concat(rows).map(function (r) {
    return r.map(csvCell_).join(',');
  }).join('\n') + '\n';
  Drive.Files.update({}, masterId_(), Utilities.newBlob(csv, 'text/csv', 'master.csv'),
                     { supportsAllDrives: true });

  props.setProperty(PROP_MASTER_SEED, MASTER_SEED_VERSION);
  customerMasterCache_ = null;
  return changed;
}

function addOldName_(list, name) {
  var parts = String(list || '').split(OLD_NAME_SEP).map(function (x) { return x.trim(); })
    .filter(function (x) { return x; });
  if (parts.indexOf(name) < 0) parts.push(name);
  return parts.join(OLD_NAME_SEP);
}

/**
 * 表の中身を行の配列で返す(見出しは除く)。
 * 空欄の列も落とさず、4列にそろえて返す。
 */
function readMasterRows_() {
  var res = UrlFetchApp.fetch(
    'https://www.googleapis.com/drive/v3/files/' + masterId_() + '/export?mimeType=text/csv',
    {
      headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
      muteHttpExceptions: true
    }
  );
  if (res.getResponseCode() !== 200) {
    throw new Error('得意先マスタを読めません (HTTP ' + res.getResponseCode() + ')');
  }

  return parseCsv_(res.getContentText()).slice(1)
    .filter(function (row) { return String(row[0] || '').trim(); })
    .map(function (row) {
      var r = [];
      for (var i = 0; i < MASTER_HEADER.length; i++) r.push(String(row[i] || '').trim());
      return r;
    });
}

/**
 * マスタに無い得意先を表に書き足す。会社名(B列)は空欄のまま。
 * OCR の読みは崩れていることが多いので、会社名には入れず参考として残す。
 * 既に表にあるコード(会社名が空欄のものも含む)は足さない。
 *
 * 足した行は見つけやすいよう見出しのすぐ下に入れる。
 * 既存の行の並びは変えない。
 *
 * @return {number} 足した件数
 */
function appendUnknownCustomers_(unknowns) {
  var fresh = (unknowns || []).filter(function (u) { return u.コード && u.コード !== '読めず'; });
  if (!fresh.length) return 0;

  var rows = readMasterRows_();
  var have = {};
  rows.forEach(function (r) { have[codeKey_(r[0])] = true; have['~' + fuzzyKey_(r[0])] = true; });

  var add = [];
  fresh.forEach(function (u) {
    var k = codeKey_(u.コード);
    if (have[k] || have['~' + fuzzyKey_(u.コード)]) return;
    have[k] = true;
    add.push([u.コード, '', u.OCRの名前 || '', u.例 || u.元 || '']);
  });
  if (!add.length) return 0;

  var csv = [MASTER_HEADER].concat(add, rows).map(function (r) {
    return r.map(csvCell_).join(',');
  }).join('\n') + '\n';

  Drive.Files.update({}, masterId_(), Utilities.newBlob(csv, 'text/csv', 'master.csv'),
                     { supportsAllDrives: true });
  customerMasterCache_ = null;
  return add.length;
}

/**
 * 得意先コードの突き合わせ用に正す。
 *
 * CSV をスプレッドシートに変換すると 0820 が数値扱いになり 820 に
 * なってしまう。表の側を直しても入力のたびに同じことが起きるため、
 * 数字だけのコードは先頭のゼロを無視して比べる。
 */
function codeKey_(code) {
  code = String(code || '').trim().toUpperCase();
  // CSV をスプレッドシートに変換すると 0820 が数値扱いになり 820 に
  // なる。表を直しても入力のたびに同じことが起きるため、数字だけの
  // コードは先頭のゼロを無視して比べる。
  return /^\d+$/.test(code) ? String(Number(code)) : code;
}

/**
 * OCR は O と 0、I と 1、G と 6 を取り違える(B070 を BO70、G899 を 6899 と読む)ので、数字側に
 * 寄せたキー。ただし I774 と 1774 のように本当に別のコードもあるため、
 * これはそのままのコードで見つからなかったときの控えにだけ使う。
 */
function fuzzyKey_(code) {
  code = String(code || '').trim().toUpperCase();
  // OCR の読み違いやすい字をそろえる(O↔0、I↔1、G↔6)。完全一致で見つからず、
  // この形で1社だけに当たるときにしか使わない
  if (/\d/.test(code)) code = code.replace(/O/g, '0').replace(/I/g, '1').replace(/G/g, '6');
  return codeKey_(code);
}

/**
 * 似たコードの見分け。マスタに、読み替えると同じ形になるコードが2つ以上
 * ある(1774 と I774、6757 と G757 など)とき、OCR で読んだ出荷先の名前に
 * よく合う方を選ぶ。はっきり差が付かなければ元のコードのまま。
 */
var customerNamesCache_ = null;
function customerNames_() {
  if (customerNamesCache_) return customerNamesCache_;
  var names = {}, twins = {};
  readMasterRows_().forEach(function (r) {
    var k = codeKey_(r[0]);
    if (!k || !r[1]) return;
    names[k] = [r[1]].concat(String(r[2] || '').split(OLD_NAME_SEP))
      .map(function (n) { return String(n).trim(); }).filter(Boolean);
    var f = fuzzyKey_(r[0]);
    twins[f] = twins[f] || [];
    if (twins[f].indexOf(k) < 0) twins[f].push(k);
  });
  customerNamesCache_ = { names: names, twins: twins };
  return customerNamesCache_;
}

function hasTwinCode_(code) {
  return (customerNames_().twins[fuzzyKey_(code)] || []).length > 1;
}

function pickCustomerByName_(code, dest) {
  if (!code || !dest) return code;
  var c = customerNames_();
  var list = c.twins[fuzzyKey_(code)] || [];
  if (list.length < 2) return code;
  var scored = list.map(function (k) {
    var best = 0;
    (c.names[k] || []).forEach(function (n) { best = Math.max(best, nameScore_(n, dest)); });
    return { k: k, s: best };
  }).sort(function (a, b) { return b.s - a.s; });
  // OCR の名前は崩れやすいので、合う割合は低めでも、もう一方との差がはっきりしていれば選ぶ
  if (scored[0].s >= 0.3 && scored[0].s - scored[1].s >= 0.25) return scored[0].k;
  return code;
}

/**
 * マスタの名前が OCR の出荷先にどれだけ出てくるか(0〜1)。
 * 2文字の並びの割合と、1文字ずつの割合(×0.8)の大きい方。
 * OCR はカタカナを形の似た漢字・記号に読み違える(エネロ → 工口)ので、
 * 比べる前にそろえる。
 */
var OCR_LOOKALIKE = {
  '工': 'エ', '口': 'ロ', '力': 'カ', '夕': 'タ', '卜': 'ト', '八': 'ハ', '儿': 'ル',
  '二': 'ニ', '三': 'ミ', '一': 'ー', '入': 'ス', '乂': 'メ', '才': 'オ', '千': 'チ',
  '于': 'テ', '刀': 'フ', '匕': 'ヒ', '卩': 'P', 'ㄨ': 'メ', 'ㄦ': 'ル', 'ㄌ': 'ム', 'ㄧ': 'ー',
  '鄉': '郷', '輕': '軽'
};
function nameScore_(name, dest) {
  var norm = function (s) {
    s = toHalfAlnum_(s).replace(/株式会社|有限会社|\(株\)|（株）|㈱|\(有\)|㈲/g, '')
      .replace(/[\s　・,.、。()（）]/g, '');
    return s.replace(/./g, function (c) { return OCR_LOOKALIKE[c] || c; });
  };
  var a = norm(name), b = norm(dest);
  if (!a || !b) return 0;
  var hit2 = 0, total2 = 0, hit1 = 0;
  for (var i = 0; i < a.length; i++) {
    if (b.indexOf(a.charAt(i)) >= 0) hit1++;
    if (i < a.length - 1) {
      total2++;
      if (b.indexOf(a.substr(i, 2)) >= 0) hit2++;
    }
  }
  var bi = total2 ? hit2 / total2 : 0;
  return Math.max(bi, 0.8 * hit1 / a.length);
}

/** ファイル名の日付を見て、出荷日が前日以前かどうか(当日出荷は対象)。読めなければ対象扱い。 */
function isPastFile_(name) {
  var m = name.match(/_(\d{2}\.\d{2}\.\d{2})_/);
  return m ? shipDateNum_(m[1]) < sortTodayNum_ : false;
}

/** '26.09.25' を 20260925 にする。比較しやすい形にするだけ。 */
function shipDateNum_(date) {
  var p = date.split('.');
  return Number('20' + p[0] + p[1] + p[2]);
}

/** CSV の1セル。区切りや引用符を含むときだけ囲う。 */
function csvCell_(v) {
  v = String(v);
  return /[",\r\n]/.test(v) ? '"' + v.replace(/"/g, '""') + '"' : v;
}

/** マスタを読み込む。1回の実行につき1度だけ取りに行く。 */
var customerMasterCache_ = null;

var customerFuzzyCache_ = null;

function loadCustomerMaster_() {
  if (customerMasterCache_) return customerMasterCache_;

  var map = {}, fuzzy = {};
  readMasterRows_().forEach(function (r) {
    var code = codeKey_(r[0]);
    if (!code || !r[1]) return;              // 会社名が空欄の行は未登録扱い
    map[code] = r[1];
    // 読み替えたキーが別のコードとぶつかるときは、控えには使わない
    var f = fuzzyKey_(r[0]);
    fuzzy[f] = (f in fuzzy && fuzzy[f] !== r[1]) ? null : r[1];
  });

  customerMasterCache_ = map;
  customerFuzzyCache_ = fuzzy;
  return map;
}

/** 引用符付きに対応した最小限の CSV 解析。 */
function parseCsv_(text) {
  var rows = [], row = [], cell = '', quoted = false;

  for (var i = 0; i < text.length; i++) {
    var c = text.charAt(i);

    if (quoted) {
      if (c === '"') {
        if (text.charAt(i + 1) === '"') { cell += '"'; i++; }
        else quoted = false;
      } else cell += c;
      continue;
    }

    if (c === '"') quoted = true;
    else if (c === ',') { row.push(cell); cell = ''; }
    else if (c === '\n') { row.push(cell); rows.push(row); row = []; cell = ''; }
    else if (c !== '\r') cell += c;
  }
  if (cell || row.length) { row.push(cell); rows.push(row); }
  return rows;
}

/**
 * 出荷先の行から得意先コードだけを取る。
 * 区切りが無く漢字が続く形(8537株小国資源開発)があるため、
 * 直後が英数字でなければ区切りとみなす。
 */
function extractCustomerCode_(text) {
  // コロンが無い書式がある(出荷先 0820 ひかり工機株式会社)。
  // 付いていない場合も拾えるようにする。
  // 出荷先とコードの間に OCR が拾った記号(: や ・)が挟まる回がある。
  // 記号か空白なら数文字まで読み飛ばす。
  var m = toHalfAlnum_(text).match(/出荷先[^0-9A-Za-z\r\n]{0,4}([0-9A-Za-z]{3,5})(?![0-9A-Za-z])/);
  return (m && /\d/.test(m[1])) ? trimOverreadCode_(m[1].toUpperCase()) : '';
}

/**
 * コードの直後の会社名の1文字目を数字に読んだもの(2120グッドライフ → 21205)を
 * 4文字に戻す。5文字のままマスタに無く、先頭4文字ならマスタにあるときだけ。
 */
function trimOverreadCode_(code) {
  if (!code || code.length !== 5) return code;
  var map = loadCustomerMaster_();
  if (map[codeKey_(code)]) return code;
  var head = code.slice(0, 4);
  return map[codeKey_(head)] ? head : code;
}

/**
 * 全角の英数字を半角にする。
 * OCR が ０８２０ のように全角で返す回があり、そのときコードとして
 * 拾えず、ファイル名にコードが残ってしまう。比較の前に揃える。
 */
function toHalfAlnum_(s) {
  return String(s || '').replace(/[０-９Ａ-Ｚａ-ｚ]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  });
}

/**
 * 読み取ったコードでマスタを引く。先頭ゼロの違いは吸収する。
 * dest(OCR の出荷先)を渡すと、O↔0・I↔1・G↔6 の読み替えでしか当たらない
 * ときに名前を確かめる。マスタに無い 6085(横田ガス)が G085(東邦液化ガス)に
 * 当たったように、別の得意先に化けるのを防ぐ。
 */
var FUZZY_MIN_NAME_SCORE = 0.2;
function lookupCustomer_(code, dest) {
  if (!code) return '';
  var map = loadCustomerMaster_();
  var exact = map[codeKey_(code)];
  if (exact) return exact;
  var fz = customerFuzzyCache_[fuzzyKey_(code)] || '';
  if (fz && dest && nameScore_(fz, dest) < FUZZY_MIN_NAME_SCORE) return '';
  return fz;
}


/* ---------------- PDF を読む ---------------- */

/**
 * PDF を Google ドキュメントへ変換して本文を取り出す。
 * 変換物は読み終えたら必ず捨てる。
 *
 * 本文の取得に DocumentApp は使わない。documents スコープが要るため、
 * マニフェストにスコープを足す→再認可、となってウェブアプリ側にも
 * 影響が出る。Drive API の export なら既にある drive スコープで済む。
 */
function readPdfText_(file) {
  var doc = null;
  try {
    // 変換先は自分のマイドライブ(親を指定しない)。共有ドライブを汚さない。
    var opts = SORT_OCR_LANGUAGE ? { ocrLanguage: SORT_OCR_LANGUAGE } : {};
    doc = Drive.Files.create(
      { name: 'conv_' + Utilities.getUuid(), mimeType: MimeType.GOOGLE_DOCS },
      file.getBlob(),
      opts
    );

    var res = UrlFetchApp.fetch(
      'https://www.googleapis.com/drive/v3/files/' + doc.id + '/export?mimeType=text/plain',
      {
        headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
        muteHttpExceptions: true
      }
    );
    if (res.getResponseCode() !== 200) {
      throw new Error('本文を取り出せません (HTTP ' + res.getResponseCode() + ')');
    }
    return res.getContentText();

  } finally {
    if (doc && doc.id) {
      try { DriveApp.getFileById(doc.id).setTrashed(true); } catch (e) {}
    }
  }
}

// 容量と容器サイズの対応。指図書の実物で確認した組み合わせ。
// kg を読めなかったときの控えに使う。
var LITER_TO_KG = { 19: 8, 24: 10, 47: 20, 71: 30, 118: 50 };

/**
 * 品名から容器サイズを取る。
 *   24L (10kg) LPガス容器 → 10
 *
 * まず (◯◯kg) を探す。複数の値が混じっていたら判断できないものとして扱う。
 * kg を読めなかった場合だけ、容量(◯◯L)から引く。OCR は 50kg を
 * 読み落とすことがあるが、118L の方は残っていることが多い。
 */
// バルク貯槽。容器サイズの代わりにこの値で扱う(フォルダは ◆容器種類別/バルク)
var BULK_KG = 9999;
var BULK_FOLDER = 'バルク';

/** バルク貯槽の指図書か(品名「7000Lit バルク貯槽」など。OCR でバルクは崩れやすいので貯槽で見る) */
function isBulkText_(text) {
  var t = toHalfAlnum_(text);
  return /貯槽/.test(t) || /\d{4,5}\s*Lit/i.test(t);
}

/** 説明欄に書くサイズ: 50 / バルク */
function sizeLabel_(kg) {
  return kg === BULK_KG ? BULK_FOLDER : String(kg);
}

function extractSizeKg_(text) {
  if (isBulkText_(text)) return BULK_KG;
  var kgCounts = countNumbers_(text, /(\d{1,3})\s*kg/gi);

  var kg = onlyOne_(kgCounts);
  if (kg) return kg;

  // kg を読めない、または複数に割れた場合は容量から引く
  var lk = literSizeKg_(text);
  if (lk) return lk;

  // それでも決まらないときだけ、kg のうち一番多く出た値を使う。
  // 同数なら決めない。振り分け先のフォルダが無ければ呼び出し側で弾かれる。
  return dominant_(kgCounts);
}

/**
 * 容量(L)から容器サイズを引く。「118L (50kg)」のほか「118Lit HFPO容器」のように Lit と書くものもある
 * (26-80039 ユニマテック。kg が無く、別紙の「@38 kg」(重さ)だけを拾って振り分けられなかった)。
 */
function literSizeKg_(text) {
  var liter = onlyOne_(countNumbers_(toHalfAlnum_(text), /(\d{1,3})\s*L(?:it)?(?=[\s(（]|$)/gim));
  return (liter && LITER_TO_KG[liter]) || 0;
}

/** 正規表現で拾えた数の出現回数を数える。 */
function countNumbers_(text, re) {
  var counts = {}, m;
  while ((m = re.exec(text)) !== null) {
    var n = Number(m[1]);
    counts[n] = (counts[n] || 0) + 1;
  }
  return counts;
}

/** 1種類しか無ければその値。複数あれば0。 */
function onlyOne_(counts) {
  var keys = Object.keys(counts);
  return keys.length === 1 ? Number(keys[0]) : 0;
}

/** 一番多く出た値。同数で並んだ場合は決めない。 */
function dominant_(counts) {
  var best = 0, bestN = 0, tie = false;
  Object.keys(counts).forEach(function (k) {
    var n = counts[k];
    if (n > bestN) { best = Number(k); bestN = n; tie = false; }
    else if (n === bestN) { tie = true; }
  });
  return tie ? 0 : best;
}

/**
 * 出荷先を取る。先頭の得意先コードは落とす。
 *   出荷先: 6757 株式会社チョープロ 大島営業所 → 株式会社チョープロ 大島営業所
 *   出荷先: G737 (株)りゅうせき 中部物流センター → (株)りゅうせき 中部物流センター
 */
function extractDestination_(text) {
  // 「出荷先」は1枚目のほかに、対比表・別紙にも出てくる。1枚目は字が崩れやすく
  // (ツバメガスフロンティア → 八メ书ㄨㄣˊㄗ)、対比表の方がきれいに読めることが多い。
  // 全部拾って、崩れた字のいちばん少ないものを使う(同じなら先に出てきた方)。
  var best = null;
  destinationCandidates_(text).forEach(function (c, i) {
    var bad = garbleScore_(c);
    if (!best || bad < best.bad) best = { name: c, bad: bad };
  });
  return best ? best.name : '';
}

/** 「出荷先」の後ろ(同じ行、無ければ次の数行)から、出荷先の名前らしいものを集める */
function destinationCandidates_(text) {
  var lines = String(text || '').split(/\r?\n/);
  var out = [];
  for (var i = 0; i < lines.length; i++) {
    var m = lines[i].match(/出荷先[:：]?[ \t　]*(.*)$/);
    if (!m) continue;
    var rest = sanitizeName_(stripCustomerCode_(m[1].replace(/\s+/g, ' ').trim()));
    if (looksLikeName_(rest)) { out.push(rest); continue; }
    for (var j = i + 1; j < lines.length && j <= i + 8; j++) {
      var l = sanitizeName_(stripCustomerCode_(lines[j].replace(/\s+/g, ' ').trim()));
      if (!l) continue;
      if (looksLikeName_(l)) { out.push(l); break; }
    }
  }
  return out;
}

/** 名前らしい行か。番号・日付・住所・ほかの欄の見出しは外す */
function looksLikeName_(s) {
  if (!s || !/[ぁ-んァ-ヶ一-龠]/.test(s)) return false;
  if (/^(No|依頼|容器|数量|品名|支給品|刻印|出荷希望日|バーコード|グループ)/.test(s)) return false;
  if (/^\d|\d{2}\/\d{2}/.test(s)) return false;
  if (/[都道府県].{0,4}[市郡区町村]/.test(s) && !/(株|有|会社|センター|営業所|支店)/.test(s)) return false;
  return true;
}

/**
 * 字の崩れ具合。OCR がカタカナを注音記号(ㄨㄣ)や中国の簡体字(书)、
 * 形の似た部首(艹术卜)に読んだもの、名前の途中の数字の並びを数える。
 */
var GARBLE_CHARS = /[\u3105-\u312f\u02c7\u02ca\u02cb\u02d9书弋艹术厶儿卜乂刂丷亻冫穷弯]/g;
function garbleScore_(s) {
  var n = (String(s).match(GARBLE_CHARS) || []).length;
  n += (String(s).match(/\d{3,}/g) || []).length * 2;
  return n;
}

/**
 * 先頭の得意先コードを落とす。
 *
 * 実際の形は4文字(6757 / G737 / 8537 / 3580 / H860 / BO70)。
 * 英字1+数字3 に限定していたため BO70 のような英字2つの形が
 * 残ってしまった。英数3〜5文字で数字を1つ以上含むもの、と広げる。
 * 数字を含むことを条件にするのは、LPG や JA のような語を
 * コードと取り違えないため。
 * 区切りが無く漢字が続く形(8537株小国資源開発)もあるので、
 * 直後が英数字でなければ区切りとみなす。
 */
function stripCustomerCode_(line) {
  // 全角で読まれた回にも効くよう、判定用に半角へ寄せる。
  // 落とす長さは元の行と同じなので、切る位置はそのまま使える。
  var m = toHalfAlnum_(line).match(/^[^0-9A-Za-z\r\n]{0,3}([0-9A-Za-z]{3,5})(?![0-9A-Za-z])[\s　]*/);
  return (m && /\d/.test(m[1])) ? line.slice(m[0].length) : line;
}

/** ファイル名に使えない文字を落とす。 */
function sanitizeName_(s) {
  return String(s).replace(/[\/\\:*?"<>|]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 120);
}


/* ---------------- 振り分け先を調べる ---------------- */

/**
 * ◆容器種類別 配下(2階層)を見て、容器サイズ → フォルダ の対応を作る。
 * フォルダ名の全角・半角の違い(10Ｋ と ８Ｋ が混在している)を吸収する。
 */
function buildSizeIndex_(rootId) {
  // フォルダの並びはめったに変わらないので10分覚えておく
  var cache = (typeof CacheService !== 'undefined') ? CacheService.getScriptCache() : null;
  var hit = cache && cache.get('sizeIndex:' + rootId);
  if (hit) return JSON.parse(hit);
  var index = buildSizeIndexNow_(rootId);
  if (cache) cache.put('sizeIndex:' + rootId, JSON.stringify(index), 10 * 60);
  return index;
}

function buildSizeIndexNow_(rootId) {
  var index = {};
  var root = DriveApp.getFolderById(rootId);

  addSizeFolders_(root, '', index);

  var subs = root.getFolders();
  while (subs.hasNext()) {
    var sub = subs.next();
    addSizeFolders_(sub, sub.getName(), index);
  }
  return index;
}

function addSizeFolders_(parent, prefix, index) {
  var it = parent.getFolders();
  while (it.hasNext()) {
    var f = it.next();
    var kg = folderSizeKg_(f.getName());
    if (kg && !index[kg]) {
      index[kg] = { id: f.getId(), path: (prefix ? prefix + '/' : '') + f.getName() };
    }
  }
}

/** '30Ｋ' '８Ｋ' → 30 / 8。容器サイズを表さない名前は 0。 */
function folderSizeKg_(name) {
  if (/バルク/.test(String(name))) return BULK_KG;
  var half = String(name).replace(/[０-９]/g, function (c) {
    return String.fromCharCode(c.charCodeAt(0) - 0xFEE0);
  });
  var m = half.match(/^\s*(\d{1,3})\s*[KＫk]/);
  return m ? Number(m[1]) : 0;
}

/**
 * 振り分け先にあるファイル名を集める。
 * 見るのは容器サイズフォルダの中だけ。ドライブ全体を見ると別名保存で
 * できた _書込.pdf まで拾い、未処理のものを処理済みと誤判定する。
 */
function collectDestNames_(sizeFolders) {
  var names = [];
  Object.keys(sizeFolders).forEach(function (kg) {
    var it = DriveApp.getFolderById(sizeFolders[kg].id).getFiles();
    while (it.hasNext()) names.push(it.next().getName());
  });
  return names;
}

/** ◆容器種類別/現地修正 にあるファイル名。フォルダが無ければ空 */
function collectGenbaNames_() { return collectNamesIn_(GENBA_FOLDER); }

/** ◆容器種類別/<name> にあるファイル名。フォルダが無ければ空 */
function collectNamesIn_(name) {
  var id = findChildFolder_(SORT_DEST_ROOT_ID, name);
  if (!id) return [];
  var names = [], it = DriveApp.getFolderById(id).getFiles();
  while (it.hasNext()) names.push(it.next().getName());
  return names;
}

/** ◆チェック完了 の今月から DONE_LOOKBACK_MONTHS か月ぶんのファイル名。 */
function collectCheckedNames_(fromThisMonth) {
  return listPdfMetaIn_(checkedFolders_(fromThisMonth).map(function (fo) { return fo.id; }))
    .map(function (f) { return f.name; });
}

/**
 * ◆チェック完了 の今月から DONE_LOOKBACK_MONTHS か月ぶんのフォルダ。
 * 月フォルダと、その中の容器サイズのフォルダ(20Ｋ など)。
 * 月フォルダ直下は、サイズで分ける前に完了したもの。
 * @return {Array<{id:string, kg:number}>} 月フォルダ直下は kg=0
 */
function checkedFolders_(fromThisMonth) {
  // 10分覚えておく(作業指示一覧を開くたびにフォルダをたどらない)。
  // チェック完了の保存で新しいサイズのフォルダができたら、覚えたものを捨てる
  var cache = (typeof CacheService !== 'undefined') ? CacheService.getScriptCache() : null;
  var hit = cache && cache.get('checkedFolders');
  var all = hit ? JSON.parse(hit) : null;
  if (!all) {
    all = checkedFoldersNow_();
    if (cache) cache.put('checkedFolders', JSON.stringify(all), 10 * 60);
  }
  if (!fromThisMonth) return all;
  // 出荷日が今月以降の月フォルダだけ(チェック完了は出荷日の月に入っている)
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo', now = new Date();
  var cur = Number(Utilities.formatDate(now, tz, 'yyyy')) * 100 + Number(Utilities.formatDate(now, tz, 'M'));
  return all.filter(function (fo) { return fo.y * 100 + fo.m >= cur; });
}

function checkedFoldersNow_() {
  // チェック完了は出荷日の月に入る。先の月の分を前もってチェックすることも
  // あるので、DONE_LOOKBACK_MONTHS か月前から SORT_MONTHS_AHEAD か月先まで見る
  var tz = Session.getScriptTimeZone() || 'Asia/Tokyo';
  var now = new Date();
  var y = Number(Utilities.formatDate(now, tz, 'yyyy'));
  var m = Number(Utilities.formatDate(now, tz, 'M'));
  var out = [];
  for (var i = -(DONE_LOOKBACK_MONTHS - 1); i <= SORT_MONTHS_AHEAD; i++) {
    var d = new Date(y, m - 1 + i, 1);
    var yid = findChildFolder_(DONE_FOLDER_ID, d.getFullYear() + '年');
    var mid = yid && findChildFolder_(yid, (d.getMonth() + 1) + '月');
    if (!mid) continue;
    var ym = { y: d.getFullYear(), m: d.getMonth() + 1 };
    out.push({ id: mid, kg: 0, kind: 'month', name: '', monthId: mid, y: ym.y, m: ym.m });
    var it = DriveApp.getFolderById(mid).getFolders();
    while (it.hasNext()) {
      var sub = it.next(), nm = sub.getName(), kg = folderSizeKg_(nm);
      out.push({ id: sub.getId(), kg: kg, kind: kg ? 'size' : 'other', name: nm, monthId: mid, y: ym.y, m: ym.m });
    }
  }
  return out;
}

/**
 * チェック完了を「出荷日の月 / 容器サイズ」のフォルダへ並べ直す。
 *   - 月が出荷日と違うもの(以前はチェックした月に入れていた)は出荷日の月へ
 *   - 月フォルダ直下・「その他」にあるものは容器サイズのフォルダへ
 * サイズは 今いるサイズのフォルダ → 説明欄(容器サイズ・品名・容器No. の頭)
 * → PDF を読み直す、の順で決める。
 * 読み直しは1件17秒ほどかかるので、1回の実行で2分まで。残りは次の実行で。
 * 読み直しても分からなかったものは「その他」に残し、印を付けて読み直さない。
 */
var CHECKED_OCR_BUDGET_MS = 2 * 60 * 1000;

function sortCheckedFiles_() {
  var started = Date.now();
  var moved = [], left = 0, learned = null;

  var folders = checkedFoldersNow_();
  var byId = {};
  folders.forEach(function (fo) { byId[fo.id] = fo; });

  listPdfMetaIn_(Object.keys(byId)).forEach(function (f) {
    var name = f.name.match(/^(\d{2})\.(\d{2})\.\d{2}_/);
    if (!name) return;
    if (isWorkListName_(f.name)) return;   // 作業指示一覧のPDFは指図書ではない
    var fo = byId[(f.parents || []).filter(function (p) { return byId[p]; })[0]];
    if (!fo) return;

    var want = { y: 2000 + Number(name[1]), m: Number(name[2]) };
    var rightMonth = want.y === fo.y && want.m === fo.m;
    var info = readInfo_(f.description);

    // サイズ: いまサイズのフォルダにあればそのまま
    var size = fo.kind === 'size' ? fo.name : '';
    if (!size) {
      if (fo.kind === 'other' && info._サイズ読めず) {
        size = 'その他';                                  // 前に読み直しても分からなかった
      } else {
        if (!learned) learned = learnPrefixKg_();
        var kg = sizeFromInfo_(info, learned);
        if (!kg) {
          if (Date.now() - started > CHECKED_OCR_BUDGET_MS || overBudget_()) { left++; return; }
          try { kg = extractSizeKg_(readPdfText_(DriveApp.getFileById(f.id))); } catch (e) { kg = 0; }
        }
        // 決まったサイズを説明欄に残す(作業指示一覧でも使う)。読めなかったら印を付ける
        if (kg) info[INFO_SIZE] = sizeLabel_(kg);
        Drive.Files.update({ description: writeInfo_(info) + (kg ? '' : '\n_サイズ読めず:1') },
                           f.id, null, { supportsAllDrives: true });
        size = kg ? sizeFolderName_(kg) : 'その他';
      }
    }

    if (rightMonth && fo.kind !== 'month' && fo.name === size) return;   // もう正しい場所

    var monthId = rightMonth ? fo.monthId
      : cachedChildFolder_(cachedChildFolder_(DONE_FOLDER_ID, want.y + '年'), want.m + '月');
    var dest = cachedChildFolder_(monthId, size);
    if (dest === fo.id) return;
    DriveApp.getFileById(f.id).moveTo(DriveApp.getFolderById(dest));
    moved.push(want.m + '月/' + size + '/' + f.name + (rightMonth ? '' : '  (' + fo.m + '月から)'));
  });

  return { 件数: moved.length, 一覧: moved, 残り: left };
}

/**
 * 容器No. の頭の英字(HEP など)と容器サイズの対応を、容器サイズの
 * フォルダにあるコピーから覚える。違うサイズに割れた頭は使わない。
 * OCR の品名が崩れていても、容器No. からサイズを引けるようにするため。
 */
function learnPrefixKg_(files) {
  var map = {};
  var add = function (desc, kg) {
    var p = rangePrefix_(readInfo_(desc)[INFO_RANGE]);
    if (!p || !kg) return;
    map[p] = (p in map && map[p] !== kg) ? null : kg;
  };
  if (files) {
    files.forEach(function (x) { add(x.description, x.kg); });
  } else {
    var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
    Object.keys(index).forEach(function (kg) {
      listPdfMeta_(index[kg].id).forEach(function (f) { add(f.description, Number(kg)); });
    });
  }
  return map;
}

/** 'HEP61451~HEP61500' → 'HEP' */
function rangePrefix_(range) {
  var m = String(range || '').match(/^([A-Z]{1,4})\d/);
  return m ? m[1] : '';
}

/** 説明欄から容器サイズ。品名が読めなければ容器No. の頭から。分からなければ 0 */
function sizeFromInfo_(info, prefixKg) {
  if (info[INFO_SIZE] === BULK_FOLDER) return BULK_KG;
  return Number(info[INFO_SIZE]) || sizeFromItem_(info[INFO_ITEM]) ||
         (prefixKg && prefixKg[rangePrefix_(info[INFO_RANGE])]) || 0;
}

/**
 * いくつかのフォルダの PDF をまとめて読む。親を20個ずつ OR でつないで
 * 問い合わせるので、フォルダ1つずつより呼び出しがずっと少ない。
 */
function listPdfMetaIn_(folderIds) {
  var out = [];
  for (var i = 0; i < folderIds.length; i += 20) {
    var parents = folderIds.slice(i, i + 20).map(function (id) {
      return "'" + id + "' in parents";
    }).join(' or ');
    var token = null;
    do {
      // 共有ドライブの中だけを探す(corpora=drive)。指定しないと、たまに一部しか返らないことがあり、
      // チェック完了したものが見えずにもう一度コピーしていた(26-61151-0(1) など 12/19、26-30689-0(1) 11/26)
      var res = Drive.Files.list(withSavedScope_({
        q: '(' + parents + ") and mimeType = 'application/pdf' and trashed = false",
        pageSize: 1000,
        pageToken: token || undefined,
        fields: 'nextPageToken,incompleteSearch,files(id,name,md5Checksum,modifiedTime,createdTime,properties,description,parents)',
        supportsAllDrives: true,
        includeItemsFromAllDrives: true
      }));
      if (res.incompleteSearch) console.warn('Drive の一覧が途中まで(incompleteSearch)');
      out = out.concat(res.files || []);
      token = res.nextPageToken;
    } while (token);
  }
  return out;
}

/**
 * 説明欄に数量などが無いコピーを読み直して書き足す(この仕組みより前の
 * コピー向け)。出荷日が今日以降のものだけ。1件17秒ほどかかるので、
 * 振り分けの残り時間で進め、残ったぶんは続きの実行に回す。
 */
function fillCopyInfo_() {
  var today = Number(Utilities.formatDate(new Date(), Session.getScriptTimeZone() || 'Asia/Tokyo', 'yyyyMMdd'));
  var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
  var filled = [], left = 0;

  Object.keys(index).forEach(function (kg) {
    listPdfMeta_(index[kg].id).forEach(function (f) {
      if (isWorkListName_(f.name)) return;   // 作業指示一覧のPDFは指図書ではない
      var m = f.name.match(/^(\d{2}\.\d{2}\.\d{2})_[^_]+_/);
      if (!m || shipDateNum_(m[1]) < today) return;
      var info = readInfo_(f.description);
      // グループNO は 12/24 から読んでいる。それより前のコピーは、ここで読み足す
      var needQty = !info[INFO_QTY] && !info._読めず;
      // アプリでチェックするサイズだけ(紙でチェックするサイズはまとめて開かない)。
      // 読めなかった印は _グループ読めず:3(読み方を直す前の :1 :2 は読み直す)
      var needGrp = !paperSize_(kg) && !info[INFO_GROUP] && info._グループ読めず !== '3';
      if (!needQty && !needGrp) return;

      if (Date.now() - sortStarted_ > SORT_TIME_BUDGET_MS) { left++; return; }

      var got = extractOrderInfo_(readPdfText_(DriveApp.getFileById(f.id)));
      INFO_KEYS.forEach(function (k) { if (got[k] && !info[k]) info[k] = got[k]; });
      // 読めなかったものは印を付けて、毎回読み直さないようにする
      if (needQty && !info[INFO_QTY]) info._読めず = '1';
      if (needGrp && !info[INFO_GROUP]) info._グループ読めず = '3';
      if (info[INFO_GROUP]) delete info._グループ読めず;
      Drive.Files.update({ description: writeInfo_(info) }, f.id, null, { supportsAllDrives: true });
      filled.push(index[kg].path + '/' + f.name + (info[INFO_QTY] ? '  ' + info[INFO_QTY] + '本' : '  (数量読めず)') +
                  (info[INFO_GROUP] ? '  G' + info[INFO_GROUP] : '  (グループ読めず)'));
    });
  });

  return { 件数: filled.length, 一覧: filled, 残り: left };
}

/**
 * チェック完了したのに容器種類別・要確認に残っているコピーをゴミ箱へ移す。
 *
 * 「別に保存」した _書込 の方でチェック完了すると、元のコピーが残る。
 * 振り分けが ◆チェック完了 を見ていなかった頃に作り直したコピーも残っている。
 * どちらも、もう一度チェックする必要のない重複。
 *
 * 途中保存(上書き)したものと _書込 のものは、書き込みがあるので触らない。
 * 完全削除ではなくゴミ箱なので、30日間は Drive から戻せる。
 */
function trashCheckedLeftovers_() {
  var checked = collectCheckedNames_();
  if (!checked.length) return { 件数: 0, 一覧: [] };

  var folders = [];
  var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
  Object.keys(index).forEach(function (kg) { folders.push(index[kg]); });
  folders.push({ id: overdueFolderId_(), path: '要確認/出荷日超過' });

  var trashed = [];
  folders.forEach(function (fo) {
    listPdfMeta_(fo.id).forEach(function (f) {
      if (isWorkListName_(f.name)) return;   // 作業指示一覧のPDFは指図書ではない
      var m = f.name.match(/^\d{2}\.\d{2}\.\d{2}_[^_]+_/);   // 26.09.25_26-60749-0(1)_
      if (!m) return;
      if (isSaved_(f) || /_書込(_\d+)?\.pdf$/i.test(f.name)) return;
      if (!alreadyCopied_(m[0], checked)) return;

      DriveApp.getFileById(f.id).setTrashed(true);
      trashed.push(fo.path + '/' + f.name);
    });
  });

  return { 件数: trashed.length, 一覧: trashed };
}

/** 同じ日付・依頼Noのコピーが既にあるか。先頭一致で見る。 */
function alreadyCopied_(prefix, doneNames) {
  for (var i = 0; i < doneNames.length; i++) {
    if (doneNames[i].indexOf(prefix) === 0) return true;
  }
  return false;
}

/**
 * 出荷日を過ぎたのに容器種類別に残っているコピーを '004_要確認/出荷日超過 へ移す。
 *
 * チェック完了するとコピーは ◆チェック完了 へ移って元は消える。
 * つまり容器種類別に残っているものは、まだチェックしていないもの。
 * 出荷日を過ぎたものは見落としなので、目に付くところへ分けておく。
 *
 * 当日ぶんは残す。移すのは出荷日が昨日以前のものだけ。
 * 元の指図書には触らない。移すのはコピーだけ。
 */
function moveOverdueCopies_() {
  var tz    = Session.getScriptTimeZone() || 'Asia/Tokyo';
  var today = Number(Utilities.formatDate(new Date(), tz, 'yyyyMMdd'));

  var destId = overdueFolderId_();
  var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
  var otherId = findChildFolder_(SORT_DEST_ROOT_ID, OTHER_FOLDER);
  if (otherId) index = Object.assign({ other: { id: otherId, path: OTHER_FOLDER } }, index);

  var moved = [], trashed = [];
  var where = {};
  Object.keys(index).forEach(function (kg) { where[index[kg].id] = { kg: kg, path: index[kg].path }; });
  where[destId] = { kg: '', path: '要確認/出荷日超過' };

  listPdfMetaIn_(Object.keys(where)).forEach(function (f) {
    var pl = where[(f.parents || []).filter(function (p) { return where[p]; })[0]];
    if (!pl) return;

    // 振り分けが付けた名前は 26.09.25_… の形。違うものは触らない。
    var m = f.name.match(/^(\d{2}\.\d{2}\.\d{2})_/);
    if (!m || isWorkListName_(f.name)) return;
    if (shipDateNum_(m[1]) >= today) return;   // 当日ぶんは残す

    var inOverdue = !pl.kg;
    var kg = inOverdue ? sizeOfInfo_(readInfo_(f.description)) : pl.kg;

    // 紙でチェックしているサイズ(20Ｋ など)は、出荷日を過ぎたら超過へ移さずに消す。
    // アプリで書き込んだもの(途中保存)は消さずに超過へ。
    if ((paperSize_(kg) || paperLarge_(kg, readInfo_(f.description)[INFO_ITEM])) && !isSaved_(f)) {
      Drive.Files.update({ trashed: true }, f.id, null, { supportsAllDrives: true });
      trashed.push(pl.path + '/' + f.name);
      return;
    }
    if (inOverdue) return;
    DriveApp.getFileById(f.id).moveTo(DriveApp.getFolderById(destId));
    moved.push(pl.path + '/' + f.name);
  });

  return { 件数: moved.length, 一覧: moved, 紙チェックで消した: trashed.length };
}

// アプリでチェックするサイズ。これ以外の容器サイズ(20Ｋ・10Ｋ・バルクなど)は紙でチェックしている(12/22)。
// その他(サイズが読めないもの)は、どちらか分からないので消さずに超過へ移す。
var SORT_APP_KG = [50, 30];
function paperSize_(kg) {
  if (kg === 'other' || kg === '' || kg === null || kg === undefined) return false;
  var n = Number(kg);
  if (!n) return false;
  return SORT_APP_KG.indexOf(n) < 0;
}
// 大型の容器(470Lit・800Lit・930Lit など)も紙でチェックしている(12/30)。サイズは「その他」になるので、品名の容量で見分ける。
// 品名から容量が読めないものは、これまでどおり消さずに超過へ移す。
var PAPER_LARGE_LITER = 400;
function paperLarge_(kg, item) {
  if (kg !== 'other' && kg !== '') return false;
  var m = toHalfAlnum_(String(item || '')).match(/(?:^|[^\d.])(\d{3,4})\s*L(?:it|\b)/i);
  return !!m && Number(m[1]) >= PAPER_LARGE_LITER;
}
/** 説明に残したサイズ。'50' → 50、'バルク' → BULK_KG、その他・無しは '' */
function sizeOfInfo_(info) {
  var s = info[INFO_SIZE];
  if (!s) return '';
  if (s === BULK_FOLDER) return BULK_KG;
  return Number(s) || '';
}

/**
 * マスタの会社名に合わせて、コピーの名前を直す。
 *
 * 振り分けのときにファイルの説明へ得意先コードを残してあるので、
 * OCR をやり直さずに済む。表の B列に会社名が書き足されたり直されたり
 * したら、次の実行でここが名前をそろえる。
 * 説明にコードが無いものは、ファイル名の会社名をマスタの以前の名前から引く。
 * チェック完了で引けないものは PDF を読み直してコードを取る(1回1分まで)。
 * 容器種類別・要確認・チェック完了(2か月前〜2か月先の月)を見る。
 * 会社名の後ろの _書込・_2 は残す。
 */
function renameCopiesFromMaster_() {
  loadCustomerMaster_();

  // 以前の名前(C列)と今の名前(B列)から、名前 → コード の対応を作る。
  // コードの記録が無い古いコピーは、ファイル名の会社名をここで引く。
  // 同じ名前が別の会社名のコードに当たるときは、どちらとも決めない。
  var byName = {};
  readMasterRows_().forEach(function (r) {
    if (!r[1]) return;
    var names = [r[1]].concat(String(r[2] || '').split(OLD_NAME_SEP));
    names.forEach(function (n) {
      n = String(n).trim();
      if (!n) return;
      if (!(n in byName)) byName[n] = r[0];
      else if (byName[n] !== null && lookupCustomer_(byName[n]) !== r[1]) byName[n] = null;
    });
  });
  // 容器種類別・要確認のコピーと、チェック完了のファイルを見る
  var places = {};
  var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
  Object.keys(index).forEach(function (kg) { places[index[kg].id] = { path: index[kg].path, done: false }; });
  places[overdueFolderId_()] = { path: '要確認/出荷日超過', done: false };
  checkedFolders_().forEach(function (fo) {
    places[fo.id] = { path: 'チェック完了/' + fo.m + '月' + (fo.name ? '/' + fo.name : ''), done: true };
  });

  var renamed = [], started = Date.now();

  listPdfMetaIn_(Object.keys(places)).forEach(function (f) {
    var pl = places[(f.parents || []).filter(function (p) { return places[p]; })[0]];
    if (!pl) return;
    var name = f.name;
    if (isWorkListName_(f.name)) return;   // 作業指示一覧のPDFは指図書ではない
    var m = name.match(/^(\d{2}\.\d{2}\.\d{2}_[^_]+_)/);   // 26.09.25_26-60749-0(1)_
    if (!m) return;

    // 会社名の後ろの _書込 や _2(同じ名前を避けた印)は残す
    var rest = name.slice(m[1].length).replace(/\.pdf$/i, '');
    var sm = rest.match(/(_書込(?:_\d+)?|_\d+)$/);
    var suffix = sm ? sm[1] : '';
    var shown = suffix ? rest.slice(0, -suffix.length) : rest;

    var info = readInfo_(f.description), code = trimOverreadCode_(info[INFO_CODE]);
    if (!code) code = byName[shown];
    if (!code && pl.done && !info._コード読めず) {
      // チェック完了の古いものは説明欄が無いことがある。読み直してコードを取る(1回1分まで)
      if (Date.now() - started > RENAME_OCR_BUDGET_MS || overBudget_()) return;
      try { code = extractCustomerCode_(readPdfText_(DriveApp.getFileById(f.id))); } catch (e) { code = ''; }
      if (!code) {
        Drive.Files.update({ description: writeInfo_(info) + '\n_コード読めず:1' }, f.id, null,
                           { supportsAllDrives: true });
        return;
      }
    }
    if (!code) return;                               // 名前からも決められない

    var changed = info[INFO_CODE] !== code;

    // 似たコードが2つ以上ある(1774 と I774 など)ときは、出荷先の名前で選び直す
    if (hasTwinCode_(code)) {
      var dest = info[INFO_DEST];
      if (!dest && !info._出荷先読めず && Date.now() - started <= RENAME_OCR_BUDGET_MS && !overBudget_()) {
        try { dest = extractDestination_(readPdfText_(DriveApp.getFileById(f.id))); } catch (e) { dest = ''; }
        if (dest) info[INFO_DEST] = dest.slice(0, 40);
        else info._出荷先読めず = '1';
        changed = true;
      }
      var picked = pickCustomerByName_(code, dest);
      if (picked !== code) { code = picked; changed = true; }
    }

    var meta = {};
    if (changed) {
      info[INFO_CODE] = code;
      meta.description = writeInfo_(info);           // 次からはコードで引ける
    }

    var restored = fixShortCode_(restoreDroppedHead_(code, info[INFO_DEST]), info[INFO_DEST]);
    if (restored !== code) {
      code = restored;
      info[INFO_CODE] = code;
      meta.description = writeInfo_(info);
    }
    var to = lookupCustomer_(code, info[INFO_DEST]);
    var want = to ? copyName_(m[1], to).replace(/\.pdf$/i, suffix + '.pdf') : name;
    if (want !== name) meta.name = want;
    if (!Object.keys(meta).length) return;

    Drive.Files.update(meta, f.id, null, { supportsAllDrives: true });
    if (meta.name) renamed.push(pl.path + '/' + name + '  →  ' + want);
  });

  return { 件数: renamed.length, 一覧: renamed };
}

var RENAME_OCR_BUDGET_MS = 60 * 1000;

/**
 * 得意先マスタが書き換えられていたら、コピーの名前をすぐ合わせる(作業指示一覧の15分ごとの見回りから呼ぶ)。
 * 前は 6・12・15 時の振り分けまで待たないと名前が変わらなかった(ミライフ → シナネン 12/5)。
 * マスタの更新時刻を覚えておき、変わったときだけ動く。
 */
var PROP_MASTER_SEEN = 'MASTER_SEEN_MODIFIED';
function renameIfMasterChanged_() {
  var props = PropertiesService.getScriptProperties();
  var mod = Drive.Files.get(masterId_(), { supportsAllDrives: true, fields: 'modifiedTime' }).modifiedTime;
  if (!mod || props.getProperty(PROP_MASTER_SEEN) === mod) return null;
  var r = renameCopiesFromMaster_();
  props.setProperty(PROP_MASTER_SEEN, mod);
  if (r && r.件数) console.log('得意先マスタが変わったので名前を直した: ' + JSON.stringify(r));
  return r;
}

/** 実行全体の時間の予算を使い切ったか(GAS は1回6分で止められる) */
function overBudget_() {
  return sortStarted_ > 0 && Date.now() - sortStarted_ > SORT_TIME_BUDGET_MS;
}

/**
 * アプリで上書きしたのに目印が付いていないコピーに、途中保存の目印を付ける。
 * (目印は上書き保存のときに付けるが、その仕組みより前に上書きしたものには無い)
 *
 * 振り分けのコピーは元の指図書とまったく同じ中身なので、Drive が持っている
 * 中身の指紋(md5)が元と同じはず。違っていればアプリで上書きしたもの。
 * ダウンロードはせず、一覧の情報だけで判定する。
 */
function markSavedCopies_() {
  var folders = [];
  var index = buildSizeIndex_(SORT_DEST_ROOT_ID);
  Object.keys(index).forEach(function (kg) { folders.push(index[kg]); });
  folders.push({ id: overdueFolderId_(), path: '要確認/出荷日超過' });

  // 目印の無いコピーを集める
  var todo = [];
  folders.forEach(function (fo) {
    listPdfMeta_(fo.id).forEach(function (f) {
      if (isSaved_(f)) return;
      if (isWorkListName_(f.name)) return;   // 作業指示一覧のPDFは指図書ではない
      var m = f.name.match(/^((\d{2})\.(\d{2})\.\d{2}_[^_]+)_/);   // 26.09.25_26-60749-0(1)
      if (!m) return;
      todo.push({ f: f, path: fo.path, key: m[1], y: Number('20' + m[2]), mo: Number(m[3]) });
    });
  });
  if (!todo.length) return { 件数: 0, 一覧: [] };

  // 元の指図書の指紋。出荷日の月と前後の月のフォルダを見る
  var srcMd5 = {}, seenMonth = {};
  todo.forEach(function (t) {
    [-1, 0, 1].forEach(function (d) {
      var dt = new Date(t.y, t.mo - 1 + d, 1);
      var ym = dt.getFullYear() + '年/' + (dt.getMonth() + 1) + '月';
      if (seenMonth[ym]) return;
      seenMonth[ym] = true;

      var yid = findChildFolder_(SRC_ROOT_ID, dt.getFullYear() + '年');
      var mid = yid && findChildFolder_(yid, (dt.getMonth() + 1) + '月');
      if (!mid) return;
      listPdfMeta_(mid).forEach(function (f) { srcMd5[f.name] = f.md5Checksum; });
    });
  });

  var marked = [];
  todo.forEach(function (t) {
    var src = srcMd5['出荷作業指図書_' + t.key + '.pdf'];
    if (!src || !t.f.md5Checksum || src === t.f.md5Checksum) return;   // 元が無い・同じなら触らない

    Drive.Files.update({ properties: savedProps_(new Date(t.f.modifiedTime)) }, t.f.id, null,
                       { supportsAllDrives: true });
    marked.push(t.path + '/' + t.f.name);
  });

  return { 件数: marked.length, 一覧: marked };
}

/** フォルダ直下の PDF の名前・指紋・目印 */
function listPdfMeta_(folderId) {
  var out = [], token = null;
  do {
    var res = Drive.Files.list({
      q: "'" + folderId + "' in parents and mimeType = 'application/pdf' and trashed = false",
      pageSize: 1000,
      pageToken: token || undefined,
      fields: 'nextPageToken,files(id,name,md5Checksum,modifiedTime,properties,description)',
      supportsAllDrives: true,
      includeItemsFromAllDrives: true
    });
    out = out.concat(res.files || []);
    token = res.nextPageToken;
  } while (token);
  return out;
}

/** 移す先(要確認/出荷日超過)のフォルダを返す。 */
function overdueFolder_() {
  return DriveApp.getFolderById(overdueFolderId_());
}

var OVERDUE_ID_CACHE_ = null;
/** 要確認/出荷日超過 のフォルダID。無ければ作る。 */
function overdueFolderId_() {
  if (OVERDUE_ID_CACHE_) return OVERDUE_ID_CACHE_;
  var props = PropertiesService.getScriptProperties();
  var id = props.getProperty(PROP_OVERDUE_CHILD);
  if (id) {
    try { if (!DriveApp.getFolderById(id).isTrashed()) return (OVERDUE_ID_CACHE_ = id); } catch (e) {}
  }
  id = findChildFolder_(OVERDUE_PARENT_ID, OVERDUE_CHILD_NAME) ||
       DriveApp.getFolderById(OVERDUE_PARENT_ID).createFolder(OVERDUE_CHILD_NAME).getId();
  props.setProperty(PROP_OVERDUE_CHILD, id);
  return (OVERDUE_ID_CACHE_ = id);
}

/**
 * 以前 004_要確認 の直下へ移していた、出荷日を過ぎたコピー(26.09.25_依頼No_会社名.pdf の形)を
 * 子フォルダ「出荷日超過」へ移す。仕分けの「要確認_…」や作業指示一覧表など、形の違うものは触らない。
 */
function migrateOverdueCopies_() {
  var dest = overdueFolder_();
  var moved = [];
  listPdfMeta_(OVERDUE_PARENT_ID).forEach(function (f) {
    if (!/^\d{2}\.\d{2}\.\d{2}_[^_]+_.+\.pdf$/i.test(f.name)) return;
    DriveApp.getFileById(f.id).moveTo(dest);
    moved.push(f.name);
  });
  return { 件数: moved.length, 一覧: moved };
}

/** 指定の名前の子フォルダの ID。無ければ空文字。 */
function findChildFolder_(parentId, name) {
  var it = DriveApp.getFolderById(parentId).getFoldersByName(name);
  return it.hasNext() ? it.next().getId() : '';
}
