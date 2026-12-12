# fix: numpy が解く行列で固有値の反復が `#NUM!` になる（#1643）

## 症状

`tests/engine/test_polynomials.ts` の生成テストが `POLYNOMIAL_SEED=399111` で落ちる。種 399280 の 6×6 行列で `generalEigenvalues` が `#NUM!` を答える。
numpy 2.5.2 の `eigvals` は同じ行列を問題なく解く（−14.6943 ± 2.6025i、1.0295 ± 2.5119i、1.3498 ± 11.1002i）。
同じ計算を通る `MEIG` と `POLYROOTS`（コンパニオン行列の固有値）も同じ行列で `#NUM!` になる。

## 原因

QR 反復の打ち切りが EISPACK の `hqr2` のままだった：一つの固有値（または対）を分離するまでに 30 歩、例外シフトは 10 歩目と 20 歩目だけ。
numpy が使う LAPACK の `dlahqr` は、分離と分離の間に 30·max(10, n) 歩まで許し、分離の無い 10 歩ごとに例外シフトを入れる。

確かめたこと：

- 移植の誤りではない。EISPACK の `hqr` を Fortran から書き写した Python 版（numpy 2.5.2・scipy 1.18.1 で平衡化とヘッセンベルグ化）でも、最初の対の分離に 30 歩より多くかかり、EISPACK 自身もこの行列で失敗する
- エンジンに歩数を引数で与えて試すと、30 歩を少し超えた程度ではまだ `#NUM!` で、さらに与えると numpy と同じ値になる
- 例外シフトを 10 歩ごとにすると、同じ Python 版でも分離までの歩数が減る

## 直すこと

- 歩数の上限と例外シフトの間隔を純粋な関数として `src/engine/functions/qr-step-policy.ts` に切り出す
  - `maxQrSteps(n)` = 30·max(10, n)（`dlahqr` の ITMAX）
  - `isExceptionalStep(steps)`：分離の無い歩数が 10 の倍数（0 を除く）のとき
- `general-eigen-math.ts` の `generalEigenvalues` / `generalEigen` の既定の上限と、例外シフトの判定をこの関数に置き換える
- 例外シフトの式は EISPACK のまま（下から取る）。`dlahqr` は上と下から交互に取るが、ここで合わせるのは反復の道筋ではなく答え（numpy の固有値）なので、道筋までは写さない

## 広げて見たこと

- 同じ反復を通るのは `MEIG`（`generalEigen`）と `POLYROOTS`（`polynomialRoots` → `generalEigenvalues`）の二つ。どちらも既定の上限を使うので一緒に直る
- 生成した行列で旧コードが落ちるのはまれで、一般の行列にもコンパニオン行列（高い次数）にも出る。拾えたものは直した後どれも numpy と丸めの範囲で一致する
- 歩数を引数で渡す呼び出し（テストの「与えた歩数で収まらなければ `#NUM!`」）はそのまま

## テスト

- `tests/engine/test_qrStepPolicy.ts`
  - 上限と例外シフトの間隔を両方向から：n = 0・1・10・11・100、0〜60 の歩数で例外シフトになるのは 10 の倍数だけ、負・小数・NaN は例外シフトにならない
  - #1643 の行列が EISPACK の 30 歩では `#NUM!`、既定では numpy の値になること
  - 生成した行列（一般の行列・0 の多い行列・コンパニオン行列、1〜12 次）がすべて収まり、固有値の和が跡、二乗の和が二乗の跡に一致する性質テスト。種を表示し、`QR_STEPS_SEED` で再実行できる
- numpy の参照値に、旧コードで落ちた一般の行列（#1643 のものを含む）とコンパニオン行列を加える（`generate_matrix_decomposition_reference.py`、`generate_polynomial_reference.py`。既存のケースは変わらない）
- 旧コードと新コードを並べて、生成した行列で答えを比べる（使い捨ての比較。旧コードが答えた行列ではすべて同じ答えで、違うのは旧コードが `#NUM!` だった行列だけ。結果は PR に書く）
