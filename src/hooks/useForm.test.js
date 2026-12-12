import { describe, it, expect, vi } from 'vitest'
import { act, renderHook } from '@testing-library/react'
import { ApiError } from '../api/client.js'
import { NETWORK_ERROR_MESSAGE } from '../lib/serverErrorMessage.js'
import { deferred } from '../test/helpers.js'
import { useForm } from './useForm.js'

const ERROR_MESSAGES = { invalid_credentials: '認証エラー', server: 'サーバーエラー' }

// input / checkbox の change イベントの代わり
const change = (name, value) => ({ target: { name, type: 'text', value } })
const toggle = (name, checked) => ({ target: { name, type: 'checkbox', checked } })
const submitEvent = () => ({ preventDefault: vi.fn() })

function setup(options = {}) {
  const onSubmit = options.onSubmit ?? vi.fn().mockResolvedValue(undefined)
  const hook = renderHook(() =>
    useForm({
      initialValues: { email: '', remember: false },
      validate: ({ email }) => (email ? {} : { email: '必須です' }),
      errorMessages: ERROR_MESSAGES,
      ...options,
      onSubmit,
    }),
  )
  return { ...hook, onSubmit }
}

const submit = (result) =>
  act(async () => {
    await result.current.handleSubmit(submitEvent())
  })

describe('useForm', () => {
  it('初期状態', () => {
    const { result } = setup()

    expect(result.current.values).toEqual({ email: '', remember: false })
    expect(result.current.errors).toEqual({})
    expect(result.current.serverError).toBe('')
    expect(result.current.submitting).toBe(false)
  })

  it('handleChange で値を更新する（チェックボックスは checked を使う）', () => {
    const { result } = setup()

    act(() => result.current.handleChange(change('email', 'a@example.com')))
    act(() => result.current.handleChange(toggle('remember', true)))

    expect(result.current.values).toEqual({ email: 'a@example.com', remember: true })
  })

  it('入力チェックで止まったら onSubmit を呼ばず、エラーを出す', async () => {
    const { result, onSubmit } = setup()
    const event = submitEvent()

    await act(async () => {
      await result.current.handleSubmit(event)
    })

    expect(event.preventDefault).toHaveBeenCalled()
    expect(result.current.errors).toEqual({ email: '必須です' })
    expect(onSubmit).not.toHaveBeenCalled()
  })

  it('値が undefined のエラー項目はエラー扱いしない（{ email: undefined } は通す）', async () => {
    const { result, onSubmit } = setup({ validate: () => ({ email: undefined }) })

    await submit(result)

    expect(onSubmit).toHaveBeenCalledTimes(1)
  })

  it('入力し直すと、その項目のエラーとサーバーエラーだけ消える', async () => {
    const { result } = setup({
      initialValues: { email: '', name: '' },
      validate: () => ({ email: 'メール必須', name: '名前必須' }),
    })
    await submit(result)

    act(() => result.current.handleChange(change('email', 'x')))

    expect(result.current.errors).toEqual({ email: undefined, name: '名前必須' })
  })

  it('入力チェックを通ったら、入力値で onSubmit を呼び、終わったら送信中を戻す', async () => {
    const pending = deferred()
    const { result, onSubmit } = setup({ onSubmit: vi.fn(() => pending.promise) })
    act(() => result.current.handleChange(change('email', 'a@example.com')))

    let submitting
    act(() => {
      submitting = result.current.handleSubmit(submitEvent())
    })
    expect(result.current.submitting).toBe(true)
    expect(onSubmit).toHaveBeenCalledWith({ email: 'a@example.com', remember: false })

    await act(async () => {
      pending.resolve()
      await submitting
    })
    expect(result.current.submitting).toBe(false)
    expect(result.current.serverError).toBe('')
  })

  it('送信中は、続けて送信しても onSubmit を呼ばない（再描画前の連続送信も防ぐ）', async () => {
    const pending = deferred()
    const { result, onSubmit } = setup({ onSubmit: vi.fn(() => pending.promise) })
    act(() => result.current.handleChange(change('email', 'a@example.com')))

    let first
    act(() => {
      // 同じ描画のハンドラーで 2 回続けて送信する
      const { handleSubmit } = result.current
      first = handleSubmit(submitEvent())
      handleSubmit(submitEvent())
    })
    expect(onSubmit).toHaveBeenCalledTimes(1)

    await act(async () => {
      pending.resolve()
      await first
    })
    await submit(result)
    expect(onSubmit).toHaveBeenCalledTimes(2)
  })

  it.each([
    ['invalid_credentials', new ApiError('invalid_credentials', 'x'), '認証エラー'],
    ['network（共通の文言）', new ApiError('network', 'x'), NETWORK_ERROR_MESSAGE],
    ['ApiError 以外', new Error('x'), 'サーバーエラー'],
  ])('失敗（%s）したら文言にして serverError に入れ、送信中を戻す', async (_label, error, message) => {
    const { result } = setup({ onSubmit: vi.fn().mockRejectedValue(error) })
    act(() => result.current.handleChange(change('email', 'a@example.com')))

    await submit(result)

    expect(result.current.serverError).toBe(message)
    expect(result.current.submitting).toBe(false)
  })

  it('onError が true を返したら、共通のエラー表示はしない', async () => {
    const error = new ApiError('invalid_token', 'x')
    const onError = vi.fn(() => true)
    const { result } = setup({ onSubmit: vi.fn().mockRejectedValue(error), onError })
    act(() => result.current.handleChange(change('email', 'a@example.com')))

    await submit(result)

    expect(onError).toHaveBeenCalledWith(error)
    expect(result.current.serverError).toBe('')
    expect(result.current.submitting).toBe(false)
  })

  it('onError が false を返したら、共通のエラー表示をする', async () => {
    const { result } = setup({
      onSubmit: vi.fn().mockRejectedValue(new ApiError('server', 'x')),
      onError: () => false,
    })
    act(() => result.current.handleChange(change('email', 'a@example.com')))

    await submit(result)

    expect(result.current.serverError).toBe('サーバーエラー')
  })

  it('reset で入力値・エラー・サーバーエラーを初期状態に戻す', async () => {
    const { result } = setup({ onSubmit: vi.fn().mockRejectedValue(new ApiError('server', 'x')) })
    act(() => result.current.handleChange(change('email', 'a@example.com')))
    await submit(result)
    expect(result.current.serverError).toBe('サーバーエラー')

    act(() => result.current.reset())

    expect(result.current.values).toEqual({ email: '', remember: false })
    expect(result.current.errors).toEqual({})
    expect(result.current.serverError).toBe('')
  })
})
