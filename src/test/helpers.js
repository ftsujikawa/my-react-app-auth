// テスト用の共通ヘルパー（関数）。コンポーネントは RouterProbes.jsx に置く
// （.jsx にコンポーネント以外を混ぜると react-refresh のルールに反するため）。
import { act } from '@testing-library/react'

/** 外から resolve / reject できる Promise。API の応答を保留したいときに使う */
export function deferred() {
  let resolve
  let reject
  const promise = new Promise((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}

/**
 * 保留中の useEffect を act で済ませてから DOM イベントを発火する。
 * findBy* は描画（DOM の変化）を待つだけで、その後に走る useEffect（リスナー登録）までは待たない。
 * そのまま発火すると、負荷が高いときに登録前のイベントが捨てられてテストが不安定になる。
 */
export async function dispatchAfterEffects(target, type) {
  await act(async () => {})
  await act(async () => {
    target.dispatchEvent(new Event(type))
  })
}
