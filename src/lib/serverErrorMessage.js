// API の失敗（AuthError）を画面に出す文言に変える。
import { AuthError } from '../api/client.js'

/** 通信自体に失敗したとき（kind: 'network'）の文言。全画面で共通 */
export const NETWORK_ERROR_MESSAGE = '通信に失敗しました。ネットワーク接続を確認してください'

/**
 * @param {unknown} error  API 関数が投げた例外
 * @param {{ server: string } & Record<string, string>} messages
 *   画面ごとの文言。kind ごとに指定し、server は必須（想定外の kind・AuthError 以外の例外にも使う）。
 *   network を省略すると NETWORK_ERROR_MESSAGE を使う。
 * @returns {string}
 */
export function toServerErrorMessage(error, messages) {
  const all = { network: NETWORK_ERROR_MESSAGE, ...messages }
  const kind = error instanceof AuthError ? error.kind : 'server'
  return all[kind] ?? all.server
}
