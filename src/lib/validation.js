// フォームの入力チェック。エラーがあればメッセージを、無ければ undefined を返す。

export const PASSWORD_MIN_LENGTH = 8

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

/** 前後の空白は無視して判定する */
export function validateEmail(email) {
  const trimmed = email.trim()
  if (!trimmed) {
    return 'メールアドレスを入力してください'
  }
  if (!EMAIL_PATTERN.test(trimmed)) {
    return 'メールアドレスの形式が正しくありません'
  }
  return undefined
}

/**
 * @param {string} password
 * @param {{ label?: string }} [options] label: メッセージ中の項目名（既定「パスワード」）
 */
export function validatePassword(password, { label = 'パスワード' } = {}) {
  if (!password) {
    return `${label}を入力してください`
  }
  if (password.length < PASSWORD_MIN_LENGTH) {
    return `${label}は${PASSWORD_MIN_LENGTH}文字以上で入力してください`
  }
  return undefined
}
