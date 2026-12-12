import { Link } from 'react-router'
import { PATHS } from '../paths.js'

function NotFoundPage() {
  return (
    <main>
      <h1>ページが見つかりません</h1>
      <p>お探しのページは存在しないか、移動した可能性があります。</p>
      <p>
        <Link to={PATHS.login}>ログイン画面へ戻る</Link>
      </p>
    </main>
  )
}

export default NotFoundPage
