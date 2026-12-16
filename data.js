/* 냉털앱 — 기본 데이터
   1) INGREDIENTS : 한국 가정에서 자주 쓰는 식재료 71종의 기본 보관일
      - key        : 대표 이름 (레시피 재료와 맞출 때 쓰는 키)
      - cat        : 카드 그림 종류 (tofu · egg · green · root · veg · meat · sea · dairy · fruit · kimchi · sauce · grain · etc)
      - place      : 기본 보관 위치 (fridge · freezer · room)
      - fridge     : 냉장 보관일 (일)
      - room       : 실온 보관일 (일, 0이면 실온 보관 비추천 → 냉장일 기준)
      - freezable  : 냉동 가능 여부
      - freezeDays : 냉동 보관일 (오늘 냉동 전환 시 오늘 + freezeDays 로 기한 연장)
      - aliases    : 입력 이름에서 찾을 때 함께 쓰는 다른 이름
   2) RECIPES : 보유 재료로 추천할 내장 레시피 21종
   3) SAMPLE_ITEMS / SAMPLE_CART : 첫 실행 때 한 번 채워지는 샘플 (오늘 기준 상대 날짜) */

var INGREDIENTS = [
  /* ---------- 두류 · 달걀 ---------- */
  { key: '두부', cat: 'tofu', place: 'fridge', fridge: 5, room: 1, freezable: false, freezeDays: 0, aliases: ['순두부', '연두부', '찌개두부', '부침두부'] },
  { key: '계란', cat: 'egg', place: 'fridge', fridge: 21, room: 7, freezable: false, freezeDays: 0, aliases: ['달걀', '특란', '대란', '메추리알'] },

  /* ---------- 잎채소 · 줄기채소 ---------- */
  { key: '대파', cat: 'green', place: 'fridge', fridge: 7, room: 3, freezable: true, freezeDays: 30, aliases: ['파', '흙대파'] },
  { key: '쪽파', cat: 'green', place: 'fridge', fridge: 7, room: 3, freezable: false, freezeDays: 0, aliases: ['실파', '소파'] },
  { key: '양배추', cat: 'green', place: 'fridge', fridge: 21, room: 5, freezable: false, freezeDays: 0, aliases: ['적양배추'] },
  { key: '배추', cat: 'green', place: 'fridge', fridge: 14, room: 3, freezable: false, freezeDays: 0, aliases: ['알배기배추', '봄배추'] },
  { key: '시금치', cat: 'green', place: 'fridge', fridge: 3, room: 1, freezable: false, freezeDays: 0, aliases: ['섬초', '포항초'] },
  { key: '상추', cat: 'green', place: 'fridge', fridge: 4, room: 1, freezable: false, freezeDays: 0, aliases: ['적상추', '로메인'] },
  { key: '깻잎', cat: 'green', place: 'fridge', fridge: 7, room: 2, freezable: false, freezeDays: 0, aliases: ['들깻잎'] },
  { key: '청경채', cat: 'green', place: 'fridge', fridge: 5, room: 2, freezable: false, freezeDays: 0, aliases: ['청경채잎'] },
  { key: '브로콜리', cat: 'green', place: 'fridge', fridge: 7, room: 2, freezable: true, freezeDays: 90, aliases: ['브로콜리송이', '숨은브로콜리'] },
  { key: '콩나물', cat: 'green', place: 'fridge', fridge: 5, room: 1, freezable: false, freezeDays: 0, aliases: ['콩나물머리'] },
  { key: '숙주', cat: 'green', place: 'fridge', fridge: 4, room: 1, freezable: false, freezeDays: 0, aliases: ['숙주나물'] },

  /* ---------- 뿌리 · 구근 채소 ---------- */
  { key: '양파', cat: 'root', place: 'room', fridge: 60, room: 30, freezable: true, freezeDays: 60, aliases: ['적양파', '양파즙'] },
  { key: '감자', cat: 'root', place: 'room', fridge: 30, room: 14, freezable: false, freezeDays: 0, aliases: ['알감자', '돼지감자'] },
  { key: '고구마', cat: 'root', place: 'room', fridge: 30, room: 14, freezable: false, freezeDays: 0, aliases: ['밤고구마', '호박고구마'] },
  { key: '당근', cat: 'root', place: 'fridge', fridge: 21, room: 5, freezable: true, freezeDays: 60, aliases: ['흙당근', '취청당근'] },
  { key: '무', cat: 'root', place: 'fridge', fridge: 21, room: 7, freezable: false, freezeDays: 0, aliases: ['무우', '알타리무', '총각무'] },
  { key: '마늘', cat: 'root', place: 'room', fridge: 60, room: 30, freezable: true, freezeDays: 90, aliases: ['깐마늘', '통마늘'] },
  { key: '생강', cat: 'root', place: 'room', fridge: 30, room: 14, freezable: true, freezeDays: 90, aliases: ['생강즙', '편생강'] },

  /* ---------- 열매 · 버섯 채소 ---------- */
  { key: '애호박', cat: 'veg', place: 'fridge', fridge: 10, room: 3, freezable: true, freezeDays: 30, aliases: ['호박', '쥬키니'] },
  { key: '오이', cat: 'veg', place: 'fridge', fridge: 7, room: 2, freezable: false, freezeDays: 0, aliases: ['다다기오이', '백다다기', '피클오이'] },
  { key: '피망', cat: 'veg', place: 'fridge', fridge: 14, room: 4, freezable: true, freezeDays: 60, aliases: ['파프리카', '빨간피망', '노란피망'] },
  { key: '청양고추', cat: 'veg', place: 'fridge', fridge: 14, room: 5, freezable: true, freezeDays: 60, aliases: ['청양', '청양고추다진것'] },
  { key: '풋고추', cat: 'veg', place: 'fridge', fridge: 14, room: 5, freezable: true, freezeDays: 60, aliases: ['꽈리고추', '아삭이고추'] },
  { key: '토마토', cat: 'veg', place: 'room', fridge: 14, room: 7, freezable: true, freezeDays: 60, aliases: ['완숙토마토', '대추방울토마토'] },
  { key: '방울토마토', cat: 'veg', place: 'fridge', fridge: 14, room: 5, freezable: true, freezeDays: 60, aliases: ['대추토마토'] },
  { key: '느타리버섯', cat: 'veg', place: 'fridge', fridge: 5, room: 2, freezable: true, freezeDays: 30, aliases: ['느타리', '생느타리', '버섯'] },
  { key: '팽이버섯', cat: 'veg', place: 'fridge', fridge: 14, room: 2, freezable: true, freezeDays: 30, aliases: ['팽이', '만가닥버섯'] },

  /* ---------- 고기 · 가공육 ---------- */
  { key: '떡갈비', cat: 'meat', place: 'fridge', fridge: 5, room: 1, freezable: true, freezeDays: 30, aliases: ['소떡갈비', '돼지떡갈비', '떡갈비세트'] },
  { key: '삼겹살', cat: 'meat', place: 'fridge', fridge: 3, room: 0, freezable: true, freezeDays: 30, aliases: ['돼지고기', '오겹살', '대패삼겹살'] },
  { key: '돼지목살', cat: 'meat', place: 'fridge', fridge: 3, room: 0, freezable: true, freezeDays: 30, aliases: ['목살', '돼지목살덩이'] },
  { key: '소고기', cat: 'meat', place: 'fridge', fridge: 3, room: 0, freezable: true, freezeDays: 30, aliases: ['쇠고기', '국거리', '한우', '소국거리', '차돌박이'] },
  { key: '닭가슴살', cat: 'meat', place: 'fridge', fridge: 2, room: 0, freezable: true, freezeDays: 30, aliases: ['닭고기', '안심', '닭안심'] },
  { key: '닭다리', cat: 'meat', place: 'fridge', fridge: 2, room: 0, freezable: true, freezeDays: 30, aliases: ['닭다리살', '닭봉', '닭날개', '닭다리통'] },
  { key: '베이컨', cat: 'meat', place: 'fridge', fridge: 7, room: 1, freezable: true, freezeDays: 30, aliases: ['슬라이스베이컨'] },
  { key: '햄', cat: 'meat', place: 'fridge', fridge: 10, room: 1, freezable: true, freezeDays: 30, aliases: ['슬라이스햄', '스팸', '런천미트', '캔햄'] },
  { key: '소시지', cat: 'meat', place: 'fridge', fridge: 14, room: 2, freezable: true, freezeDays: 30, aliases: ['비엔나소시지', '프랑크소시지', '핫도그소시지'] },

  /* ---------- 해산물 ---------- */
  { key: '생백조기', cat: 'sea', place: 'fridge', fridge: 2, room: 0, freezable: true, freezeDays: 30, aliases: ['백조기', '조기', '생조기', '참조기'] },
  { key: '새우', cat: 'sea', place: 'freezer', fridge: 1, room: 0, freezable: true, freezeDays: 60, aliases: ['칵테일새우', '왕새우', '흰다리새우', '냉동새우'] },
  { key: '오징어', cat: 'sea', place: 'fridge', fridge: 2, room: 0, freezable: true, freezeDays: 30, aliases: ['오징어몸통', '한치'] },
  { key: '연어', cat: 'sea', place: 'fridge', fridge: 2, room: 0, freezable: true, freezeDays: 30, aliases: ['생연어', '훈제연어', '연어필렛'] },
  { key: '참치캔', cat: 'sea', place: 'room', fridge: 365, room: 365, freezable: false, freezeDays: 0, aliases: ['참치', '동원참치', '살코기참치'] },
  { key: '바지락', cat: 'sea', place: 'fridge', fridge: 1, room: 0, freezable: true, freezeDays: 30, aliases: ['조개', '바지락살'] },

  /* ---------- 유제품 ---------- */
  { key: '우유', cat: 'dairy', place: 'fridge', fridge: 7, room: 1, freezable: false, freezeDays: 0, aliases: ['저지방 우유', '멸균우유', '흰우유', '딸기우유'] },
  { key: '요거트', cat: 'dairy', place: 'fridge', fridge: 14, room: 1, freezable: false, freezeDays: 0, aliases: ['그릭요거트', '플레인요거트', '농후발효유'] },
  { key: '치즈', cat: 'dairy', place: 'fridge', fridge: 30, room: 2, freezable: true, freezeDays: 60, aliases: ['슬라이스치즈', '체다치즈', '모짜렐라', '치즈슬라이스'] },
  { key: '버터', cat: 'dairy', place: 'fridge', fridge: 60, room: 2, freezable: true, freezeDays: 180, aliases: ['가염버터', '무염버터'] },

  /* ---------- 과일 ---------- */
  { key: '사과', cat: 'fruit', place: 'fridge', fridge: 30, room: 10, freezable: true, freezeDays: 90, aliases: ['부사사과', '홍로', '아오리'] },
  { key: '바나나', cat: 'fruit', place: 'room', fridge: 5, room: 4, freezable: true, freezeDays: 60, aliases: ['덜익은바나나', '바나나한송이'] },
  { key: '딸기', cat: 'fruit', place: 'fridge', fridge: 4, room: 1, freezable: true, freezeDays: 90, aliases: ['설향딸기', '킹스베리'] },
  { key: '포도', cat: 'fruit', place: 'fridge', fridge: 10, room: 2, freezable: true, freezeDays: 90, aliases: ['샤인머스캣', '캠벨포도', '청포도'] },
  { key: '레몬', cat: 'fruit', place: 'fridge', fridge: 21, room: 7, freezable: true, freezeDays: 90, aliases: ['생레몬', '레몬반'] },
  { key: '아보카도', cat: 'fruit', place: 'room', fridge: 7, room: 4, freezable: false, freezeDays: 0, aliases: ['아보카도반', '리치아보카도'] },

  /* ---------- 김치 · 절임 ---------- */
  { key: '김치', cat: 'kimchi', place: 'fridge', fridge: 30, room: 15, freezable: false, freezeDays: 0, aliases: ['배추김치', '포기김치', '맛김치', '썰은김치'] },
  { key: '깍두기', cat: 'kimchi', place: 'fridge', fridge: 21, room: 10, freezable: false, freezeDays: 0, aliases: ['무깍두기', '깍두기김치'] },

  /* ---------- 양념 · 소스 ---------- */
  { key: '간장', cat: 'sauce', place: 'room', fridge: 365, room: 365, freezable: false, freezeDays: 0, aliases: ['진간장', '국간장', '양조간장'] },
  { key: '고추장', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: false, freezeDays: 0, aliases: ['태양초고추장'] },
  { key: '된장', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: false, freezeDays: 0, aliases: ['된장찌개용', '시골된장', '집된장'] },
  { key: '참기름', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: false, freezeDays: 0, aliases: ['들기름', '고소한참기름'] },
  { key: '식용유', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['카놀라유', '해바라기유', '포도씨유'] },
  { key: '소금', cat: 'sauce', place: 'room', fridge: 1095, room: 1095, freezable: false, freezeDays: 0, aliases: ['꽃소금', '맛소금', '천일염'] },
  { key: '설탕', cat: 'sauce', place: 'room', fridge: 1095, room: 1095, freezable: false, freezeDays: 0, aliases: ['백설탕', '각설탕'] },
  { key: '후추', cat: 'sauce', place: 'room', fridge: 730, room: 730, freezable: false, freezeDays: 0, aliases: ['후춧가루', '통후추'] },
  { key: '마요네즈', cat: 'sauce', place: 'fridge', fridge: 60, room: 30, freezable: false, freezeDays: 0, aliases: ['마요', '고소한마요'] },
  { key: '케첩', cat: 'sauce', place: 'fridge', fridge: 90, room: 60, freezable: false, freezeDays: 0, aliases: ['토마토케첩', '케찹'] },
  { key: '올리고당', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['올리고당액', '저당올리고당'] },
  { key: '굴소스', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: false, freezeDays: 0, aliases: ['리굴굴소스', '굴소스병'] },
  { key: '식초', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['사과식초', '현미식초', '양조식초'] },
  { key: '맛술', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['미림', '요리술', '맛술용'] },
  { key: '다진마늘', cat: 'sauce', place: 'fridge', fridge: 14, room: 1, freezable: true, freezeDays: 60, aliases: ['간마늘', '마늘다짐'] },
  { key: '쌈장', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: false, freezeDays: 0, aliases: ['된장쌈장', '양념쌈장'] },
  { key: '청주', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['요리청주', '정종'] },
  { key: '고춧가루', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: true, freezeDays: 365, aliases: ['고추가루', '태양초가루'] },
  { key: '다시다', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['쇠고기다시다', '미원', '조미료'] },
  { key: '액젓', cat: 'sauce', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['멸치액젓', '까나리액젓', '국물용액젓'] },
  { key: '들깨가루', cat: 'sauce', place: 'room', fridge: 365, room: 180, freezable: false, freezeDays: 0, aliases: ['들깨'] },

  /* ---------- 밥 · 면 · 떡 · 빵 ---------- */
  { key: '부침가루', cat: 'grain', place: 'room', fridge: 180, room: 180, freezable: false, freezeDays: 0, aliases: ['튀김가루', '부침가루믹스'] },
  { key: '즉석밥', cat: 'grain', place: 'room', fridge: 180, room: 180, freezable: false, freezeDays: 0, aliases: ['밥', '공기밥', '햇반', '즉석밥용'] },
  { key: '라면', cat: 'grain', place: 'room', fridge: 180, room: 180, freezable: false, freezeDays: 0, aliases: ['봉지라면', '컵라면', '신라면'] },
  { key: '소면', cat: 'grain', place: 'room', fridge: 365, room: 365, freezable: false, freezeDays: 0, aliases: ['국수', '소면사리', '잔치국수면'] },
  { key: '중면', cat: 'grain', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['중화면', '중국면'] },
  { key: '당면', cat: 'grain', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['고구마당면', '녹두당면'] },
  { key: '파스타면', cat: 'grain', place: 'room', fridge: 540, room: 365, freezable: false, freezeDays: 0, aliases: ['스파게티면', '펜네', '링귀네', '푸실리'] },
  { key: '우동면', cat: 'grain', place: 'room', fridge: 180, room: 180, freezable: false, freezeDays: 0, aliases: ['생우동', '사누끼우동', '가락우동'] },
  { key: '메밀면', cat: 'grain', place: 'room', fridge: 180, room: 180, freezable: false, freezeDays: 0, aliases: ['메밀국수', '냉모밀면'] },
  { key: '떡', cat: 'grain', place: 'fridge', fridge: 3, room: 1, freezable: true, freezeDays: 30, aliases: ['떡국떡', '떡볶이떡', '가래떡', '쌀떡'] },
  { key: '빵', cat: 'grain', place: 'room', fridge: 14, room: 3, freezable: true, freezeDays: 30, aliases: ['식빵', '모닝빵', '베이글', '샌드위치빵'] },
  { key: '어묵', cat: 'grain', place: 'fridge', fridge: 14, room: 1, freezable: true, freezeDays: 60, aliases: ['오뎅', '사각어묵', '부산어묵', '꼬치어묵'] },
  { key: '만두', cat: 'grain', place: 'freezer', fridge: 2, room: 0, freezable: true, freezeDays: 60, aliases: ['냉동만두', '왕만두', '교자', '비비고만두'] },
  { key: '옥수수캔', cat: 'grain', place: 'room', fridge: 365, room: 365, freezable: false, freezeDays: 0, aliases: ['옥수수', '스위트콘', '옥수수통조림'] }
];

