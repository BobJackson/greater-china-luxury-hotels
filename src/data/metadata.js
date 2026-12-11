export const GROUPS = {
  marriott:     { id: 'marriott',     name: '万豪国际',      short: '万豪',     en: 'Marriott International',          color: 'var(--chart-1)' },
  hilton:       { id: 'hilton',       name: '希尔顿',        short: '希尔顿',   en: 'Hilton Worldwide',                color: 'var(--chart-2)' },
  ihg:          { id: 'ihg',          name: '洲际集团',      short: '洲际',     en: 'IHG Hotels & Resorts',            color: 'var(--chart-3)' },
  accor:        { id: 'accor',        name: '雅高集团',      short: '雅高',     en: 'Accor',                           color: 'var(--chart-4)' },
  hyatt:        { id: 'hyatt',        name: '凯悦集团',      short: '凯悦',     en: 'Hyatt Hotels',                    color: 'var(--chart-5)' },
  indep_intl:   { id: 'indep_intl',   name: '独立国际顶奢',  short: '独立顶奢', en: 'Independent Global Ultra-Luxury', color: 'var(--chart-6)' },
  domestic_lux: { id: 'domestic_lux', name: '本土顶奢/隐奢', short: '本土顶奢', en: 'Chinese Luxury & Sanctuary',      color: 'var(--chart-7)' },
};

export const TIER_META = {
  ultra:   { label: '顶奢',        groupKey: 'luxury',  rank: 1 },
  luxury:  { label: '奢华·超五星', groupKey: 'luxury',  rank: 2 },
  premium: { label: '标准国际五星', groupKey: 'premium', rank: 3 },
};

export const REGION_LABELS = {
  mainland: '中国大陆',
  hk: '中国香港',
  macau: '中国澳门',
  taiwan: '中国台湾',
};

export const STAY_TYPES = {
  resort:       { id: 'resort',       label: '目的地度假', short: '度假',   desc: '远离都市核心的纯正温泉、滑雪、海滨海岛与山林隐世度假村' },
  urban_resort: { id: 'urban_resort', label: '城市微度假', short: '微度假', desc: '坐落于大都市山水、海湾、乐园或古宅秘境的度假型酒店' },
  urban:        { id: 'urban',        label: '城市地标',   short: '城市',   desc: '核心商圈、金融中心与摩天云端商务奢华地标' },
};

export const THEMES = {
  hotspring: {
    id: 'hotspring',
    label: '温泉私汤',
    short: '温泉私汤',
    color: 'var(--theme-hotspring)',
    desc: '天然温泉、火山矿泉、客房私汤或雪地户外热泉',
    keywords: '温泉 私汤 泡汤 汤泉 热泉 美人汤 白磺泉 氡温泉',
  },
  ski: {
    id: 'ski',
    label: '滑雪冰雪',
    short: '滑雪冰雪',
    color: 'var(--theme-ski)',
    desc: '滑进滑出雪场、顶级粉雪胜地、室内大型滑雪场或冰雪主题度假',
    keywords: '滑雪 雪场 粉雪 滑进滑出 冰雪 雪道',
  },
  beach: {
    id: 'beach',
    label: '海滨海岛',
    short: '海滨海岛',
    color: 'var(--theme-beach)',
    desc: '私属白沙滩、热带海湾、海岛秘境或一线海景度假',
    keywords: '海滨 海岛 海滩 沙滩 海湾 椰林 悬崖海景',
  },
  mountain: {
    id: 'mountain',
    label: '山林隐世',
    short: '山林隐世',
    color: 'var(--theme-mountain)',
    desc: '雪山峡谷、竹海茶园、高山高原或静谧山野秘境',
    keywords: '山林 隐世 山居 雪山 竹海 茶园 峡谷 高原 秘境',
  },
  lake: {
    id: 'lake',
    label: '湖景水乡',
    short: '湖景水乡',
    color: 'var(--theme-lake)',
    desc: '名湖半岛、国家湿地、江南水乡古镇或山水园林',
    keywords: '湖景 水乡 湿地 古镇 园林 湖畔 运河',
  },
  family: {
    id: 'family',
    label: '亲子乐园',
    short: '亲子乐园',
    color: 'var(--theme-family)',
    desc: '主题乐园、水世界、儿童俱乐部或高口碑家庭亲子度假',
    keywords: '亲子 家庭 乐园 儿童 水乐园 海洋乐园 环球影城',
  },
  heritage: {
    id: 'heritage',
    label: '历史文保',
    short: '历史文保',
    color: 'var(--theme-heritage)',
    desc: '百年文保建筑、明清古宅、历史洋房、四合院或遗址修缮',
    keywords: '历史 文保 古建 古宅 洋房 四合院 石库门 古城 遗址 百年',
  },
};

