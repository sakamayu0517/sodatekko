/**
 * みんなで そだてっこ ── 共有用サーバー（Google Apps Script）
 *
 * つかいかた
 *  1. https://script.google.com で「新しいプロジェクト」を作り、このファイルの中身をぜんぶ貼りつける
 *  2. すぐ下の PASSWORD を、家族だけが知っている「あいことば」に書きかえる
 *  3. 「デプロイ」→「新しいデプロイ」→ 種類「ウェブアプリ」
 *       次のユーザーとして実行：自分 / アクセスできるユーザー：全員
 *  4. 表示された「ウェブアプリURL」を index.html の CONFIG.API_URL に貼る
 *
 * データは このスクリプトの「スクリプト プロパティ」に保存されます（スプレッドシート不要）。
 * 最初からやり直したいときは、関数 resetAll を選んで「実行」してください。
 */

const PASSWORD = 'ここを あいことばに かえてね';

/* === RULES START（index.html と gas_code.gs で おなじ。かえるときは 両方） === */
const GROW = {
  thresholds:[0, 20, 120, 300], // せいちょうポイント：たまご→2だんかいめ→3だんかいめ→そつぎょう
  ageHours:[0, 1, 24, 72],      // うまれてから これだけ じかんが たたないと おおきく ならない（3にちで そつぎょう）
  feedExp:10,          // ごはん 1かいで ふえる ポイント（うんちが あると はんぶん）
  cleanExp:3,          // うんち そうじ 1かい
  washExp:5,           // おふろ 1かい
  feedFull:20,         // ごはんで ふえる おなか
  feedEveryMin:5,      // ごはんは なんぷん おきに たべられるか
  decayPerHour:6,      // おなかが へる はやさ（1じかん あたり）
  // 😊 うれしさ（なかの なまえは clean のまま）
  cleanDecayPerHour:5, // うれしさが へる はやさ
  poopDirtyPerHour:6,  // うんち 1こ あたり、うれしさが よけいに へる はやさ
  dirtyNoEat:30,       // うれしさが これ より ひくいと かなしくて ごはんを たべない
  washOkBelow:80,      // うれしさが これ いかで おふろに はいれる
  washJoy:40,          // おふろで ふえる うれしさ
  playJoy:15,          // ゆうぐで あそぶと ふえる うれしさ
  joyWin:10,           // うれしさゲームを 1かい あそぶと ふえる（クリア）
  joyTry:10,           // しっぱい しても おなじだけ ふえる
  poopAfterMin:30,     // ごはんの なんぷん あとに うんちが でるか
  poopMax:3,           // うんちが これだけ たまると ごはんを たべない
  foodMax:20,          // ごはんばこに ためられる かず
  helpEveryMin:60,     // そつぎょうした こが おてつだい できる かんかく
  bdGift:5,            // おたんじょうびプレゼントの ごはんの かず
  tzMin:540,           // にほん じかん（UTC+9）で ひづけを きめる
  nightFrom:21,        // よる 9じ から ねる（だれも ねかせないと じぶんで ねる）
  nightTo:7,           // あさ 7じ に じぶんで おきる
  sleepExpPer10Min:1,  // ねている 10ぷん ごとに ふえる ポイント
  sleepExpMax:30,      // ねて ふえる ポイントの さいだい（6じかん いじょう ねると ぐっすり）
  // 🪙 育てっコイン
  btPerDay:10,         // のうトレの ごほうびが もらえるのは 1にち この かいすう まで（ひとり ずつ）。こえても れんしゅうは できる
  coinFeed:1, coinClean:2, coinWash:3, coinGrad:50, coinBd:30,
  playExp:3,           // どうぐで あそぶと ふえる ポイント
  playEveryMin:10,     // どうぐで あそべる かんかく
};
GROW.max = GROW.thresholds[GROW.thresholds.length - 1];

