# 朱云飞 · 个人作品集网站（新版）

一个不依赖任何框架、不需要构建的静态个人网站：纯 HTML + CSS + JavaScript。
和原来的 Hugo / Docura 主题相比，这个版本专为「个人作品集」设计，打开即可看，改起来也简单。

---

## 一、先看效果

直接双击 **`index.html`**，用 Chrome / Edge 打开即可（不需要装 Hugo，也不需要联网）。

如果想用本地服务器预览（可选）：

```powershell
cd C:\Users\zyf\MyGit\Mysite
python -m http.server 8000
# 然后浏览器打开 http://localhost:8000
```

页面包含：

- 首页 Hero：朱云飞 / 作品集 / 封面图
- 精选作品 01：**UX/UI 设计作品集**（站酷链接）
- 更多作品：**探索 / 逃离**、**二十四节气 · 一窗知天下**、**马儿，马儿**
- 作品集内页选摘 4 张（点击可放大，支持 ← → 和 Esc）
- 关于我
- 手记：以访客至上的网页设计（二）（三）（四）
- 联系：邮箱 + 站酷主页

支持**深色 / 浅色**两套配色（右上角太阳/月亮按钮切换，会记住选择）、手机端自适应。
默认是深色主题；想默认浅色，改 `assets/css/style.css` 里第一个配色方案即可（见下文）。

---

## 二、文件结构

```
Mysite/
├─ index.html                  ← 网站首页，所有文字都在这里改
├─ 404.html                    ← 404 页面
├─ CNAME                       ← 自定义域名：www.zhuyunfei.com（不要删）
├─ .nojekyll                   ← 告诉 GitHub Pages 不要用 Jekyll 处理
├─ robots.txt
├─ sitemap.xml
├─ site.webmanifest            ← 安卓/浏览器安装图标信息
├─ sw.js                       ← 清理旧 Docura 站遗留的 Service Worker / 缓存
├─ README.md                   ← 本文件
└─ assets/
   ├─ css/style.css            ← 全部样式（配色、字体、布局、动画）
   ├─ js/main.js               ← 交互：主题切换、滚动动画、灯箱
   └─ img/
      ├─ uxui-portfolio-cover.webp   1280×720  封面 / 精选作品大图
      ├─ work-escape.webp            560×414   《探索 / 逃离》
      ├─ work-solar.webp             1200×900  《二十四节气 · 一窗知天下》
      ├─ work-horse.webp             1200×900  《马儿，马儿》
      ├─ spread-survey.webp          1280×720  内页选摘 01
      ├─ spread-outcome.webp         1280×720  内页选摘 02
      ├─ spread-innoday.webp         1280×720  内页选摘 03
      ├─ spread-screens.webp         1280×720  内页选摘 04
      ├─ avatar.jpg                  160×160   站酷头像
      ├─ og-cover.jpg                1200×630  分享到微信/社交平台的预览图
      ├─ favicon-32.png / icon-192.png / icon-512.png / apple-touch-icon.png
      └─ noise.png                  纸张颗粒纹理
```

所有图片都已压缩成 WebP（整站约 0.65MB），字体使用系统字体（Noto Serif SC / Noto Sans SC 优先，没有时回退到宋体 / 微软雅黑），**不依赖任何外部 CDN、字体或统计脚本**。

---

## 三、怎么改内容

### 1. 改文字

用记事本 / VS Code 打开 `index.html`，搜索你要改的字直接改即可，例如：

- Hero 标语：`做有用，也好看的设计。`
- 精选作品标题与描述：`UX/UI 设计作品集`
- 关于我：`你好，我是朱云飞。`
- 联系邮箱：`zhuyunfei1994@live.com`（在 `href="mailto:..."` 和显示文字两处）
- 作品卡片：搜索 `work-card`，一共三张，复制/修改即可

改完保存，刷新浏览器就能看到。

### 2. 换图片

用同名文件覆盖 `assets/img/` 里对应的图片即可（建议仍然用 WebP，质量 80 左右）。
如果换了别的比例，可以顺手把 `index.html` 中对应 `<img>` 的 `width` / `height` 改成新图的像素尺寸（只是为了让加载时不抖动，不改也能显示）。

### 3. 加一个新作品

在 `index.html` 的 `<div class="works-grid">` 里，复制一整段 `<article class="work-card"> ... </article>`，改其中的：

- `href` → 站酷作品链接
- 图片路径、`alt` 文字
- `.work-year` 年份
- `.work-kicker` 分类
- `.work-title` 标题
- `.work-desc` 一句话说明

如果要换大图 / 精选作品，改 `.featured` 那一段即可。

### 4. 改配色

打开 `assets/css/style.css`，最前面有 `html[data-theme="dark"]` 和 `html[data-theme="light"]` 两组颜色变量：

```css
--bg: 背景色
--text: 正文色
--accent: 强调色（现在深色下是 #ff6a2b 橙色，浅色下是 #b2380b）
```

