// 로컬 개발용 정적 서버 — GitHub Pages와 같은 배치(화면 + lib + data + manual)로 내려준다. 계산은 브라우저에서 한다.
import express from 'express';
import { join } from 'node:path';

const app = express();
app.disable('x-powered-by');
// no-cache: 매번 ETag로 확인 → 바뀐 게 없으면 304, 수정은 즉시 반영
const stat = dir => express.static(join(import.meta.dirname, dir), { setHeaders: res => res.set('Cache-Control', 'no-cache') });
app.use(stat('public'));
for (const dir of ['lib', 'data', 'manual']) app.use('/' + dir, stat(dir));

const port = Number(process.env.PORT) || 3000;
app.listen(port, err => {
  if (err) throw err; // 포트 사용 중 등 (Express 5는 listen 오류를 콜백으로 넘긴다)
  console.log(`http://localhost:${port}`);
});