/* 🏠 ばしょ（じゅんばんに ひろがる。slots ＝ かざれる どうぐの かず） */
const PLACES = [
  {n:'ちいさな おへや', price:0,    slots:1},
  {n:'ひろい おへや',   price:100,  slots:2},
  {n:'おにわ',          price:300,  slots:3},
  {n:'ひろば',          price:600,  slots:4},
  {n:'おはなばたけ',    price:1000, slots:5},
];
/* 🛝 ゆうぐ（育てっコインと こうかん） */
const TOYS = {
  ball:     {n:'ボール',      price:100,  msg:'ボールで ころころ あそんだよ'},
  balloon:  {n:'ふうせん',    price:120,  msg:'ふうせんで ふわふわ あそんだよ'},
  pinwheel: {n:'かざぐるま',  price:150,  msg:'かざぐるまを くるくる まわしたよ'},
  blocks:   {n:'つみき',      price:200,  msg:'つみきを たかく つんだよ'},
  swing:    {n:'ブランコ',    price:400, msg:'ブランコで ゆらゆら あそんだよ'},
  slide:    {n:'すべりだい',  price:500, msg:'すべりだいを しゅーっと すべったよ'},
  tramp:    {n:'トランポリン', price:600, msg:'トランポリンで ぴょんぴょん はねたよ'},
  sandbox:  {n:'すなば',      price:300, msg:'すなばで おやまを つくったよ'},
  seesaw:   {n:'シーソー',    price:450, msg:'シーソーで ぎったん ばっこん したよ'},
  tent:     {n:'テント',      price:700, msg:'テントで ひみつきち ごっこ したよ'},
  jungle:   {n:'ジャングルジム', price:800, msg:'ジャングルジムの てっぺんまで のぼったよ'},
};
/* 🧠 のうトレ：むずかしさ 1〜10 の ごほうび */
function btFood(lv){ return lv <= 3 ? 1 : lv <= 7 ? 2 : 3; }
function btCoin(lv){ return 3 + lv * 2; }
function ymd(now){ return yearOf(now) + '-' + mmdd(now); }
function btCount(st, who, now){ const m = (st.members || {})[who]; return m && m.btDay === ymd(now) ? (m.btN || 0) : 0; }
function btLeft(st, who, now){ return Math.max(0, GROW.btPerDay - btCount(st, who, now)); }
/* きょう クリアした ゲームと レベル（おなじ レベルは 1にち 1かい） */
function btCleared(st, who, now){ const m = (st.members || {})[who]; return m && m.btClrDay === ymd(now) ? (m.btClr || []) : []; }
function btDoneToday(st, who, g, lv, now){ return btCleared(st, who, now).indexOf(g + '-' + lv) >= 0; }
/* 🎰 デイリーくじ（ひとり 1にち 1かい）。w ＝ でやすさ */
const LOTTERY = [
  {id:'big',   n:'だいあたり',   w:5,  coin:100, food:3, color:'#ffd84d'},
  {id:'toy',   n:'ゆうぐ あたり', w:4,  toy:true,          color:'#ff9ff3'},
  {id:'win',   n:'あたり',       w:15, coin:50,           color:'#ff6b6b'},
  {id:'mid',   n:'ちゅうあたり', w:30, coin:20,  food:1,  color:'#6bcb77'},
  {id:'small', n:'こあたり',     w:46, coin:10,           color:'#ffffff'},
];
/* まいにち つづけて ひくと もらえる ボーナス（7にちで ひとまわり） */
const STREAK_BONUS = {3:{coin:30}, 7:{coin:100, food:5}};
function lotDrawn(st, who, now){ const m = (st.members || {})[who]; return !!(m && m.lotDay === ymd(now)); }
function streakDay(n){ return ((Math.max(1, n) - 1) % 7) + 1; }
/* 👗 きせかえ（あたま・かお・くび に 1こずつ） */
const OUTFITS = {
  head: [['crown','👑'], ['hat','🎩'], ['cap','🧢'], ['ribbon','🎀'], ['flower','🌸'], ['party','👒']],
  face: [['sun','🕶️'], ['glasses','👓'], ['goggle','🥽']],
  neck: [['scarf','🧣'], ['tie','👔'], ['medal','🏅'], ['necklace','📿']],
};
const NORMAL_GAMES = ['dino', 'otter', 'bike', 'dress', 'potato', 'shoot', 'thief'];
function placeOf(st){ return Math.max(0, Math.min(PLACES.length - 1, st.place || 0)); }
function toysOn(st){ return (st.toys || []).filter(t => t.on); }
function playWait(pet, now){ return Math.max(0, GROW.playEveryMin - (now - (pet.playedAt || 0)) / 60000); }

/* そつぎょうした こ の おてつだい */
const HELPS = {
  jem:     {label:'うんち そうじ',    msg:'うんちを カミカミ… じゃなくて おそうじ したよ！'},
  ryutan:  {label:'ぜんぶ おそうじ',  msg:'こまってる！ ぜんぶ おそうじ したよ！'},
  penpen:  {label:'みずあび',         msg:'いっしょに みずあび して うれしい！'},
  happa:   {label:'げんきを わける',  msg:'げんきを わけて おなかも いっぱい！'},
  yumenya: {label:'ゆめの おすそわけ', msg:'ゆめを あつめて ごはんを 2こ もってきたよ！'},
  kinoko:  {label:'おみやげ',         msg:'おみやげの ごはんと いいこと を もってきたよ！'},
};

