# nesthub-display

Android Auto の Spotify 再生画面風の Now Playing ページ（地図なし）。
GitHub Pages で公開し、Nest Hub / タブレット / PC のブラウザで表示します。

## セットアップ

1. **GitHub Pages を有効化**
   リポジトリの Settings → Pages → Source: `Deploy from a branch` / Branch: `main` / `/ (root)`
   → `https://kencheese12.github.io/nesthub-display/` で公開されます。

2. **Spotify Developer Dashboard の Redirect URI に登録**
   ```
   https://kencheese12.github.io/nesthub-display/
   ```
   （末尾の `/` まで完全一致が必要です）

3. **Client ID を設定**（どちらか）
   - `js/config.js` の `clientId` に書く（おすすめ。Client ID は公開しても問題ありません）
   - もしくは、ページのログイン画面で入力（ブラウザに保存されます）

   ⚠️ **Client Secret はどこにも書かないでください。** PKCE 方式なので不要です。

4. ページを開いて「Spotify でログイン」。

`?demo` を付けて開くと、ログインなしでデザインだけ確認できます。

## できること

| ボタン | 動作 |
| --- | --- |
| ⏯ / ⏮ / ⏭ | 再生・一時停止・前後の曲 |
| 進捗バー | タップ / ドラッグでシーク |
| 🔀 / 🔁 | シャッフル / リピート（オフ → 全体 → 1曲） |
| ⊕ | お気に入り（ライブラリ）に追加・削除 |
| 🔊 | 音量 |
| デバイス名の丸ボタン | 再生デバイスの切り替え |
| ≡ | キュー表示 |
| 左下 | 設定 / 全画面 |

- 背景・再生ボタンの色はジャケットから自動で変わります
- 再生操作には Spotify Premium が必要です

## ファイル構成（機能追加するとき）

```
index.html        画面の HTML（ボタンを足すならここ）
css/style.css     見た目
js/config.js      Client ID などの設定
js/auth.js        ログイン（PKCE）
js/api.js         Spotify Web API 呼び出し（Spotify.xxx に関数を足す）
js/app.js         画面の更新・ボタン処理・シート（openSheet でパネル追加）
js/color.js       ジャケットから色を抽出
js/demo.js        デモ用の偽データ
```
