# 作品集统计服务

网站由 GitHub Pages 托管，数据通过 Supabase Postgres 的两个 RPC 存取。统计表位于未公开的 private schema，启用行级安全并撤销浏览器角色的直接读写权限。请使用单独的 Supabase 项目。查看密钥只用于阅读，不能用于修改数据库配置。

## 启用云端统计

1. 在 Supabase 项目开启 Data API，只需暴露 public，保持 private 未公开。建议先启用 Cron 扩展。运行 [schema.sql](schema.sql)，它会拒绝覆盖同名的非本站表或函数。开启 Cron 后可重跑脚本以创建清理任务。
2. 本地运行 `node backend/setup.mjs`。将终端输出的 SQL 在同一项目执行。SQL 仅含摘要。将脚本生成的查看密钥文件妥善保存在站外，避免提交、外发或放入网站目录。再次执行这一步会在应用新摘要时使旧密钥失效。
3. 在 [analytics-config.js](../assets/js/analytics-config.js) 的 project 对象中填入项目 URL（https://项目标识.supabase.co，末尾无斜线）和 sb_publishable_ 开头的公开密钥。不要填写 secret、service_role、数据库密码或站长查看密钥。
4. 发布后打开首页，访问 /tongji/，确认访客不能直接读取，站长解锁后能看到事件。若需暂停采集，将 project 两个值清空后重新发布。
5. 默认开启统计，识别 DNT 和 GPC。访客可以在页脚「访问统计」关闭，删除本机统计标识。请结合实际受众确认隐私告知和同意方式。

## 数据口径

- page_view 记录首页打开，刷新另计。visitor 是本地随机标识，最长使用 90 天。session 按 30 分钟不活动切分。设备按首次窗口宽度划分，手机小于 768 像素，平板为 768 至 1023 像素。
- section_view 要求板块在窗口露出约四分之一并持续 1 秒。scroll_depth 按可滚动距离记录 25%、50%、75%、100%。engagement 每分钟和离开时记录前台累计可见秒数。计算平均值时每页只取最大值。
- work_click、preview_view、note_click 分别对应站酷作品链接、放大及翻页、手记链接。profile_click、nav_click、theme_change 分别对应站酷主页、站内导航、主题切换。
- email_click 仅代表点击邮箱。联系意向按有浏览的访客去重，漏斗则要求同一会话按顺序抵达各步。趋势按北京时间、按接收时间划分。
- 数据表不保存完整来源、查询字符串、IP、浏览器原始标识或邮件内容。托管商的访问日志是独立系统。超过 90 天的数据在下次读写时清理，启用 Cron 后还会每小时清理。
- 匿名写入按会话和全站限流并校验事件。公开网站的客户端事件可能被伪造或拦截。适合小型作品集观察趋势。统计页分页加载时间范围内的明细并在浏览器中汇总，大流量时建议改用服务端聚合。

## 本地调试

在 backend 目录下使用 Node.js 24 运行 `npm install`、`npm test`、`npm start`。打开 http://127.0.0.1:8010/ 和 http://127.0.0.1:8010/tongji/ 。本机服务使用独立 PGlite 数据库，位于用户的 ZYF-Site/preview-db 目录，Windows 下该目录位于 LOCALAPPDATA。仅回环地址允许访问。此模式免输密钥，禁止公网代理这个调试服务。普通静态预览如需测试无云端模式，请使用其他端口，例如 8020。