const foodIcon = cat => cat === 'plant' ? '💧' : '🍙';
const foodName = cat => cat === 'plant' ? 'おみず' : 'ごはん';
const poopIcon = cat => cat === 'plant' ? '🍂' : '💩';
const poopName = cat => cat === 'plant' ? 'かれは' : 'うんち';

/* 👨‍👩‍👧 ひとり ひとつ そだてる：users[なまえ] に その ひとの こ・ごはん・コイン・へや・ゆうぐ・ずかん */
function newUser(){ return { pet:null, food:3, coins:0, place:0, toys:[], album:[] }; }
function initialState(){ return { users:{}, log:[], members:{} }; }
const USER_KEYS = ['pet', 'food', 'coins', 'place', 'toys', 'album'];
/* まえの「みんなで 1ぴき」の データを、そだてていた ひとの ものに する */
function migrateState(s, who){
  s = s || initialState();
  if (!s.users){
    s.users = {};
    if (s.pet || (s.album && s.album.length) || s.coins){
      const owner = (s.pet && s.pet.by) || who || 'みんな';
      const u = newUser(); USER_KEYS.forEach(k => { if (s[k] !== undefined) u[k] = s[k]; });
      s.users[owner] = u;
    }
  }
  USER_KEYS.forEach(k => { delete s[k]; });
  s.log = s.log || []; s.members = s.members || {};
  return s;
}
/* その ひと から みた じょうたい（じぶんの こ ＋ みんなの ようす） */
function userView(full, who){
  const u = full.users[who] || newUser();
  return Object.assign(JSON.parse(JSON.stringify(u)), {members:full.members, log:full.log});
}
/* 👗 きせかえは 1にち（24じかん）で はずれる */
const OUTFIT_HOURS = 24;
function outfitActive(pet, now){ return !!(pet && pet.outfit && pet.outfitAt && now - pet.outfitAt < OUTFIT_HOURS * 3600000); }
function settleOutfit(pet, now){ if (pet && pet.outfit && !outfitActive(pet, now)){ pet.outfit = null; pet.outfitAt = 0; } }
function applyAction(state, action, p, who, now){
  const full = migrateState(JSON.parse(JSON.stringify(state || initialState())), who);
  const r = applyUserAction(userView(full, who), action, p, who, now);
  if (!r.state) return r;
  const v = r.state, u = {};
  USER_KEYS.forEach(k => { u[k] = v[k]; });
  full.users[who] = u; full.members = v.members; full.log = v.log;
  r.state = full;
  return r;
}
function hourJst(now){ return new Date(now + GROW.tzMin * 60000).getUTCHours(); }
function isNight(now){ const h = hourJst(now); return h >= GROW.nightFrom || h < GROW.nightTo; }
/* いちばん ちかい「かこの ○じ ちょうど」の じこく */
function lastHourMark(now, hour){
  const off = GROW.tzMin * 60000, d = new Date(now + off);
  let t = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate(), hour) - off;
  if (t > now) t -= 86400000;
  return t;
}
function doWake(pet, t){
  const gain = sleepGain(pet, t), d = Math.max(0, t - pet.sleepAt);
  // ねている あいだは じかんが とまる：おなか・うれしさ・うんちの じかんを ねていた ぶん うしろに ずらす
  pet.fullAt = (pet.fullAt || pet.sleepAt) + d;
  if (pet.cleanAt) pet.cleanAt += d;
  (pet.poops || []).forEach(p => { p.at += d; });
  pet.sleepAt = 0; pet.wokeAt = t;
  pet.exp = Math.min(GROW.max, pet.exp + gain);
  return gain;
}
/* じかんで かってに ねる・おきる（よる 9じに ねる → あさ 7じに おきる）。
   だれも ひらかなかった よるも、さかのぼって ちゃんと ねた ことに する */