改这里的颜色值就能整站变色。默认主题在 `index.html` 的 `<html lang="zh-CN" data-theme="dark">`，把 `dark` 改成 `light` 即默认浅色。

### 5. 改统计数字

首页「站酷浏览 35.9 万 / 站酷推荐 6,646 / 收录页面 55 页」在 `index.html` 搜索 `stats` 修改。
这些数字是我在 2026-12-26 从站酷页面读取的，以后会变，可以按需更新。

---

## 四、发布到 GitHub Pages

### 哪个仓库在生效？

- **线上仓库**：`https://github.com/hakunamatatatata/zyf-site`（原名 `hakunamatatatata.github.io`，2026-12-26 改名；分支 `main`，根目录的 CNAME 是 `www.zhuyunfei.com`）
- 原来的 `zyf_site` 已改名为 `site-beifen`，仅作为早期静态成品备份。

原仓库里只有 Hugo 生成的成品 HTML，没有 Hugo 源码 / 主题 / Markdown 内容。这次改为纯静态的新版，不再使用 Hugo 和 Docura。原来 `/docs/...` 等模板占位页面已清理。

### 发布前

1. 先在 GitHub 上**备份旧仓库**（比如建一个 `old-site` 分支或者下载 ZIP）；
2. 确认当前 `CNAME` 文件内容是 `www.zhuyunfei.com`（本文件夹里的已经是正确内容，不要删掉）。

### 方式 A：GitHub 网页上传（不用装 Git）

1. 打开 `hakunamatatatata/zyf-site` 仓库 → 先把旧文件移除（或在分支里保留旧备份）；
2. 点击 **Add file → Upload files**，把 `Mysite` 文件夹里的**全部内容**拖进去（包含 `assets` 文件夹、`index.html`、`CNAME`、`.nojekyll` 等）；
3. Commit changes，等 1–2 分钟，打开 `https://www.zhuyunfei.com/` 强制刷新（Ctrl + F5）。

> 注意：要上传的是 `Mysite` 文件夹里的内容，而不是再多套一层 `Mysite/` 文件夹。

### 方式 B：用 Git 命令

本机目前没有装 Git（`git` 不可用）。装好 Git for Windows 后：

```powershell
cd C:\Users\zyf\MyGit
git clone https://github.com/hakunamatatatata/zyf-site.git site-live
# 用新站文件替换 site-live 里的旧文件（保留 site-live\.git）
# 然后把 Mysite 下的所有文件复制进 site-live 根目录后：
cd site-live
git add -A
git commit -m "Redesign personal portfolio site"
git push origin main
```

`CNAME`、DNS 解析（`www` → `hakunamatatatata.github.io`，裸域 A 记录指向 GitHub Pages）都不用动。

---

## 五、内容来源说明（请过目）

为了不让新站是空壳，我用了**你公开的站酷账号「哈库纳玛塔塔」**上的内容：

| 内容 | 来源 |
| --- | --- |
| UX/UI 设计作品集（封面、55 页中的 4 页选摘、35.9 万浏览 / 6,646 推荐 / 55 页） | https://www.zcool.com.cn/work/ZNTk3NDY2NjA=.html |
| 探索 / 逃离 | https://www.zcool.com.cn/work/ZMjI5OTUxMDA=.html |
| 二十四节气 · 一窗知天下 | https://www.zcool.com.cn/work/ZMjMyMjU1Njg=.html |
| 马儿，马儿 | https://www.zcool.com.cn/work/ZNzA0NzE2NA==.html |
| 手记三篇 | https://www.zcool.com.cn/article/ZMzg5OTg4.html 等 |
| 邮箱 `zhuyunfei1994@live.com`、坐标深圳、方向 / 领域描述 | 来自你 2022 年作品集内页与站酷个人资料 |
| 头像（龙猫简笔画） | 你的站酷头像 |
| 「你好！欢迎阅读我的作品集！互相交流学习，一起提升！」 | 你在站酷作品里的原话 |

**需要你确认 / 可以随时改的：**

- 邮箱是否还是 `zhuyunfei1994@live.com`？
- 现在是否还在深圳、方向是否还是「UX/UI · 交互设计」？这些是 2022 年站酷资料里的表述。
- 作品集里出现了华为、OPPO 等项目页面（站酷上已公开的脱敏版本）。如果不想在新站继续展示这些内页，可以只保留封面、或把内页选摘换成别的页面。
- Hero 标语「做有用，也好看的设计。在体验与视觉之间，把复杂变简单。」是我写的文案，你可以换成自己的话。

---

## 六、已经验证过的

- 桌面宽度（约 1967px）与手机宽度（400px）均无横向溢出
- 深色 / 浅色主题切换正常，刷新后会记住
- 图片灯箱：点击打开、上一张 / 下一张、Esc 关闭正常
- 导航高亮、滚动进度条、滚动渐显动画正常
- 所有本地图片 / JS / CSS 引用存在，图片宽高与 HTML 中声明一致

如要改文案或换图，直接改 `index.html` 即可。需要我继续调设计或部署，再说一声。
