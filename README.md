# 大中华区顶奢与五星级酒店交互分布图鉴

基于 **Vite + Tailwind CSS v4** 构建的纯静态交互式地图与酒店检索项目，零外部 CDN 依赖，自带亮/暗色主题切换，支持国内与海外高速直连访问。

## 数据概览（核校至 2026 年 12 月）

- **总收录**：**434 家**核校物业（含 **384 家**在营物业 + **50 家** 2026 年底及 2027 年即将开业五星与奢华旗舰项目），覆盖中国大陆 31 省市自治区及港澳台共 **34 个省级行政区 / 84 个城市与目的地**（含 **173 家**度假型酒店与国内标杆滑雪、温泉私汤旗舰）
- **7 大阵营**：万豪国际、希尔顿、洲际集团、雅高集团、凯悦集团、独立国际顶奢（安缦/文华东方/四季/瑰丽/嘉佩乐/半岛/居舍等）、本土顶奢/隐奢（J酒店/URC璞系列/柏联/涵碧楼/安麓/松赞/裸心/诺金/钓鱼台美高梅等）
- **交互能力**：
  - 交互式 Albers 等面积中国 SVG 地图（滚轮缩放、拖拽平移、区域一键聚焦、城市气泡/单店点位切换、悬停封面预览、虚线天蓝环标识即将开业点位、点击省市联动筛选）
  - 多维组合筛选（**开业状态筛选**：`全部物业` / `仅看在营` / `即将开业（2026年底–2027）`、**度假定位筛选**：`全部类型` / `仅看度假酒店` / `目的地度假` / `城市微度假` / `城市地标`、**7 大特色主题交集多选**：`温泉私汤` / `滑雪冰雪` / `海滨海岛` / `山林隐世` / `湖景水乡` / `亲子乐园` / `历史文保`（多选同时满足，实时联动交集计数）、`仅看顶奢 ★`、7 大阵营、66 个品牌[含 28 个大中华区在营全量品牌口径标注]、地区、新开/翻新、基础房面积滑块 `≥50㎡` 等、多词空格搜索）
  - 地图视图 / 卡片网格 / 可排序对比表格三视图切换 + 酒店完整档案弹窗（含多图相册轮播、缩略图条、键盘/滑动切图、全屏灯箱与筹开预告提示） + 浅色/深色主题切换
  - 全量本地轻量 WebP 封面与多图集静态托管（在营实景 + 筹开效果图），零外部图床依赖，国内外直连秒开

## 目录结构

```text
greater-china-luxury-hotels/
├── index.html                      # 页面入口、零闪烁主题初始化与全屏灯箱
├── package.json
├── vite.config.js                  # base: './' 兼容根域名与子路径托管
├── .github/workflows/deploy.yml    # GitHub Pages 自动构建发布工作流
├── public/
│   └── images/hotels/              # 434 家酒店本地压缩 WebP 实景/效果图封面与多图集
├── scripts/
│   ├── validate-data.mjs           # 数据完整性、筹开字段、图片资源与全量品牌一致性校验
│   └── fetch-hotel-images.py       # 酒店实景图/效果图检索、质检去重与 WebP 压缩脚本
└── src/
    ├── main.js                     # 核心筛选、渲染、图集灯箱与地图交互引擎
    ├── styles/main.css             # Tailwind v4 + 完整亮/暗色主题变量
    ├── lib/
    │   ├── projection.js           # 中国地图 Albers 投影计算
    │   └── theme.js                # 明暗主题切换与持久化
    └── data/
        ├── hotels.json             # 434 家酒店独立数据文件（384 在营 + 50 即将开业）
        ├── hotel-images.json       # 每家酒店封面与多图集索引清单
        ├── metadata.js             # 阵营配色、档次与品牌全量/精选口径
        └── provinces.json          # 34 省级行政区 SVG 轮廓几何
```

## 本地开发与校验

需要 Node.js 20+：

```bash
npm install
npm run dev        # 启动本地开发预览
npm run validate   # 校验 hotels.json 字段、坐标、本地图片资源与全量品牌计数
npm run build      # 校验数据并编译输出纯静态 dist/ 目录
npm run preview    # 本地预览编译后的 dist/ 产物
```

## 维护酒店数据

直接编辑 [`src/data/hotels.json`](src/data/hotels.json)，每条记录包含标准字段（`id`, `name`, `en`, `group`, `brand`, `tier`, `region`, `province`, `city`, `district`, `lon`, `lat`, `openYear`, `renoYear`, `baseArea`, `maxArea`, `rooms`, `highlights`, `stayType`, `themes`）；即将开业项目额外包含 `status: "upcoming"` 与 `expectedOpen`（如 `"2027年春季"`、`"2026年底"`）。新增或更新酒店图片可运行 `python3 scripts/fetch-hotel-images.py --ids <id>` 或手动替换 `public/images/hotels/<id>/` 下 WebP 文件并更新 [`src/data/hotel-images.json`](src/data/hotel-images.json)。修改完成后运行 `npm run validate` 即可自动检查重名、经纬度越界、省份拼写、筹开字段、度假定位与特色主题枚举、图片完整性与全量品牌计数一致性。

## 发布部署指南

### 1. GitHub Pages（已配好自动发布）
1. 在 GitHub 新建仓库并推送本项目代码到 `main` 分支：
   ```bash
   git remote add origin https://github.com/<你的用户名>/<仓库名>.git
   git push -u origin main
   ```
2. 进入仓库 **Settings → Pages → Build and deployment → Source**，选择 **GitHub Actions**。
3. 推送后工作流 `.github/workflows/deploy.yml` 会自动执行校验、打包并发布至 `https://<你的用户名>.github.io/<仓库名>/`。

### 2. Cloudflare Pages（推荐，免费不限流量）
- **方式 A（连接 GitHub）**：在 Cloudflare Pages 选择你的仓库，Build command 填 `npm run build`，Build output directory 填 `dist`。
- **方式 B（免 Git 拖拽）**：本地运行 `npm run build` 后，直接把生成的 `dist/` 文件夹拖到 Cloudflare Pages 控制台上传即可上线。

### 3. Vercel / Netlify
直接导入 GitHub 仓库即可自动识别 Vite（构建命令 `npm run build`，输出目录 `dist`）。

### 4. 自有服务器（Nginx） / 阿里云 OSS / 腾讯云 COS
本地运行 `npm run build` 后，将 `dist/` 目录下所有文件上传至静态网站托管桶或 Nginx 站点根目录即可（零后端依赖、零外部 CDN 请求）。