export const FOCUS_PRESETS = {
  all:    { label: '全国全景',     vb: { x: 40,  y: 20,  w: 910, h: 730 } },
  jjj:    { label: '京津冀',       vb: { x: 585, y: 245, w: 175, h: 140 } },
  yrd:    { label: '长三角',       vb: { x: 668, y: 392, w: 155, h: 124 } },
  gba:    { label: '粤港澳大湾区', vb: { x: 604, y: 585, w: 112, h: 90 } },
  sw:     { label: '成渝西南',     vb: { x: 392, y: 425, w: 210, h: 200 } },
  hainan: { label: '海南度假',     vb: { x: 548, y: 660, w: 105, h: 84 } },
  taiwan: { label: '台湾地区',     vb: { x: 720, y: 540, w: 118, h: 96 } },
};

// Explicit brand coverage transparency (audited Dec 2026):
// 'full' = 100% Greater China open properties (+ tracked late-2026/2027 upcoming flagships)
// 'curated' = representative flagship selection
export const BRAND_SCOPE = {
  // --- 独立国际顶奢 ---
  '安缦':               { type: 'full',    marketTotal: '3家',      note: '大中华区在营全量收录（上海养云、杭州法云、丽江大研共 3 家；北京颐和安缦已于 2025 年 12 月底摘牌更名“北京颐和宾馆”）' },
  '文华东方':           { type: 'full',    marketTotal: '10家',     note: '隶属香港怡和集团，大中华区在营全量收录 10 家（港京沪广深澳台三亚）；同步追踪 2027 筹开杭州恒隆、苏州金鸡湖 2 家重磅新作' },
  '四季':               { type: 'full',    marketTotal: '11家',     note: '独立国际顶奢集团，大中华区在营全量收录 11 家（港澳京津杭广深苏连）；同步追踪 2027 筹开上海尚贤坊回归旗舰与台北 101 对面首店' },
  '瑰丽':               { type: 'full',    marketTotal: '4家',      note: '隶属香港周大福/新世界集团，大中华区在营全量收录 4 家（港京广三亚）；同步追踪 2027Q4 筹开杭州 K11 瑰丽' },
  '嘉佩乐':             { type: 'full',    marketTotal: '4家',      note: '隶属新加坡邦典置地，大中华区在营全量收录 4 家（沪琼台澳）；同步追踪 2026 年底即将启幕的南京钟岚里嘉佩乐' },
  '半岛':               { type: 'full',    marketTotal: '3家',      note: '隶属香港上海大酒店集团（嘉道理家族），大中华区在营全量收录（香港、上海、北京王府共 3 家）' },
  '居舍系列':           { type: 'full',    marketTotal: '3家',      note: '隶属英国太古集团，大中华区在营全量收录 3 家（香港奕居、上海居舍、成都博舍；北京瑜舍已于 2024.06 停业）；同步追踪 2027 下半年筹开深圳居舍' },
  '卓美亚':             { type: 'full',    marketTotal: '2家',      note: '隶属迪拜控股集团，大中华区在营全量收录（南京卓美亚、广州卓美亚共 2 家）' },
  '虹夕诺雅':           { type: 'full',    marketTotal: '1家',      note: '日本星野集团顶奢旗舰，大中华区在营全量收录（台湾台中虹夕诺雅 谷关 1 家）' },
  '独立奢华地标':       { type: 'curated', marketTotal: '代表精选', note: '收录澳门路氹摩珀斯/永利皇宫/卡尔拉格斐/范思哲宫殿、松花湖西武王子、广州从化都喜泰丽、台北北投丽禧与日胜生加贺屋等 8 家独立/海外精品奢华旗舰，并追踪 2027 筹开上海外滩丽世（LUX*）与三亚清水湾安纳塔拉' },
  // --- 本土顶奢 / 隐奢 ---
  'J酒店(锦江)':        { type: 'full',    marketTotal: '1家',      note: '隶属锦江国际集团（锦江丽笙运营），大中华区在营全量收录（上海中心 J 酒店 1 家，傲踞中国第一高楼 86–98 层）' },
  'URC璞系列':          { type: 'full',    marketTotal: '2家',      note: '中国本土都会桃源顶奢先驱，大中华区在营全量收录（2026 焕新重开的上海璞丽、北京璞瑄共 2 家）' },
  '柏联':               { type: 'full',    marketTotal: '5家',      note: '创立近 30 年的新中式温泉茶园顶奢，全国在营全量收录（昆明阳宗海、重庆北碚、腾冲和顺、普洱景迈山、黄果树共 5 家）' },
  '涵碧楼':             { type: 'full',    marketTotal: '3家',      note: '隶属台湾乡林集团，大中华区在营全量收录（日月潭涵碧楼、青岛涵碧楼、南京涵碧楼共 3 家）' },
  '安麓':               { type: 'full',    marketTotal: '5家',      note: '由首旅与吉合睦联合打造的中式隐奢品牌，大中华区在营全量收录 5 家（上海朱家角、绍兴兰亭、成都官塘、2025 珠海东澳岛、2026.09 溧阳深溪岕；原千岛湖安麓已于 2023.11 更名千岛湖安岚）；同步追踪 2027 筹开莫干山、象山游仙寨安麓' },
  '松赞':               { type: 'curated', marketTotal: '约16家',   note: '滇藏线世界级山居隐奢酒店集群，本库精选拉萨林卡、香格里拉林卡、丽江林卡、波密林卡及南迦巴瓦山居 5 家核心代表' },
  '裸心':               { type: 'full',    marketTotal: '5家',      note: '自然疗愈高端度假先驱，大中华区在营旗舰度假村全量收录 5 家（莫干山裸心谷、莫干山裸心堡、苏州裸心泊、南京裸心岭及 2025.12 启幕的广东惠州博罗裸心酒店；郑州裸心园已关闭，轻度假子品牌裸心隐乡及游艇裸心帆不单列）' },
  '诺金':               { type: 'full',    marketTotal: '3家',      note: '首旅集团旗下民族奢华旗舰品牌，大中华区在营全量收录 3 家（北京诺金酒店、北京饭店诺金、北京环球度假区诺金度假酒店）' },
  '钓鱼台美高梅':       { type: 'curated', marketTotal: '筹开新秀', note: '钓鱼台国宾馆与美高梅集团合资奢华阵营，追踪 2026 年底中国首店深圳美高梅美幻与 2027 上海云际尚浦美高梅美幻 2 座筹开旗舰' },
  '本土隐奢新秀':       { type: 'curated', marketTotal: '代表精选', note: '精选收录具备国际顶奢硬件水准的本土原创隐奢与温泉庄园代表（含宁海安岚、广州从都国际庄园、西安华清御汤酒店及 2027 筹开珠海外伶仃岛昌盛臻诺丹度假酒店）' },
  // --- 五大国际集团全量与精选 ---
  '宝格丽':             { type: 'full',    marketTotal: '2家',      note: '大中华区在营全量收录（北京、上海共 2 家）' },
  '丽思卡尔顿隐世':     { type: 'full',    marketTotal: '1家',      note: '大中华区在营全量收录（日赛谷 1 家）' },
  '瑞吉':               { type: 'full',    marketTotal: '14家',     note: '大中华区在营全量收录 14 家（含 2025 深圳前海、2024 上海外滩）；同步追踪 2027 筹开上海金桥瑞吉' },
  '艾迪逊':             { type: 'full',    marketTotal: '3家',      note: '大中华区在营全量收录 3 家（上海、三亚、2026 大理）；同步追踪 2027 筹开上海浦西艾迪逊' },
  '豪华精选(翡世之选)': { type: 'full',    marketTotal: '6家',      note: '大中华区现存在营全量收录（共 6 家，2026 年 11 月万豪中文更名为翡世之选）' },
  '华尔道夫':           { type: 'full',    marketTotal: '5家',      note: '大中华区在营全量收录 5 家（上海双店、北京、成都、厦门）；同步追踪 2027 筹开浙江首店杭州华尔道夫' },
  '六善':               { type: 'full',    marketTotal: '1家',      note: '大中华区在营全量收录（青城山六善 1 家）' },
  '丽晶':               { type: 'full',    marketTotal: '6家',      note: '大中华区在营全量收录 6 家（港沪双店京渝台）；同步追踪 2027 春季筹开海南首店三亚海棠湾丽晶' },
  '金普顿':             { type: 'full',    marketTotal: '6家',      note: '大中华区在营全量收录 6 家（含 2026 上海九棵树、2025 港琼等）；同步追踪 2027 筹开南京河西金普顿（全球最高）' },
  '莱佛士':             { type: 'full',    marketTotal: '3家',      note: '大中华区在营全量收录 3 家（澳门银河、深圳鹏瑞、海南清水湾；上海和平饭店亦官宣将于 2027 年焕新升级为莱佛士）' },
  '索菲特传奇':         { type: 'full',    marketTotal: '1家',      note: '大中华区在营全量收录（西安索菲特传奇 1 家）' },
  '柏悦':               { type: 'full',    marketTotal: '10家',     note: '大中华区在营全量收录 10 家（含 2024 长沙柏悦等）；同步追踪 2027 年中筹开台湾首店台北柏悦' },
  '阿丽拉':             { type: 'full',    marketTotal: '3家',      note: '大中华区在营全量收录（上海、乌镇、2025 珠海东澳岛共 3 家）' },
  '安达仕':             { type: 'full',    marketTotal: '6家',      note: '大中华区在营全量收录 6 家（含 2026 上海徐家汇中心）；同步追踪 2027 筹开台北安达仕与香港中环安达仕' },
  '桐森(汤普森)':       { type: 'full',    marketTotal: '1家',      note: '大中华区在营全量收录（2025 上海世博桐森，亚太首店）' },
  '洲际':               { type: 'curated', marketTotal: '约68家',   note: '大中华区在营约 68 家，本库收录 42 家在营旗舰（含 2024 崇礼洲际及沪京深台全量，已剔除 2026.04 撤牌千岛湖洲际），并追踪 2027 筹开浦东机场、苏州湾太湖、安吉、广州科学城、乌鲁木齐、喀什、黄果树 7 家重磅新作' },
  'JW万豪':             { type: 'curated', marketTotal: '约24家',   note: '大中华区在营约 24 家，本库收录 14 家在营旗舰（含 2026.11 北京东直门），并追踪 2027 筹开北疆旗舰赛里木湖 JW 万豪' },
  '索菲特':             { type: 'curated', marketTotal: '约24家',   note: '大中华区在营约 24 家，本库收录 11 家在营旗舰（含 2026 安吉、常州高新及上海在营 2 家），并追踪 2027 年底上海鑫广索菲特小雅·鹿鸣' },
  '丽思卡尔顿':         { type: 'full',    marketTotal: '17家',     note: '大中华区在营全量收录 17 家（含 2026 武汉、2025 苏州及沪京广深成宁西津哈琼港澳）；同步追踪 2027 筹开北京北辰、宁波中心、深圳太子湾 3 座云端新地标' },
  '康莱德':             { type: 'full',    marketTotal: '16家',     note: '大中华区在营全量收录 16 家（含 2025 底/2026 初启幕的阿勒泰禾木及沪京广深杭厦渝津沈连桐庐九寨乌鲁木齐港澳）；同步追踪 2027 筹开三亚海棠湾康莱德（原阳光壹酒店换牌回归）、苏州狮山与南京江北 3 家旗舰' },
  '希尔顿西嘉':         { type: 'curated', marketTotal: '大中华区首店', note: '希尔顿旗下高端会奖与康体生活方式品牌 Signia by Hilton，追踪 2026 年底大中华区首秀——台南希尔顿西嘉酒店' },
  'W酒店':              { type: 'full',    marketTotal: '10家',     note: '大中华区在营全量收录 10 家（上海外滩、西安、成都、厦门、长沙、广州、苏州、香港、澳门新濠影汇、台北）' },
  '君悦':               { type: 'full',    marketTotal: '17家',     note: '大中华区在营全量收录 17 家（北上广深、杭蓉西肥沈连昆长、三亚海棠湾、万宁神州半岛及港澳台；注：上海外滩茂悦属独立 Hyatt 品牌，呼和浩特君悦筹开预计 2027Q2）' },
  '费尔蒙':             { type: 'full',    marketTotal: '7家',      note: '大中华区在营全量收录 7 家（上海和平饭店、北京华彬、阳澄湖、成都棕榈泉、武汉泛海、三亚海棠湾熹棠、2025 厦门航空；已剔除 2024.05 摘牌的南京金奥费尔蒙）；同步追踪 2026.12 大连宾馆费尔蒙与 2027 上半年杭州西湖花港费尔蒙' },
  '悦榕庄':             { type: 'full',    marketTotal: '19家',     note: '大中华区在营全量收录 19 家（含 2026.09 广州九龙湖、2026 峨眉山、2025 珠海凤凰湾、2024 苏州狮山/阳澄湖双店与东莞及仁安、丽江、三亚、西溪、澳门、上海外滩、天津、腾冲、阳朔、黄山、九寨沟、安吉、南京园博园；已剔除 2026.06 撤牌的重庆北碚悦榕庄）；同步追踪 2027 初筹开仙居悦榕庄' },
  '洲至奢选':           { type: 'curated', marketTotal: '约10家',   note: '覆盖 7 家代表在营门店（含上海双店、香港双店、2026 重庆 TFT、广州香岚、杭州华夏之心）' },
  '凯悦臻选':           { type: 'curated', marketTotal: '约9家',    note: '覆盖 4 家代表在营门店，并追踪 2027 筹开上海天安千树与武汉风貌东湖 2 座地标凯悦臻选' },
  'SLH合作奢华':        { type: 'curated', marketTotal: '代表精选', note: '收录北京怡亨、上海素凯泰等希尔顿×SLH深度合作顶奢/奢华代表物业' },
};

export function getBrandScope(brand) {
  return (
    BRAND_SCOPE[brand] || {
      type: 'curated',
      marketTotal: '体量较大',
      note: '该标准国际五星品牌在大中华区门店体量庞大，本库按各省市代表旗舰及近年新开/翻新标杆精选收录',
    }
  );
}
