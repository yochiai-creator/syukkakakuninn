# 11_shijisho-mail

`10_shijisho-pen` の「完了をメール」で置かれた PDF を送るだけの GAS。説明は `10_shijisho-pen/ARCHITECTURE.md` の 7.50。

- 初めに1回だけ、スクリプトエディタで `setup` を実行して承認する(フォルダと5分おきのトリガーができる)
- `src/Recipients.js`(宛先と TEST / LIVE の切り替え)はリポジトリに入れていない。`clasp pull` で取る
