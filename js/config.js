// =========================================================
// 設定ファイル
// clientId に Spotify Developer Dashboard の Client ID を入れてください。
// （Client ID は公開しても問題ない値です。Client Secret は絶対に書かないでください）
// 空のままだと、ログイン画面で入力した値がブラウザに保存されて使われます。
// =========================================================
export const CONFIG = {
  clientId: 'ea97371065b54d45ad6bf7cd516833b8',

  // 再生状態を取得する間隔（ミリ秒）
  pollIntervalMs: 3000,

  // 画面を表示している間はスリープさせない（対応ブラウザのみ）
  keepScreenOn: true,
};
