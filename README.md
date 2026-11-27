# 日付時計（DateClock）

配信（OBS）やふだんのデスクトップに置ける、日付・時計・画像・図形などのオーバーレイアプリ（Windows）。

## ダウンロード（かんたん）

1. 右側の **Releases** から、最新の `DateClock-win-x64.zip` をダウンロード
2. zip を右クリック →「すべて展開」
3. 展開したフォルダの中の `DateClock.exe` をダブルクリック

インストール不要です。使い方は [USAGE.txt](USAGE.txt) を見てください。

### 「Windows によって PC が保護されました」「Smart App Control がブロックしました」と出たとき

個人が作ったアプリは署名がなく、Windows が念のため止めることがあります。

- 青い画面（SmartScreen）：「詳細情報」→「実行」
- Smart App Control：ブロックされると実行できません。オフにするか（元に戻せないので注意）、署名のない個人アプリを許可できる別のPCで使ってください

## ソースから動かす（開発者向け）

```
npm install
npm start
```

Windows では `START_HERE.bat` をダブルクリックでも起動できます（Node.js がなければ自動で入れます）。

## 自分でビルドする

`BUILD_EXE_OPTIONAL.bat`、または `npm run build:win`。GitHub に `v1.0.0` のようなタグを push すると、GitHub Actions が自動でビルドして Releases に載せます。

## 同梱フォント

Noto Sans JP など、SIL Open Font License のフリーフォント（@fontsource 経由）を同梱しています。
