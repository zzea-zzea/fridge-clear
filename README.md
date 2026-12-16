# fridge-clear · 냉털앱

냉장고에 있는 재료와 유통기한을 관리하고, 남은 재료로 만들 수 있는 요리를 추천해 주는 미니앱입니다.

- 배포 주소: https://zzea-zzea.github.io/fridge-clear/
- 구성: `index.html`, `app.js`, `data.js`, `style.css`, `images/` (식재료·요리 사진 26장)
- 재료·장보기·선택 상태는 브라우저 `localStorage`에 저장됩니다.
- 사진 출처와 라이선스: `index.html` 상단 주석 및 `images/CREDITS.md` (Wikimedia Commons, 자유 이용 라이선스)

## v2 · 사진 등록 개발 서버

일반 등록과 기존 재고·장보기 저장 키는 그대로 유지됩니다. 사진 탭은 이미지가 선택되면 바로 분석을 요청해요. 결과는 사용자가 확인하기 전에는 재고에 쓰지 않습니다. 가격·구매일·소비기한 등 확인되지 않은 정보는 비워 둡니다.

### 로컬에서 연결
1. Node.js 22 이상. `cp .env.example .env`, `chmod 600 .env`.
2. `.env`에서 `VISION_PROVIDER=gemini` 또는 `openai`를 고르고 사용하는 제공자의 키만 입력하세요. `.env`를 커밋하거나 공유하지 마세요.
3. `node --env-file=.env server.mjs` 실행 후 http://127.0.0.1:8787/ 을 엽니다.
4. 냉장고 → 재료 추가 → 사진 등록. JPEG·PNG·WebP 최대 6장, 장당 4MB / 합계 10MB. 앞·뒤·날짜 확대 사진을 함께 선택할 수 있어요. 추가 분석은 기존 초안을 다시 만들므로 편집 전 촬영을 권장합니다.

### GitHub Pages와 모바일 웹 앱
Pages는 정적 파일만 제공하므로 분석용 Node 서버는 별도 HTTPS 호스트가 필요합니다. 이 저장소는 분석 서버나 API 키를 배포하지 않습니다. 서버를 HTTPS 리버스 프록시 뒤에서 실행하고, `VISION_PUBLIC_ORIGIN=https://zzea-zzea.github.io`와 길고 랜덤한 `VISION_ACCESS_TOKEN`을 서버 비밀 값으로 설정합니다. 프록시에서 허용 경로/요청 크기/호출률을 제한하세요. `index.html`의 `analysis-api` 메타에 공개 가능한 HTTPS API 주소 **만** 지정합니다. 앱 사용자는 연결 화면에 별도의 접근 토큰을 입력하며, 토큰은 페이지 메모리에만 머뭅니다. 팀이나 공개 서비스는 공유 토큰 대신 사용자 인증·개인별 한도·지속적인 비용 관리를 붙여야 합니다. 서비스 워커는 정적 앱 파일만 캐시하며 사진과 API 응답은 저장하지 않습니다.

사진 분석은 등록을 선택한 사진을 서버를 통해 모델 제공자에게 전달합니다. 서버는 사진을 파일로 저장하지 않습니다. 제공자의 데이터 취급 정책은 별도 확인이 필요합니다. 키가 없는 브라우저에는 인식 결과를 꾸며 보여주지 않습니다.

모델은 비교가 가능하도록 Gemini 3.5 Flash-Lite(공시 USD 0.30/2.50 per 1M input/output tokens)와 GPT-5.4 mini(0.75/4.50)를 지원합니다. 저렴한 Gemini를 먼저 검증할 후보로 두었습니다. 한국어 포장 사진 정확도·p95·제품당 비용은 동일 사진 세트를 실제 호출해 측정해야 합니다. [Gemini 단가](https://aistudio.google.com/docs/pricing#gemini-3.5-flash-lite) · [OpenAI 모델](https://developers.openai.com/api/docs/models/gpt-5.4-mini)

### 테스트 및 미연결 기능
`node --test test/v2.test.mjs` 실행. 설정에 인증, 구매처 자동 연동·스케줄러, 기기 간 동기화 등 상태 안내가 나오지만 해당 서버 기능은 연결하지 않았습니다. [25–32번 요구사항](docs/requirements-25-32.md)은 전체 기획을 보존하며, 전 항목 구현 완료를 뜻하지 않습니다.