/* ---------- 내장 레시피 ----------
   main  : 꼭 필요한 주재료 (INGREDIENTS.key 와 정확히 같은 이름)
   bonus : 있으면 더 좋은 재료
   art   : 요리 그림 종류 (stew · jjigae · pancake · toast · rice · salad · soup · noodle · eggroll · tteok · stirfry) */
var RECIPES = [
  {
    id: 'dubu-egg-jjim', name: '두부계란찜', art: 'stew', time: 20, serves: 2,
    main: ['두부', '계란', '대파'], bonus: ['양파', '당근'],
    steps: [
      '두부는 1.5cm 큐브로 썰고 대파는 송송 썰어요.',
      '계란 3개에 물 1컵과 소금 한 꼬집을 넣어 곱게 풀어요.',
      '냄비에 두부와 계란물을 붓고 중불에서 가장자리부터 천천히 저어요.',
      '양파와 대파를 넣고 뚜껑을 덮어 약불에서 8분, 몽글몽글해지면 완성!'
    ]
  },
  {
    id: 'cabbage-egg-buchim', name: '양배추 계란부침', art: 'pancake', time: 15, serves: 2,
    main: ['계란', '양배추', '당근'], bonus: ['양파'],
    steps: [
      '양배추와 당근은 가늘게 채 썰어요.',
      '계란 3개에 채소, 소금 한 꼬집, 부침가루 2큰술(있으면)을 넣고 섞어요.',
      '달군 팬에 식용유를 두르고 한 국자씩 부어 약불에서 노릇하게 부쳐요.',
      '앞뒤로 노릇하게 익히면 완성!'
    ]
  },
  {
    id: 'pork-kimchi-jjigae', name: '돼지고기 김치찌개', art: 'jjigae', time: 30, serves: 2,
    main: ['삼겹살', '김치', '두부', '대파'], bonus: ['양파', '청양고추'],
    steps: [
      '삼겹살은 한입 크기로 썰고 김치는 3cm 폭으로 썰어요.',
      '냄비에 삼겹살을 올려 중불에서 노릇하게 볶아요.',
      '김치를 넣고 3분 더 볶아 감칠맛을 낸 뒤 물 2컵 반을 부어요.',
      '끓어오르면 중불에서 15분 끓이고, 두부와 대파를 넣어 3분 더 끓여요.'
    ]
  },
  {
    id: 'milk-egg-toast', name: '우유 계란토스트', art: 'toast', time: 10, serves: 1,
    main: ['빵', '계란', '우유', '버터'], bonus: ['치즈', '바나나'],
    steps: [
      '넓은 그릇에 계란 1개, 우유 3큰술, 소금 한 꼬집을 풀어요.',
      '빵을 앞뒤로 계란물에 푹 적셔요.',
      '약불로 줄인 팬에 버터를 녹이고 빵을 올려 앞뒤로 노릇하게 구워요.',
      '치즈를 넣고 반으로 접으면 완성!'
    ]
  },
  {
    id: 'zucchini-egg-jeon', name: '애호박 계란전', art: 'pancake', time: 15, serves: 2,
    main: ['애호박', '계란', '당근'], bonus: ['부침가루'],
    steps: [
      '애호박은 0.5cm 둥근 슬라이스로, 당근은 가늘게 채 썰어요.',
      '계란 2개에 당근과 소금 한 꼬집을 섞어요.',
      '애호박에 밀가루(또는 부침가루)를 얇게 묻히고 계란물을 입혀요.',
      '중약불 팬에 앞뒤로 노릇하게 부쳐요.'
    ]
  },
  {
    id: 'kimchi-fried-rice', name: '김치볶음밥', art: 'rice', time: 15, serves: 2,
    main: ['즉석밥', '김치', '대파'], bonus: ['계란', '치즈', '햄'],
    steps: [
      '대파를 송송 썰어 식용유를 두른 팬에 향이 나게 볶아요.',
      '김치를 잘게 다져 넣고 중불에서 2분 볶아요.',
      '즉석밥 2개를 넣고 주걱으로 고루 부서질 때까지 볶아요.',
      '불을 끄고 참기름을 두른 뒤 계란 프라이를 올려 완성!'
    ]
  },
  {
    id: 'tuna-mayo-rice', name: '참치 마요덮밥', art: 'rice', time: 10, serves: 1,
    main: ['즉석밥', '참치캔', '마요네즈', '김치'], bonus: ['계란', '상추'],
    steps: [
      '참치캔의 기름을 꾹 짜서 빼요.',
      '그릇에 즉석밥, 참치, 마요네즈 2큰술, 간장 반 큰술을 넣고 비벼요.',
      '잘게 썬 김치와 상추를 올리고 참깨를 뿌리면 완성!'
    ]
  },
  {
    id: 'apple-yogurt-bowl', name: '사과 요거트볼', art: 'salad', time: 10, serves: 1,
    main: ['사과', '요거트'], bonus: ['바나나', '포도'],
    steps: [
      '사과는 껍질째 깍둑썰기하고 바나나는 동그랗게 썰어요.',
      '그릇에 요거트를 넉넉히 담아요.',
      '과일을 올리고 꿀(있으면)을 살짝 뿌리면 완성!'
    ]
  },
  {
    id: 'chicken-salad', name: '닭가슴살 샐러드', art: 'salad', time: 15, serves: 1,
    main: ['닭가슴살', '상추', '토마토', '오이'], bonus: ['아보카도', '레몬'],
    steps: [
      '닭가슴살은 소금·후추로 밑간해 중불에서 앞뒤 6~7분 구워요.',
      '상추, 토마토, 오이는 먹기 좋게 썰어요.',
      '구운 닭가슴살을 한입 크기로 썰어 채소 위에 올려요.',
      '올리브유(또는 식용유) 1큰술과 레몬즙으로 드레싱을 만들어 뿌려요.'
    ]
  },
  {
    id: 'beef-doenjang-guk', name: '소고기 된장국', art: 'soup', time: 25, serves: 2,
    main: ['소고기', '된장', '무', '대파'], bonus: ['애호박', '느타리버섯'],
    steps: [
      '소고기와 무는 한입 크기로 썰어요.',
      '냄비에 소고기를 볶다가 물 3컵을 붓고 무를 넣어 10분 끓여요.',
      '된장 1큰술 반을 체에 풀어 넣고 애호박을 넣어 5분 더 끓여요.',
      '대파를 넣고 한소끔 끓이면 완성!'
    ]
  },
  {
    id: 'eomuk-guksu', name: '어묵 소면국', art: 'noodle', time: 15, serves: 2,
    main: ['어묵', '소면', '대파', '간장'], bonus: ['계란'],
    steps: [
      '어묵은 먹기 좋게 썰고 대파는 송송 썰어요.',
      '냄비에 물 3컵과 간장 2큰술을 넣고 끓어오르면 어묵을 넣어요.',
      '소면을 넣고 3분 끓인 뒤 대파와 계란을 풀어 넣어요.',
      '그릇에 담고 후추를 살짝 뿌리면 완성!'
    ]
  },
  {
    id: 'egg-roll', name: '계란말이', art: 'eggroll', time: 15, serves: 2,
    main: ['계란', '대파', '당근'], bonus: ['치즈', '햄'],
    steps: [
      '대파와 당근은 아주 잘게 다져요.',
      '계란 4개에 잘게 썬 채소와 소금 한 꼬집을 넣고 곱게 풀어요.',
      '약불로 달군 팬에 계란물을 얇게 부어 가장자리가 익으면 돌돌 말아요.',
      '한쪽으로 밀고 다시 계란물을 부어 반복한 뒤 한입 크기로 썰어요.'
    ]
  },
  {
    id: 'pork-tofu-jorim', name: '돼지고기 두부조림', art: 'jjigae', time: 30, serves: 2,
    main: ['돼지목살', '두부', '고추장', '대파'], bonus: ['양파', '마늘'],
    steps: [
      '두부는 2cm 큐브로 썰어 키친타월로 물기를 빼요.',
      '돼지목살은 한입 크기로 썰어 팬에 노릇하게 볶아요.',
      '물 1컵, 고추장 1큰술, 간장 1큰술, 설탕 반 큰술을 넣고 끓여요.',
      '두부와 대파를 넣고 국물이 졸아들 때까지 중불에서 10분 조려요.'
    ]
  },
  {
    id: 'tteokbokki', name: '떡볶이', art: 'tteok', time: 20, serves: 2,
    main: ['떡', '고추장', '어묵', '대파'], bonus: ['계란', '치즈'],
    steps: [
      '떡은 찬물에 10분 담가 말랑하게 불려요.',
      '냄비에 물 2컵 반, 고추장 2큰술, 고춧가루 1큰술, 설탕 2큰술을 풀어 끓여요.',
      '떡과 어묵을 넣고 중불에서 8분, 떡이 부풀 때까지 저어요.',
      '대파를 넣고 2분 더 끓이면 완성!'
    ]
  },
  {
    id: 'dumpling-soup', name: '만두국', art: 'soup', time: 15, serves: 2,
    main: ['만두', '대파', '계란'], bonus: ['떡', '김치'],
    steps: [
      '냄비에 물 3컵을 붓고 끓어오르면 만두를 넣어요.',
      '떡을 넣는다면 함께 넣고 중불에서 5~6분 끓여요.',
      '계란을 풀어 넣고 대파와 국간장 1큰술로 간해요.',
      '한소끔 더 끓여 만두가 떠오르면 완성!'
    ]
  },
  {
    id: 'mushroom-egg-soup', name: '느타리버섯 계란탕', art: 'soup', time: 15, serves: 2,
    main: ['느타리버섯', '계란', '대파'], bonus: ['당근', '마늘'],
    steps: [
      '느타리버섯은 손으로 찢고 대파는 송송 썰어요.',
      '냄비에 참기름 반 큰술을 두르고 버섯을 2분 볶아요.',
      '물 2컵 반을 붓고 끓어오르면 중불에서 5분 끓여요.',
      '계란을 풀어 넣고 대파와 소금으로 간하면 완성!'
    ]
  },
  {
    id: 'shrimp-fried-rice', name: '새우볶음밥', art: 'rice', time: 20, serves: 2,
    main: ['새우', '즉석밥', '계란', '당근'], bonus: ['대파', '옥수수캔'],
    steps: [
      '새우는 해동해 물기를 빼고 당근은 잘게 다져요.',
      '계란 2개를 스크램블해 따로 덜어 두어요.',
      '팬에 새우와 당근을 볶다가 즉석밥 2개를 넣고 고루 볶아요.',
      '계란을 다시 넣고 간장 1큰술로 간해 마무리해요.'
    ]
  },
  {
    id: 'potato-jeon', name: '감자 채소전', art: 'pancake', time: 20, serves: 2,
    main: ['감자', '양파', '당근'], bonus: ['애호박', '부침가루'],
    steps: [
      '감자, 양파, 당근은 곱게 채 썰어요.',
      '채소에 부침가루 3큰술과 물 3큰술을 넣어 반죽해요.',
      '달군 팬에 식용유를 넉넉히 두르고 반죽을 얇게 펴요.',
      '앞뒤로 바삭하게 부쳐 초간장에 찍어 먹어요.'
    ]
  },
  {
    id: 'cucumber-muchim', name: '오이 고추장무침', art: 'salad', time: 10, serves: 2,
    main: ['오이', '고추장', '마늘'], bonus: ['대파', '참기름'],
    steps: [
      '오이는 반 갈라 어슷썰기하고 소금에 5분 절여 물기를 빼요.',
      '고추장 1큰술, 다진 마늘 반 큰술, 식초 1큰술, 설탕 반 큰술을 섞어요.',
      '오이에 양념을 버무리고 참기름·대파를 올리면 완성!'
    ]
  },
  {
    id: 'chicken-soy-jorim', name: '닭다리 간장조림', art: 'stirfry', time: 35, serves: 2,
    main: ['닭다리', '간장', '마늘', '생강'], bonus: ['양파', '대파'],
    steps: [
      '닭다리는 칼집을 내고 끓는 물에 2분 데쳐냉어요.',
      '냄비에 간장 4큰술, 물 2컵, 설탕 1큰술, 마늘 5쪽, 생강을 넣어요.',
      '닭다리를 넣고 끓어오르면 중약불에서 20분 조려요.',
      '국물이 졸아들면 대파를 올려 마무리해요.'
    ]
  },
  {
    id: 'salmon-avocado-salad', name: '연어 아보카도 샐러드', art: 'salad', time: 15, serves: 1,
    main: ['연어', '아보카도', '레몬', '상추'], bonus: ['토마토', '오이'],
    steps: [
      '연어와 아보카도는 먹기 좋게 썰어요.',
      '상추를 그릇에 깔고 연어, 아보카도를 올려요.',
      '레몬즙 1큰술, 식용유 1큰술, 소금·후추 약간으로 드레싱을 만들어 뿌려요.',
      '토마토를 곁들이면 색감이 살아나요.'
    ]
  },
  {
    id: 'baekjogi-gui', name: '생백조기 구이', art: 'grill', time: 20, serves: 2,
    main: ['생백조기'], bonus: ['레몬', '소금', '후추'],
    steps: [
      '생백조기는 키친타월로 물기를 꼭 닦고 소금·후추로 밑간해요.',
      '팬에 식용유를 두르고 중불에서 조기를 앞뒤로 4~5분씩 노릇하게 구워요.',
      '레몬을 곁들이고 따뜻할 때 먹어요. (비린내가 나면 청주를 살짝 둘러요)'
    ]
  },
  {
    id: 'baekjogi-tang', name: '생백조기 맑은탕', art: 'soup', time: 25, serves: 2,
    main: ['생백조기', '무', '대파', '청양고추'], bonus: ['마늘', '애호박'],
    steps: [
      '조기는 아가미와 내장을 정리하고 무는 나박썰기해요.',
      '냄비에 물 3컵과 무를 넣고 8분 끓여 국물을 내요.',
      '조기와 다진 마늘 반 큰술을 넣고 중불에서 7분 끓여요.',
      '대파와 청양고추를 넣고 소금으로 간해 한소끔 끓이면 완성!'
    ]
  },
  {
    id: 'tteokgalbi-gui', name: '떡갈비 구이', art: 'galbi', time: 15, serves: 2,
    main: ['떡갈비'], bonus: ['양파', '대파', '마늘'],
    steps: [
      '떡갈비를 냉장에서 꺼내 키친타월로 겉면 물기를 닦아요.',
      '약불로 달군 팬에 떡갈비를 올려 앞뒤로 3~4분씩 익혀요.',
      '양파나 대파를 곁들여 함께 구우면 단맛이 더해져요.',
      '가운데가 충분히 익으면 불을 끄고 한입 크기로 잘라 담아요.'
    ]
  },
  {
    id: 'tteokgalbi-bokkeum', name: '떡갈비 채소볶음', art: 'stirfry', time: 20, serves: 2,
    main: ['떡갈비', '양파', '피망'], bonus: ['대파', '간장'],
    steps: [
      '떡갈비는 한입 크기로 썰고 양파·피망은 굵게 채 썰어요.',
      '팬에 기름을 살짝 두르고 양파와 피망을 2분 볶아요.',
      '떡갈비를 넣고 중불에서 5분 볶아요.',
      '간장 반 큰술로 간을 맞추고 대파를 올려 마무리해요.'
    ]
  }
];

