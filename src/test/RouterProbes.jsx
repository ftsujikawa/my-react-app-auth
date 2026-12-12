// テスト用の、ルーターの状態を見る・操作するためのコンポーネント。MemoryRouter の中に置いて使う。
import { useLocation, useNavigate } from 'react-router'

/** 現在の URL（パス + クエリ）を「現在の URL: …」として表示する */
export function CurrentLocation() {
  const { pathname, search } = useLocation()
  return <p>現在の URL: {pathname + search}</p>
}

/** ブラウザの「戻る」の代わり */
export function BackButton({ label = 'ブラウザの戻る' }) {
  const navigate = useNavigate()
  return (
    <button type="button" onClick={() => navigate(-1)}>
      {label}
    </button>
  )
}
