# 키보 계산기 · 아주르 프로밀리아 비공식

아주르 프로밀리아 키보의 능력치·인자·탈것 속도·하우징 작업 점수를 넥슨 확률 공개 자료로 계산하는 비공식 팬 사이트입니다.

- 키보 도감, 인자 사전
- 시뮬레이터: 레벨·잠재력·인자·키보 보너스·친밀도·원맥 강화를 넣으면 인게임 능력치(기본 + 추가)를 계산
- 상세 능력치·종합 등급·인자 확률
- 탈것 속도·하우징 작업 점수 확률과 순위

## 데이터

[넥슨 확률 공개 자료](https://azurpromilia.nexon.com/support/probability/3587098)를 변환한 `data/*.json`을 씁니다.
넥슨 자료에 없는 인자는 인게임에서 확인한 값을 `manual/unlisted-factors.json`에 직접 넣었습니다.

## 실행

빌드 도구 없이 정적 파일만으로 동작합니다. 계산은 브라우저에서 합니다.

```
npm install
npm start        # http://localhost:3000
npm test
```

`main`에 올리면 GitHub Actions가 테스트 후 GitHub Pages로 배포합니다 (`.github/workflows/pages.yml`).

이 사이트는 넥슨과 관계없는 비공식 사이트입니다.