/* ---------- 첫 실행 실제 구매 재료 (2026-12-16 이마트) ----------
   샘플(데모) 대신 실제로 산 재료만 깔끔하게 채운다.
   · 떡갈비 : 2026-12-16 구매 · 냉장 5일 → 2026-12-21까지
   · 생백조기 3마리 : 2026-12-16 구매 · 생선 냉장 2일 → 2026-12-18까지 (임박 · 냉동 전환 가능)
   가격은 아직 받지 않아 비워 둔다 (null). 나중에 카드의 수정 버튼에서 넣을 수 있다. */
var INITIAL_ITEMS = [
  { id: 'real_baekjogi',  name: '생백조기 3마리', key: '생백조기', place: 'fridge', boughtAt: '2026-12-16', expiresAt: '2026-12-18', price: null },
  { id: 'real_tteokgalbi', name: '떡갈비',        key: '떡갈비',   place: 'fridge', boughtAt: '2026-12-16', expiresAt: '2026-12-21', price: null }
];

/* ---------- 데모용 샘플 (첫 실행에는 넣지 않음 · 필요할 때만 사용) ---------- */

/* boughtAgo: 오늘로부터 며칠 전 구매, expiresIn: 오늘로부터 며칠 뒤까지 */
var SAMPLE_ITEMS = [
  { id: 'sm_tofu',     name: '두부 1모',     key: '두부',     place: 'fridge',  boughtAgo: 4,  expiresIn: 1 },
  { id: 'sm_leek',     name: '대파 2대',     key: '대파',     place: 'fridge',  boughtAgo: 5,  expiresIn: 2 },
  { id: 'sm_egg',      name: '계란 6구',     key: '계란',     place: 'fridge',  boughtAgo: 18, expiresIn: 3 },
  { id: 'sm_pork',     name: '삼겹살 300g',  key: '삼겹살',   place: 'freezer', boughtAgo: 16, expiresIn: 14 },
  { id: 'sm_cabbage',  name: '양배추 1/2통', key: '양배추',   place: 'fridge',  boughtAgo: 14, expiresIn: 7 },
  { id: 'sm_milk',     name: '우유 1L',      key: '우유',     place: 'fridge',  boughtAgo: 5,  expiresIn: 2 },
  { id: 'sm_carrot',   name: '당근 2개',     key: '당근',     place: 'fridge',  boughtAgo: 10, expiresIn: 11 },
  { id: 'sm_zucchini', name: '애호박 1개',   key: '애호박',   place: 'fridge',  boughtAgo: 4,  expiresIn: 6 },
  { id: 'sm_kimchi',   name: '김치 1통',     key: '김치',     place: 'fridge',  boughtAgo: 10, expiresIn: 20 },
  { id: 'sm_apple',    name: '사과 3개',     key: '사과',     place: 'fridge',  boughtAgo: 5,  expiresIn: 25 },
  { id: 'sm_onion',    name: '양파 3개',     key: '양파',     place: 'room',    boughtAgo: 6,  expiresIn: 24 }
];

var SAMPLE_CART = [
  { id: 'sc_flour', name: '부침가루',   qty: '1개',      checked: false },
  { id: 'sc_milk',  name: '저지방 우유', qty: '1개',      checked: false },
  { id: 'sc_water', name: '생수',       qty: '2L × 6개', checked: true }
];
