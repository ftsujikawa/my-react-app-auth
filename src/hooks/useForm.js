// サーバーへ送信するフォームの共通処理（入力値・入力エラー・サーバーエラー・送信中）。
// 画面の HTML は各画面に書き、状態と入力・送信の処理だけをここにまとめる。
import { useRef, useState } from 'react'
import { toServerErrorMessage } from '../lib/serverErrorMessage.js'

/**
 * @param {object} options
 * @param {Record<string, string | boolean>} options.initialValues  入力欄の name をキーにした初期値
 * @param {(values) => Record<string, string | undefined>} [options.validate]
 *   入力チェック。エラーのある項目だけ { name: エラー文 } で返す
 * @param {(values) => Promise<void>} options.onSubmit
 *   入力チェックを通ったら呼ぶ。例外を投げると失敗として扱う（成功後の画面切り替え等もここで行う）
 * @param {{ server: string } & Record<string, string>} options.errorMessages
 *   失敗時に toServerErrorMessage へ渡す画面ごとの文言（server は必須）
 * @param {(error: unknown) => boolean} [options.onError]
 *   失敗時に先に呼ぶ。true を返すと共通のエラー表示（serverError）をしない（トークン無効で画面を切り替える等）
 */
export function useForm({ initialValues, validate = () => ({}), onSubmit, errorMessages, onError }) {
  const [values, setValues] = useState(initialValues)
  const [errors, setErrors] = useState({})
  const [serverError, setServerError] = useState('')
  const [submitting, setSubmitting] = useState(false)
  // 二重送信の防止は ref で判定する（state だと、再描画前に続けて送信されたとき両方通ってしまう）
  const submittingRef = useRef(false)

  /** 入力欄の onChange。値を更新し、その項目のエラーとサーバーエラーを消す（チェックボックスにも対応） */
  const handleChange = (event) => {
    const { name, type, value, checked } = event.target
    setValues((prev) => ({ ...prev, [name]: type === 'checkbox' ? checked : value }))
    setErrors((prev) => (prev[name] ? { ...prev, [name]: undefined } : prev))
    setServerError('')
  }

  /** form の onSubmit。入力チェック → 送信中にする → onSubmit → 失敗なら文言を表示 */
  const handleSubmit = async (event) => {
    event?.preventDefault()
    if (submittingRef.current) {
      return
    }

    const nextErrors = validate(values)
    setErrors(nextErrors)
    setServerError('')
    if (Object.values(nextErrors).some(Boolean)) {
      return
    }

    submittingRef.current = true
    setSubmitting(true)
    try {
      await onSubmit(values)
    } catch (error) {
      if (!onError?.(error)) {
        setServerError(toServerErrorMessage(error, errorMessages))
      }
    } finally {
      submittingRef.current = false
      setSubmitting(false)
    }
  }

  /** 入力値とエラーを初期状態に戻す */
  const reset = () => {
    setValues(initialValues)
    setErrors({})
    setServerError('')
  }

  return { values, errors, serverError, submitting, handleChange, handleSubmit, reset }
}
