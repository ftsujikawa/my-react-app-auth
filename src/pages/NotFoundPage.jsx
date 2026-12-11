import { Link } from 'react-router'

function NotFoundPage() {
  return (
    <main>
      <h1>ページが見つかりません</h1>
      <p>お探しのページは存在しないか、移動した可能性があります。</p>
      <p>
        <Link to="/login">ログイン画面へ戻る</Link>
      </p>
    </main>
  )
}

export default NotFoundPage