function nextHourMark(t, hour){ return lastHourMark(t, hour) + 86400000; }
function settleSleep(pet, now, log){
  if (!pet) return;
  for (let guard = 0; guard < 60; guard++){
    if (pet.sleepAt){
      const wakeT = nextHourMark(pet.sleepAt, GROW.nightTo);
      if (wakeT > now) return;   // まだ ねている
      const g = doWake(pet, wakeT);
      if (log) log('☀️ ' + pet.name + 'が あさ ' + GROW.nightTo + 'じに じぶんで おきたよ' + (g ? '（せいちょう +' + g + '）' : ''));
      continue;
    }
    let N = nextHourMark(Math.max(pet.wokeAt || 0, pet.born || 0), GROW.nightFrom);
    while (N <= now && (petStage(pet, N) === 0 || canGraduate(pet, N))) N += 86400000;
    if (N > now) return;          // つぎの よる 9じは まだ
    pet.sleepAt = N;
    if (log) log('🌙 ' + pet.name + 'は ' + GROW.nightFrom + 'じに じぶんで ふとんに はいったよ');
  }
}
function sleepGain(pet, now){
  if (!pet.sleepAt) return 0;
  const min = (now - pet.sleepAt) / 60000;
  return min >= 360 ? GROW.sleepExpMax : Math.min(GROW.sleepExpMax, Math.floor(min / 10) * GROW.sleepExpPer10Min);
}
/* ---- おたんじょうび ---- */
function jstDate(now){ return new Date(now + GROW.tzMin * 60000); }
function yearOf(now){ return jstDate(now).getUTCFullYear(); }
function mmdd(now){ const d = jstDate(now); return String(d.getUTCMonth() + 1).padStart(2, '0') + '-' + String(d.getUTCDate()).padStart(2, '0'); }
function isLeap(y){ return (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0; }
function bdIsToday(bd, now){
  if (!bd) return false;
  const t = mmdd(now);
  return bd === t || (bd === '02-29' && t === '02-28' && !isLeap(yearOf(now)));
}
function birthdaysToday(st, now){ const m = st.members || {}; return Object.keys(m).filter(n => bdIsToday(m[n].bd, now)); }
function validBd(bd){
  const x = /^(\d\d)-(\d\d)$/.exec(bd || ''); if (!x) return false;
  const mo = Number(x[1]), d = Number(x[2]);
  return mo >= 1 && mo <= 12 && d >= 1 && d <= [31,29,31,30,31,30,31,31,30,31,30,31][mo - 1];
}
/* あと なんにちで たんじょうびか（きょうなら 0） */
function daysUntilBd(bd, now){
  if (!validBd(bd)) return -1;
  if (bdIsToday(bd, now)) return 0;
  const d = jstDate(now), y = d.getUTCFullYear(), today = Date.UTC(y, d.getUTCMonth(), d.getUTCDate());
  const mo = Number(bd.slice(0, 2)) - 1, da = Number(bd.slice(3));
  let t = Date.UTC(y, mo, da); if (t < today) t = Date.UTC(y + 1, mo, da);
  return Math.round((t - today) / 86400000);
}
function clamp(v){ return Math.max(0, Math.min(100, v)); }
function hoursSince(t, now){ return Math.max(0, (now - t) / 3600000); }
function stageOf(exp){
  let s = 0; GROW.thresholds.forEach((t, i) => { if (exp >= t) s = i; }); return s;
}
function stageByAge(pet, now){
  const h = hoursSince(pet.born, now);
  let s = 0; GROW.ageHours.forEach((t, i) => { if (h >= t) s = i; }); return s;
}
/* いまの すがた ＝ ポイント と じかん の ひくいほう */
function petStage(pet, now){ return Math.min(stageOf(pet.exp), stageByAge(pet, now)); }
function canGraduate(pet, now){ return petStage(pet, now) >= GROW.thresholds.length - 1; }
/* ねている あいだは じかんが とまる（ねた ときの じこくで けいさん） */
function petTime(pet, now){ return pet && pet.sleepAt ? Math.min(now, pet.sleepAt) : now; }
function fullNow(pet, now){ now = petTime(pet, now); return clamp(pet.full - hoursSince(pet.fullAt, now) * GROW.decayPerHour); }
function poopsNow(pet, now){ now = petTime(pet, now); return (pet.poops || []).filter(p => p.at <= now); }
function cleanNow(pet, now){
  now = petTime(pet, now);
  if (petStage(pet, now) === 0 || pet.clean === undefined) return 100;
  let c = pet.clean - hoursSince(pet.cleanAt, now) * GROW.cleanDecayPerHour;
  poopsNow(pet, now).forEach(p => { c -= hoursSince(Math.max(p.at, pet.cleanAt), now) * GROW.poopDirtyPerHour; });
  return clamp(c);
}
function waitText(h){
  const m = Math.max(1, Math.ceil(h * 60));
  return m < 60 ? m + 'ふん' : Math.floor(m / 60) + 'じかん' + (m % 60 ? m % 60 + 'ふん' : '');
}
/* ごはんを あげられない りゆう（あげられるなら ''） */
function feedBlock(pet, now){
  if (canGraduate(pet, now)) return 'そつぎょう できるよ！';
  if (pet.sleepAt) return 'ねてるよ。しーっ 🤫';
  if (poopsNow(pet, now).length >= GROW.poopMax) return poopName(pet.cat) + 'が いっぱいで たべられないよ。そうじしてね！';
  if (cleanNow(pet, now) < GROW.dirtyNoEat) return 'かなしくて たべたくないよ。あそんで うれしく してね！';
  const wait = GROW.feedEveryMin - (now - (pet.fedAt || 0)) / 60000;
  if (wait > 0) return 'さっき たべたよ。あと ' + Math.ceil(wait) + 'ふん';
  return '';
}
function washBlock(pet, now){
  if (petStage(pet, now) === 0) return 'たまごは まだ おふろに はいれないよ';
  if (pet.sleepAt) return 'ねてるよ。しーっ 🤫';
  if (cleanNow(pet, now) >= GROW.washOkBelow) return 'いまは ごきげん だよ';
  return '';
}
function helpWait(a, now){ return Math.max(0, GROW.helpEveryMin - (now - (a.helpAt || 0)) / 60000); }
function applyUserAction(state, action, p, who, now){
  const st = JSON.parse(JSON.stringify(state));
  const log = msg => { st.log.unshift({t:now, who:who, msg:msg}); st.log = st.log.slice(0, 20); };
  const pet = st.pet;
  const addExp = n => { pet.exp = Math.min(GROW.max, pet.exp + n); };
  const bakeClean = () => { pet.clean = cleanNow(pet, now); pet.cleanAt = petTime(pet, now); };
  const addCoin = n => { st.coins = (st.coins || 0) + n; };
  st.toys = st.toys || [];
  if (st.pet) settleOutfit(st.pet, now);
  p = p || {};
  settleSleep(pet, now, log);
  if (action === 'choose'){
    if (pet) return {error:'もう そだてている こが いるよ'};
    if (p.cat !== 'animal' && p.cat !== 'plant') return {error:'えらびなおしてね'};
    const name = String(p.name || '').slice(0, 10) || 'なまえなし';
    st.pet = {cat:p.cat, kind:String(p.kind), name:name, exp:0, full:60, fullAt:now, fedAt:0,
              clean:100, cleanAt:now, poops:[], born:now, by:who};
    log('たまごを みつけたよ「' + name + '」');
  } else if (action === 'earn'){
    const g = String(p.g || ''), lv = Math.max(1, Math.min(10, Math.round(Number(p.lv) || 1)));
    if (['num', 'color', 'pop'].indexOf(g) < 0) return {error:'その ゲームは ないよ'};
    // おなじ レベルの 2かいめ から（その ひ）は ごほうび なしの れんしゅう
    if (btDoneToday(st, who, g, lv, now)) return {state:st, practice:true};
    st.members = st.members || {};
    const m = st.members[who] || (st.members[who] = {});
    if (m.btClrDay !== ymd(now)){ m.btClrDay = ymd(now); m.btClr = []; }
    m.btClr.push(g + '-' + lv);
    if (!btLeft(st, who, now)) return {state:st, practice:true};   // 1にち 10かいを こえたら れんしゅう
    const n = btFood(lv), c = btCoin(lv);
    if (m.btDay !== ymd(now)){ m.btDay = ymd(now); m.btN = 0; }
    m.btN = (m.btN || 0) + 1;
    const got = Math.min(GROW.foodMax, st.food + n) - st.food;   // ごはんばこが いっぱいでも コインは もらえる
    st.food += Math.max(0, got);
    addCoin(c);
    log(String(p.game || 'のうトレ').slice(0, 20) + '（レベル' + lv + '）で ' + (got > 0 ? foodIcon(pet && pet.cat) + got + 'こ と ' : '') + '🪙' + c + ' ゲット！');
  } else if (action === 'feed'){
    if (!pet) return {error:'まだ そだてている こが いないよ'};
    if (st.food <= 0) return {error:foodName(pet.cat) + 'が ないよ。のうトレで もらおう！'};
    const why = feedBlock(pet, now); if (why) return {error:why};
    const before = petStage(pet, now);
    const half = before > 0 && poopsNow(pet, now).length > 0;
    if (before > 0) bakeClean();
    st.food -= 1;
    addExp(half ? GROW.feedExp / 2 : GROW.feedExp);
    pet.full = clamp(fullNow(pet, now) + GROW.feedFull);
    pet.fullAt = now; pet.fedAt = now;
    addCoin(GROW.coinFeed);
    pet.poops = pet.poops || [];
    if (before > 0 && pet.poops.length < GROW.poopMax) pet.poops.push({at: now + GROW.poopAfterMin * 60000});
    log(pet.name + 'に ' + (before === 0 ? 'ぬくもり' : foodName(pet.cat)) + 'を あげたよ' + (half ? '（' + poopName(pet.cat) + 'が あって げんき はんぶん）' : ''));
    if (petStage(pet, now) > before) log('✨' + pet.name + 'が ' + (before === 0 ? 'うまれたよ！' : 'おおきく なった！'));
  } else if (action === 'clean'){
    if (!pet) return {error:'まだ そだてている こが いないよ'};
    const vis = poopsNow(pet, now);
    if (!vis.length) return {error:'そうじする ものは ないよ'};
    bakeClean();
    pet.poops.splice(pet.poops.indexOf(vis[0]), 1);
    addExp(GROW.cleanExp); addCoin(GROW.coinClean);
    log(poopName(pet.cat) + 'を そうじしたよ 🧹');
  } else if (action === 'wash'){
    if (!pet) return {error:'まだ そだてている こが いないよ'};
    const why = washBlock(pet, now); if (why) return {error:why};
    pet.clean = clamp(cleanNow(pet, now) + GROW.washJoy); pet.cleanAt = now;
    pet.fedAt = 0; // おふろあがりは すぐ たべられる
    addExp(GROW.washExp); addCoin(GROW.coinWash);
    log(pet.name + 'を おふろに いれたよ 🫧 さっぱり うれしい！ おなか ぺこぺこ！');
  } else if (action === 'help'){
    if (!pet) return {error:'いまは おてつだい する こが いないよ'};
    const i = Number(p.i), a = st.album[i];
    if (!a || !HELPS[a.kind]) return {error:'その こは いないよ'};
    if (a.owner && a.owner !== who) return {error:a.name + 'は ' + a.owner + 'の なかま だよ'};
    const w = helpWait(a, now);
    if (w > 0) return {error:a.name + 'は ひとやすみ ちゅう。あと ' + Math.ceil(w) + 'ふん'};
    const k = a.kind, vis = poopsNow(pet, now);
    if (pet.sleepAt && (k === 'penpen' || k === 'happa')) return {error:pet.name + 'は ねてるよ。おきてからね'};
    if (k === 'jem' || k === 'ryutan'){
      if (!vis.length) return {error:'いまは おそうじ する ものが ないよ'};
      bakeClean();
      (k === 'jem' ? [vis[0]] : vis).forEach(v => pet.poops.splice(pet.poops.indexOf(v), 1));
    } else if (k === 'penpen'){
      if (petStage(pet, now) === 0) return {error:'たまごは まだ みずあび できないよ'};
      if (cleanNow(pet, now) >= GROW.washOkBelow) return {error:'いまは ごきげん だよ'};
      pet.clean = clamp(cleanNow(pet, now) + GROW.washJoy); pet.cleanAt = now;
    } else if (k === 'happa'){
      if (canGraduate(pet, now)) return {error:'もう そつぎょう できるよ'};
      pet.full = clamp(fullNow(pet, now) + 30); pet.fullAt = now; addExp(GROW.feedExp);
    } else if (k === 'yumenya' || k === 'kinoko'){
      if (st.food >= GROW.foodMax) return {error:'ごはんばこが いっぱい！'};
      st.food = Math.min(GROW.foodMax, st.food + (k === 'yumenya' ? 2 : 1));
      if (k === 'kinoko') addExp(GROW.cleanExp);
    }
    a.helpAt = now;
    log('🌟' + a.name + '：' + HELPS[k].msg);
  } else if (action === 'sleep'){
    if (!pet) return {error:'まだ そだてている こが いないよ'};
    if (petStage(pet, now) === 0) return {error:'たまごは もう ぬくぬく ねてるよ'};
    if (canGraduate(pet, now)) return {error:'そつぎょう できるよ！'};
    if (pet.sleepAt) return {error:'もう ねてるよ'};
    if (!isNight(now)) return {error:'まだ ねむくないよ。よる ' + GROW.nightFrom + 'じ から ねるよ'};
    pet.sleepAt = now;
    log(pet.name + 'を ふとんで ねかせたよ 💤');
  } else if (action === 'wake'){
    if (!pet || !pet.sleepAt) return {error:'おきてるよ'};
    const gain = doWake(pet, now);
    log('☀️ ' + pet.name + 'が おきたよ' + (gain >= GROW.sleepExpMax ? '。ぐっすり ねたね！' : '') + (gain ? '（せいちょう +' + gain + '）' : ''));
  } else if (action === 'setBirthday'){
    const bd = String(p.bd || '');
    if (bd && !validBd(bd)) return {error:'ひづけが へんだよ'};
    st.members = st.members || {};
    const m = st.members[who] || {};
    m.bd = bd; st.members[who] = m;
  } else if (action === 'bdGift'){
    const m = (st.members || {})[who];
    if (!m || !bdIsToday(m.bd, now)) return {error:'きょうは おたんじょうびじゃ ないよ'};
    if (m.gift === yearOf(now)) return {error:'プレゼントは もう もらったよ'};
    m.gift = yearOf(now);
    st.food += GROW.bdGift; // おたんじょうびは ごはんばこが いっぱいでも もらえる
    addCoin(GROW.coinBd);
    log('🎂 ' + who + ' おたんじょうび おめでとう！ プレゼントに ごはん' + GROW.bdGift + 'こ と 🪙' + GROW.coinBd + ' 🎁');
  } else if (action === 'congrats'){
    const to = String(p.to || ''), m = (st.members || {})[to];
    if (!m || !bdIsToday(m.bd, now)) return {error:'きょうは おたんじょうびじゃ ないよ'};
    if (to === who) return {error:'じぶんには いえないよ'};
    if (m.cgYear !== yearOf(now)){ m.cgYear = yearOf(now); m.cg = []; }
    if (m.cg.indexOf(who) >= 0) return {error:'もう おいわい したよ'};
    m.cg.push(who); m.cg = m.cg.slice(-30);
    log('🎉 ' + to + ' おたんじょうび おめでとう！');
  } else if (action === 'lottery'){
    st.members = st.members || {};
    const m = st.members[who] || (st.members[who] = {});
    if (m.lotDay === ymd(now)) return {error:'きょうの くじは もう ひいたよ。また あしたね'};
    m.streak = m.lotDay === ymd(now - 86400000) ? (m.streak || 0) + 1 : 1;
    m.lotDay = ymd(now);
    let x = Math.random() * LOTTERY.reduce((a, b) => a + b.w, 0), prize = LOTTERY[LOTTERY.length - 1];
    for (const L of LOTTERY){ if ((x -= L.w) < 0){ prize = L; break; } }
    const got = {id:prize.id, coin:prize.coin || 0, food:prize.food || 0, toy:'', bonus:null, streak:m.streak};
    if (prize.toy){
      const cand = Object.keys(TOYS).filter(k => !st.toys.some(t => t.k === k) && TOYS[k].price <= 600);
      if (cand.length){
        got.toy = cand[Math.floor(Math.random() * cand.length)];
        st.toys.push({k:got.toy, on: toysOn(st).length < PLACES[placeOf(st)].slots});
      } else got.coin = 100;   // ぜんぶ もっていたら コイン
    }
    const b = STREAK_BONUS[streakDay(m.streak)];
    if (b){ got.bonus = b; got.coin += b.coin || 0; got.food += b.food || 0; }
    addCoin(got.coin); st.food += got.food;   // くじの ごはんは ごはんばこが いっぱいでも もらえる
    m.lot = got;
    log('🎰 くじで「' + prize.n + '」！' + (got.toy ? ' ' + TOYS[got.toy].n + 'を ゲット' : '') + (got.coin ? ' 🪙' + got.coin : '') + (got.food ? ' ' + foodIcon(pet && pet.cat) + got.food + 'こ' : '') + (b ? '（' + streakDay(m.streak) + 'にち れんぞく ボーナス こみ）' : ''));
  } else if (action === 'expand'){
    const next = placeOf(st) + 1;
    if (next >= PLACES.length) return {error:'もう いちばん ひろいよ！'};
    const price = PLACES[next].price;
    if ((st.coins || 0) < price) return {error:'育てっコインが たりないよ（あと ' + (price - (st.coins || 0)) + '）'};
    st.coins -= price; st.place = next;
    log('🏠 ばしょが ひろがった！「' + PLACES[next].n + '」');
  } else if (action === 'buyToy'){
    const k = String(p.k || ''), t = TOYS[k];
    if (!t) return {error:'その どうぐは ないよ'};
    if (st.toys.some(x => x.k === k)) return {error:'もう こうかん したよ'};
    if ((st.coins || 0) < t.price) return {error:'育てっコインが たりないよ（あと ' + (t.price - (st.coins || 0)) + '）'};
    st.coins -= t.price;
    st.toys.push({k:k, on: toysOn(st).length < PLACES[placeOf(st)].slots});
    log('🛝 🪙' + t.price + 'で ' + t.n + 'と こうかん したよ！');
  } else if (action === 'toggleToy'){
    const x = st.toys.find(y => y.k === p.k);
    if (!x) return {error:'もっていないよ'};
    if (!x.on && toysOn(st).length >= PLACES[placeOf(st)].slots) return {error:'もう おけないよ。ばしょを ひろげるか、ほかの ゆうぐを しまってね'};
    x.on = !x.on;
  } else if (action === 'play'){
    if (!pet) return {error:'まだ そだてている こが いないよ'};
    const x = st.toys.find(y => y.k === p.k && y.on);
    if (!x) return {error:'その ゆうぐは おいてないよ'};
    if (petStage(pet, now) === 0) return {error:'たまごは まだ あそべないよ'};
    if (pet.sleepAt) return {error:'ねてるよ。しーっ 🤫'};
    const w = playWait(pet, now);
    if (w > 0) return {error:'ちょっと つかれちゃった。あと ' + Math.ceil(w) + 'ふん やすむね'};
    pet.playedAt = now;
    pet.clean = clamp(cleanNow(pet, now) + GROW.playJoy); pet.cleanAt = now;
    if (!canGraduate(pet, now)) addExp(GROW.playExp);
    log(pet.name + 'が ' + TOYS[x.k].msg);
  } else if (action === 'joy'){
    if (NORMAL_GAMES.indexOf(String(p.g)) < 0) return {error:'その ゲームは ないよ'};
    if (!pet || petStage(pet, now) === 0) return {state:st, nojoy:'たまごの あいだは うれしさは かわらないよ'};
    if (pet.sleepAt) return {state:st, nojoy:pet.name + 'は ねてるよ'};
    const add = p.win ? GROW.joyWin : GROW.joyTry;
    pet.clean = clamp(cleanNow(pet, now) + add); pet.cleanAt = now;
    if (p.win) log('😊 ' + pet.name + 'と うれしさゲーム。うれしさ +' + add);
  } else if (action === 'dress'){
    if (!pet) return {error:'まだ そだてている こが いないよ'};
    const o = {};
    ['head', 'face', 'neck'].forEach(k => { const v = (p.o || {})[k]; if (v && OUTFITS[k].some(x => x[0] === v)) o[k] = v; });
    pet.outfit = o; pet.outfitAt = now;
  } else if (action === 'graduate'){
    if (!pet || !canGraduate(pet, now)) return {error:'まだ だよ'};
    st.album.unshift({cat:pet.cat, kind:pet.kind, name:pet.name, born:pet.born, done:now, helpAt:0, owner:who});
    st.album = st.album.slice(0, 60);
    addCoin(GROW.coinGrad);
    log('🎉' + pet.name + 'が そつぎょう したよ！ おいわいに 🪙' + GROW.coinGrad + '。これからは みまもって おてつだい するよ');
    st.pet = null;
  } else {
    return {error:'わからない そうさ'};
  }
  return {state:st};
}
/* === RULES END === */

/* ===== ここから サーバーの しくみ ===== */
function doPost(e){
  let req;
  try { req = JSON.parse(e.postData.contents); } catch(err){ return out({ok:false, error:'へんな データ'}); }
  if (req.pass !== PASSWORD) return out({ok:false, error:'あいことばが ちがうよ'});
  const who = String(req.who || 'だれか').slice(0, 10);

  const lock = LockService.getScriptLock();   // 同時に押されても データが こわれないように
  lock.waitLock(10000);
  try {
    let st = loadState();
    if (req.action && req.action !== 'get'){
      const r = applyAction(st, req.action, req.payload, who, Date.now());
      if (r.error) return out({ok:false, error:r.error, state:st});
      st = r.state;
      saveState(st);
      return out({ok:true, state:st, practice:!!r.practice, nojoy:r.nojoy || ''});
    }
    return out({ok:true, state:st});
  } finally {
    lock.releaseLock();
  }
}

/* データは 1かしょ 9KB までなので、こまかく わけて ほぞん する */
const CHUNK = 2500;
function loadState(){
  const props = PropertiesService.getScriptProperties();
  const n = Number(props.getProperty('STATE_N') || 0);
  let json = '';
  if (n){ for (let i = 0; i < n; i++) json += props.getProperty('STATE_' + i) || ''; }
  else json = props.getProperty('STATE') || '';   // まえの バージョンの データ
  // ふるい データの おきかえは、うごかした ひとが わかる applyAction の なかで する
  return json ? JSON.parse(json) : initialState();
}
function saveState(st){
  const props = PropertiesService.getScriptProperties();
  const json = JSON.stringify(st), data = {};
  const n = Math.ceil(json.length / CHUNK);
  for (let i = 0; i < n; i++) data['STATE_' + i] = json.slice(i * CHUNK, (i + 1) * CHUNK);
  data.STATE_N = String(n);
  props.setProperties(data);
}

function doGet(){
  return out({ok:true, message:'みんなで そだてっこ サーバーは うごいています'});
}

function out(obj){
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

/** 全部リセットしたいときに 手動で実行 */
function resetAll(){
  PropertiesService.getScriptProperties().deleteAllProperties();
}
