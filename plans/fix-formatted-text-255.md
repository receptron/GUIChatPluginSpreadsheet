# fix: FIXED / DOLLAR / TEXT が 255 文字を超える文字を返す（#809）

Part of #680。

## 記録された Excel の答え

Mac 365 en-US・Mac 365 ja-JP・Windows 365 ja-JP の三つで同じ。

- ちょうど 255 文字（`FIXED(VALUE("1E+254"),0,TRUE)`、`TEXT(VALUE("1E+254"),"0")`）は文字のまま
- 符号・桁区切り・小数で 256 文字以上になると `#VALUE!`（FIXED・DOLLAR・TEXT）
- `&`・REPT・SUBSTITUTE・REPLACE の上限は 32767 文字で、別の決まり。VALUE・NUMBERVALUE が 255 文字を超える文字を読まないのも別の決まり（実装済み）

## 直すこと

- 純粋な決まりを `src/engine/formattedTextLength.ts` に置く：書いた文字が 255 文字以下ならそのまま、超えたら `#VALUE!`
- FIXED・DOLLAR の関数の入口（`functions/number-text.ts`）と、TEXT の数の分かれ道（`functions/text.ts`）の答えに通す
- TEXT の配置（`numberLayout.ts`）が中で使う `fixedText` は変えない

## 決めていないこと

- DOLLAR の通貨記号を数えるかどうかは記録からは決まらない（唯一の記録はどちらでも超える）。符号・桁区切りと同じく、全体を数える
- TEXT の書式に長い文字を入れて 255 文字を超える場合の記録は無い。数を書いた答え全体を数える

## 確かめ方

- 決まりのテスト：254・255・256 文字の両方向、空・エラーの素通し
- 記録された Excel の答え（FIXED・DOLLAR・TEXT）の新しく一致するもの、一致しなくなるものが無いこと（census を新旧で回す）
- 新旧の差分：大きい・小さい値、小数 -300〜127、両符号、桁区切りの有無を生成し、変わった答えは全て「新しい答えが `#VALUE!` で、古い答えが 256 文字以上」であること。生成器と性質はテストに残す
