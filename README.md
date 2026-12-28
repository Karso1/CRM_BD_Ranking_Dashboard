# UPay CLM｜用户生命周期运营平台

[English](README.en.md) · [正式站](https://upaydashboard.com/) · [测试站](https://staging.upaydashboard.com/) · [日常操作手册](tools/daily-operations/00-先看这里.md)

这套系统帮助运营团队回答三个问题：业绩由谁贡献，哪些用户需要跟进，数据能否追溯到原始记录。UP Business（UPB）和 UPay Wallet（UPW）分别计算业绩。用户生命周期目前仅覆盖 UPW。所有金额用于运营分析，财务结算以财务记录为准。

<a name="learn"></a>

## 项目学习地图

[下载交互知识树](docs/learn/map.html) · 在 GitHub 文件页点击 **Download raw file**，用浏览器打开保存的 HTML。可离线展开 8 个分支、搜索 40 个主题、中英切换。源码、测试和完整章节链接需要联网。

以仓库代码基线 [9234355](https://github.com/Karso1/CRM_BD_Ranking_Dashboard/tree/9234355) 为准。A3 与 B4 单独标记本机不同版本。练习使用合成数据，建议项尚未全部实现。

**从你最关心的问题开始**

- 这笔钱为什么算在这个 BD 名下？　[A5](docs/learn/a.zh.md#a5) → [C2](docs/learn/c.zh.md#c2) → [C3](docs/learn/c.zh.md#c3) → [C4](docs/learn/c.zh.md#c4) → [G4](docs/learn/g.zh.md#g4)
- 密码正确为什么不能直接进首页？　[E1](docs/learn/e.zh.md#e1) → [E2](docs/learn/e.zh.md#e2) → [E3](docs/learn/e.zh.md#e3) → [E4](docs/learn/e.zh.md#e4) → [E5](docs/learn/e.zh.md#e5) → [F1](docs/learn/f.zh.md#f1)
- 注册后一直没有首刷，该怎么跟进？　[D1](docs/learn/d.zh.md#d1) → [D3](docs/learn/d.zh.md#d3) → [D4](docs/learn/d.zh.md#d4) → [D5](docs/learn/d.zh.md#d5) → [H5](docs/learn/h.zh.md#h5)
- 为什么网站还显示昨天的数据？　[G2](docs/learn/g.zh.md#g2) → [G3](docs/learn/g.zh.md#g3) → [H1](docs/learn/h.zh.md#h1) → [H2](docs/learn/h.zh.md#h2) → [H4](docs/learn/h.zh.md#h4)

点击主枝打开完整章节，点击叶子直达小节。每个小节都给出源码位置、判断依据、风险和练习。

**UPay**

`├──` **[A · 从后台到原始文件](docs/learn/a.zh.md)**<br>
`│  ├──` [A1 · 后台查询怎样变成文件](docs/learn/a.zh.md#a1)<br>
`│  ├──` [A2 · 如何辨认自己的导出任务](docs/learn/a.zh.md#a2)<br>
`│  ├──` [A3 · 分段下载与版本差异](docs/learn/a.zh.md#a3)<br>
`│  ├──` [A4 · UPW 扩展和本机导入](docs/learn/a.zh.md#a4)<br>
`│  └──` [A5 · 关系底表为何停在旧日期](docs/learn/a.zh.md#a5)

`├──` **[B · UPB 的 Python 计算](docs/learn/b.zh.md)**<br>
`│  ├──` [B1 · 从 Excel 到 DataFrame](docs/learn/b.zh.md#b1)<br>
`│  ├──` [B2 · 开卡为何先去重再筛成功](docs/learn/b.zh.md#b2)<br>
`│  ├──` [B3 · 充值、共享与重复计费](docs/learn/b.zh.md#b3)<br>
`│  ├──` [B4 · 消费、退款、汇率和光子易](docs/learn/b.zh.md#b4)<br>
`│  └──` [B5 · 如何把三张表汇总成日报](docs/learn/b.zh.md#b5)

`├──` **[C · UPW 业绩和数据质量](docs/learn/c.zh.md)**<br>
`│  ├──` [C1 · 为什么 ID 要按文本读](docs/learn/c.zh.md#c1)<br>
`│  ├──` [C2 · 两次关联怎样决定 BD](docs/learn/c.zh.md#c2)<br>
`│  ├──` [C3 · 为什么榜单自营与画像待核对能同时成立](docs/learn/c.zh.md#c3)<br>
`│  ├──` [C4 · 一笔退款如何改变两个看板](docs/learn/c.zh.md#c4)<br>
`│  └──` [C5 · 解析缓存究竟存什么](docs/learn/c.zh.md#c5)

`├──` **[D · 生命周期、画像和运营判断](docs/learn/d.zh.md)**<br>
`│  ├──` [D1 · SQLite 能回答哪些问题](docs/learn/d.zh.md#d1)<br>
`│  ├──` [D2 · 60 天如何生成 1,830 个区间](docs/learn/d.zh.md#d2)<br>
`│  ├──` [D3 · 首刷率、D7 与观察成熟度](docs/learn/d.zh.md#d3)<br>
`│  ├──` [D4 · 从标签到跟进假设](docs/learn/d.zh.md#d4)<br>
`│  └──` [D5 · 如何打开真实画像又不上传 UID](docs/learn/d.zh.md#d5)

`├──` **[E · 从密码到登录成功](docs/learn/e.zh.md)**<br>
`│  ├──` [E1 · 请求到达服务器后发生了什么](docs/learn/e.zh.md#e1)<br>
`│  ├──` [E2 · 密码如何比对](docs/learn/e.zh.md#e2)<br>
`│  ├──` [E3 · 密码正确为什么还进不去](docs/learn/e.zh.md#e3)<br>
`│  ├──` [E4 · 扫码绑定与每 30 秒的动态码](docs/learn/e.zh.md#e4)<br>
`│  └──` [E5 · 会话、Cookie 和撤销](docs/learn/e.zh.md#e5)

`├──` **[F · 权限、日志和客户接入](docs/learn/f.zh.md)**<br>
`│  ├──` [F1 · 角色、平台和数据范围如何组合](docs/learn/f.zh.md#f1)<br>
`│  ├──` [F2 · 生命周期权限为何要单独开](docs/learn/f.zh.md#f2)<br>
`│  ├──` [F3 · 登录 IP 保存在哪里](docs/learn/f.zh.md#f3)<br>
`│  ├──` [F4 · 重置团队账号与恢复主账号](docs/learn/f.zh.md#f4)<br>
`│  └──` [F5 · 一份 Lark Excel 如何变为客户详情](docs/learn/f.zh.md#f5)

`├──` **[G · 从请求到可视化](docs/learn/g.zh.md)**<br>
`│  ├──` [G1 · 打开网站为什么先看到外壳](docs/learn/g.zh.md#g1)<br>
`│  ├──` [G2 · 缓存、重试与旧请求覆盖](docs/learn/g.zh.md#g2)<br>
`│  ├──` [G3 · 跨月目标和默认月份](docs/learn/g.zh.md#g3)<br>
`│  ├──` [G4 · 柱状图、累计面积图与贡献环图](docs/learn/g.zh.md#g4)<br>
`│  └──` [G5 · 排名、代理活跃和导出](docs/learn/g.zh.md#g5)

`└──` **[H · 发布、排错与下一阶段](docs/learn/h.zh.md)**<br>
`   ├──` [H1 · 一次业绩发布的证据链](docs/learn/h.zh.md#h1)<br>
`   ├──` [H2 · Sheets、Apps Script 和 KV 各做什么](docs/learn/h.zh.md#h2)<br>
`   ├──` [H3 · 生命周期发布与回滚](docs/learn/h.zh.md#h3)<br>
`   ├──` [H4 · 超时、报错与重新核验](docs/learn/h.zh.md#h4)<br>
`   └──` [H5 · 如何把看板发展成 CRM](docs/learn/h.zh.md#h5)

---

## 按任务找入口

| 要做的事 | 入口 | 先核对什么 |
| --- | --- | --- |
| 查看业绩、目标和贡献 | 选择平台 → 看板概览 / 代理排名 | 平台、数据截止日、BD 范围及是否包含自营 |
| 查一个 UID 或某个代理 | UPay Wallet → 用户生命周期 → 用户 360° | 先读取当前批次本机画像，默认明细为示例 |
| 找出值得跟进的人群 | 用户生命周期 → 留存与预警 / 用户分群 | 覆盖期、观察窗口和名单批次 |
| 核对客户接入进度 | API 客户更新 | 申请编号、当前节点、提交日期及负责人 |
| 管理访问权限 | 账号管理 → 编辑账号 | 平台、数据范围、附加权限分别设置 |

## 用户 360° 与 BD 归属

1. 打开 **UPay Wallet → 用户生命周期 → 用户 360°**。顶部显示当前批次的真实人数与匹配数。默认列出的 DEMO 用户、代理和消费均为模拟数据。
2. 在受控电脑上点击 **读取本机画像**，选择 `tools/upw-download/.local/UPW用户分群/UPW-360-YYYY-MM-DD.json`。日期应与页面一致。分群页使用另一个文件 `UPW-YYYY-MM-DD.json`。
3. 输入完整 UID、搜索代理名，或选择 BD 和分群。点击用户查看注册天数、代理、归属依据、卡片状态、已采集的申请和逐日消费。近 7 天、前 7 天、近 30 天和近 60 天均以快照截止日为基准。
4. 用完点击 **清除本机视图** 或离开画像页。浏览器在内存中校验 SHA-256、日期和人数，文件不上传。同一天重新生成也可能改变摘要，页面拒绝错批次文件时应取回匹配版本。

画像按 UID 合并代理关系底表和增量、已采集注册、卡片、申请及消费记录。总人数表示这批来源的用户并集，不能直接当作期间新增注册数。卡片快照按已激活、未激活、已注销取最高优先状态。未核验卡片、申请日期缺失、观察期未满均需与真实零值区分。

| 归属依据 | 计算规则 | 核查方法 |
| --- | --- | --- |
| 上一级 UID | 直接上级命中配置时优先 | 查关系表上一级 UID 和配置表对应行 |
| 总代 UID | 没有直接匹配时再查总代 | 检查总代 UID 及代理商 |
| 归属例外 | 命中已有看板例外时调整 BD，保留代理 | 查共享计算函数和原始关系 |
| 未命中配置 | 有关系记录，配置中没有对应键 | 补查代理配置 |
| 缺少关系 | 其他来源出现该 UID，关系底表及增量中未找到有效记录 | 核对关系导出覆盖和增量 |

已命中配置但商务不在公开 BD 名单内，按看板规则归入 UPay。后两种情况在画像中保留为 **待核对**。归属反映该批次的现行配置，无法还原每笔交易发生时的历史负责人。匹配计数包含自营，不能当作独立 BD 获客数。

## 消费变化分析与跟进

在 **UPay Wallet → 用户生命周期 → 消费变化** 选择最近 7、14 或 30 天。对比截至已发布交易日期的区间与其紧邻的前一段等长区间。金额单位为 USDT，沿用生命周期消费口径。

顶部展示实际汇总。读取同批次 `UPW-360-YYYY-MM-DD.json` 后，按两期均有消费、仅上期消费、仅本期消费下钻。列表按消费变化从低到高排列，可按 UID、BD 和是否下降筛选。点击 UID 查看前期、本期、差额和代理关系，再保存待核查、已跟进或已完成记录。无匹配归属显示待核对。前期金额为零时省略百分比。

画像文件通过摘要校验后只在浏览器内读取。跟进记录按 UID 保存在当前浏览器，模拟与真实记录独立。测试站和正式站分别保存记录。更换浏览器、设备或清除站点数据会影响读取，使用共享设备时应避免记录敏感信息。计算利用已有逐日画像，无需另行发布真实明细。 [消费变化组件](components/wallet-spend-change.tsx) · [计算与批次校验](lib/wallet-profile-batch.ts)

## 指标口径

| 模块 | 统计规则 |
| --- | --- |
| UPB · UTC+0 | 充值模式采用成功充值，按创建时间归日。共享模式采用渠道净消费。成功且开卡费大于零的开卡按成功时间归日，缺失时回退申请时间。手动开卡快照补充卡 ID 映射。 |
| UPW 业绩 · UTC+8 | 根据已完成交易的用户卡流水计算消费加 ATM 取现减退款。按注册日去重用户，按创建日去重成功用户卡 ID。 |
| UPW 生命周期 · UTC+8 | 仅取消费类型，按用户卡流水计算 USDT 支出。日活消费人数按 UID 去重，跨日区间再次去重。与业绩净消费存在口径差异。 |
| 活跃与预警 | 在连续 60 天内选择含首尾的日期区间，与紧邻的上一个等长区间比较。前期覆盖不足时不展示比较。 |
| 新客与留存 | 按完整注册日分组，观察注册后 24、72、168 小时的申请、申请成功及首刷。成功时间由状态和更新时间估算。D1、D7、D14、D30 检查对应自然日是否消费。 |

五类分群可以重叠，人数不能直接相加。高频中断指前 7 天至少 3 笔、近 7 天无消费。频次下降要求前期至少 3 笔，近期仍消费且笔数至少减半。金额下降要求上期金额为正，近期仍消费且金额至少减半。高消费取近 30 天消费金额前 10%，向上取整并含末位并列。沉睡回流要求近 7 天恢复消费，两次消费之间至少有 30 个完整空白日，且两次都能在 60 天内观察到。

## 数据如何流转

```mermaid
flowchart TD
  A[业务后台导出] --> B[本机校验与归档]
  B --> C[Python 业绩计算]
  R[关系配置和目标] --> C
  C --> D[测试 Sheets 与 Apps Script]
  D --> E[读回验收后发布同批正式汇总]
  E --> F[按环境隔离的 KV]
  B --> G[UPW 本地 SQLite 与已核验交易]
  R --> H[生命周期计算]
  G --> H
  H --> I[汇总和模拟名单]
  I --> F
  H --> J[本机私有画像与分群文件]
  K[Lark 导出表] --> L[本机客户更新与读回]
  L --> F
  F --> M[Worker 鉴权与 React 看板]
  J --> N[浏览器本地读取]
  M --> N
```

| 技术与实现入口 | 负责的工作 |
| --- | --- |
| [UPB 自动化](tools/upb-download/README.md) · [UPW 扩展与导入](tools/upw-download/README.md) | Playwright 和已登录 Chrome 扩展采集。核对筛选、日期、清单、条数和重复订单。 |
| [UPB 计算](tools/upb-daily-pipeline/README_CN.md) · [UPW 计算](tools/upw-daily-pipeline/README_CN.md) | pandas、openpyxl 解析文件并映射卡片和 UID。快速模式按内容摘要复用解析结果，仍重算历史汇总。后台历史修正需先重新导出。 |
| [生命周期](tools/upw-download/staging_crm.py) · [分群](tools/upw-download/segments.py) · [画像](tools/upw-download/user_profiles.py) | SQLite 保存注册、申请和覆盖信息。按日累积消费并检查跨日重复。画像和业绩共享 [归属计算](tools/upw-daily-pipeline/backfill_wallet_history.py)。 |
| [服务端](worker.ts) · [看板](app/page.tsx) · [画像组件](components/wallet-profiles.tsx) | Cloudflare Workers 控制访问，KV 提供快照。React、TypeScript 和 vinext 按需加载功能，浏览器筛选本机名单。 |
| [账号](lib/security-http.ts) · [范围](lib/bd-scope.ts) | Durable Objects 管理账号和会话。服务端按权限裁剪业绩数据，登录与敏感操作使用会话校验、TOTP、限速和审计。 |

## 日常更新与验收

- **业绩**：桌面打开 `UPay每日数据操作台/00-打开操作中心.command`。UPB 先选 1 下载，再选 3 更新测试。UPW 用扩展导出后选 2 导入和更新测试，已导入可选 11。检查截止日、日金额、卡数、目标、代理归属。验收后 UPW 选 4、UPB 选 5 发布对应结果。上传超时先选 7 或 8 重新核验，避免重复写入。
- **生命周期**：执行 [03-UPW-导入CRM批次.command](tools/upw-download/03-UPW-导入CRM批次.command)。要求有本机 CRM 库、连续 60 天已导入交易与对应清单。检查命令最终结果及数据覆盖。运行完成只生成本地文件，刷新网站不会启动计算。
- **生命周期发布**：仅将通过核对的 `staging-segments.json` 模拟名单和 `staging-crm.json` 汇总分别写入测试 KV 的 `crm:wallet:staging:segments:v1` 和 `crm:wallet:staging:v1`。核对模拟标识、批次摘要、人数和逐日金额。正式发布先备份，再复用测试读回内容，仅将环境标记及目标键中的 staging 改为 production。读回两份并逐项比较，检查未登录请求被拒绝。
- **API 客户**：在桌面 `07-API客户更新` 放入 Lark Excel，按申请编号合并，备份并读回。测试与正式分别操作。提交时长不代表当前节点等待时长。[更新说明](tools/api-client-update/README.md)

## 权限与数据保护

平台权限控制 UPB、UPW 或两者。业绩范围分为绑定 BD、全部 BD 排除自营、全部含自营。查看 API 客户、管理 BD 账号、导出和查看生命周期分别授权。主账号可按账号查看登录时间、结果及有记录的 IP。

**生命周期授权覆盖全部 UPW 用户汇总，与业绩的 BD 范围独立。** 主账号默认可用，其他账号需要主账号明确授权并具备 UPW 平台访问权。真实画像文件本身含跨 BD 数据，须单独控制文件访问。请勿将 `.local/`、SQLite、真实 UID、原始表、恢复私钥、登录凭据或浏览器会话提交到 GitHub 或静态资源。

## 开发、发布与故障恢复

需要 Node.js 22.13 以上、Python 3 和各工具目录的 requirements.txt。克隆仓库后需另行配置私有数据目录、环境绑定及授权。建议使用独立 Python 虚拟环境。

```sh
npm ci
python3 -m pip install -r tools/upw-download/requirements.txt -r tools/upw-daily-pipeline/requirements.txt
python3 -m pip install -r tools/upb-download/requirements.txt -r tools/upb-daily-pipeline/requirements.txt
npm run check:pipeline
npx tsc --noEmit
npm run build:staging
```

网站发布使用 `npm run deploy:staging`。测试角色、日期、真实与模拟文件切换及错误批次后，经授权再使用 `npm run deploy:production`。发布后检查环境绑定、版本、登录保护和快照读回。Git 推送、Worker 部署、业绩发布、生命周期发布各自独立。回退代码时也要核对数据版本，必要时从备份成对恢复生命周期快照。

下一步优先核查未匹配代理、补齐申请历史，再评估留存与活动效果。当前画像不包含完整的充提、理财、登录及触达历史。[生命周期路线图](docs/UPW_CRM_ROADMAP_CN.md)

## 实施手册与历史经验

### 新电脑如何恢复工作环境

1. 源码提供程序和合成测试。另行恢复受控原始数据、代理关系与目标、环境私密配置、浏览器扩展和桌面入口。不要将本机数据目录设为静态资源。账号状态由各环境的 Durable Objects 管理。仓库中的数据库脚手架无法代替线上账号状态或本机 CRM 库。
2. 桌面 `02-原始数据` 保存两平台实际文件。UPW 按交易月份、卡片、关系和配置分类。`06-账号管理` 放主账号恢复入口。先在隔离环境确认路径、权限和备份，再接入正式资源。[目录迁移](docs/RAW_DATA_MIGRATION_2026-11-11_CN.md) · [UPW 分类](docs/UPW_DATA_LAYOUT_CN.md) · [操作中心](tools/operations-console/README.md)
3. 操作中心 6 查看本机上次验收状态，9 / 10 打开测试或正式站，11 处理已导入 UPW，12 / 13 分别完整重算 UPB / UPW 到测试。修改日期、金额、状态或汇率规则后，重新导出受影响期间，比较同一输入下完整与快速结果，再验收。

### 排查金额、权限与速度

| 现象 | 源码中的判断 | 先做什么 |
| --- | --- | --- |
| StraitsX 金额变化 | 新表取交易原始金额，旧表取交易金额。旧表的原始交易金额可能是商户币种 | 核对原表列名与币种，再核对汇率和收支方向 |
| 缓存突然大量未命中 | 解析代码、依赖或内容摘要改变可导致失效。损坏时回退源文件 | 先看命中、重新解析、修复数，再分开计时下载、解析、汇总、上传 |
| 绑定 BD 保存失败 | 下拉从本环境看板取得名单，服务端再次校验 | 先确认该环境已发布新 BD。禁止用自营名作为单一 BD |
| 安全页再次打开很快 | [安全面板](components/security-panel.tsx) 短期复用，重新进入时超过 30 秒或手动刷新会重读。隐藏时清除密码、验证码，临时秘密页卸载 | 核对当前会话，不能把页面缓存当作长期授权 |
| 客户申请少了一条 | [客户校验](lib/api-clients.ts) 检查必填字段和重复编号，校验上限为 5,000 条。网页请求体限制与本机导入路径应分别检查 | 用编号追踪源表、转换、备份、目标环境读回和当前 BD 过滤 |

旧版记录的一次本机实验中，UPB 完整建缓存 534.48 秒、全命中 144.18 秒，9 个输出一致。UPW 对应为 16.27 秒与 8.02 秒，7 个输出一致。仅供理解缓存收益，不包含云端传输，也不代表当前性能承诺。[UPB 实验](docs/UPB_CALCULATION_MODES_CN.md) · [UPW 实验](docs/UPW_CALCULATION_MODES_CN.md)

### 维护清单

- **开发**　修改 Worker 绑定后运行 `node scripts/generate-worker-types.mjs` 并复查类型。构建时核对 `NEXT_PUBLIC_DEPLOYMENT_ENV` 和 [Vite 配置](vite.config.ts)。测试 Worker 为 `upay-bd-ranking-staging`，正式为 `upay-bd-ranking`。分开管理 Sheets、同步连接、KV、账号、恢复公钥和迁移。切勿复制历史测试重置迁移到生产。
- **测试**　若 Node 26 隔离子进程发生原生崩溃，先换项目兼容版本复跑完整套件。诊断可单独执行 `node --test --test-isolation=none tests/*.test.mjs tests/*.test.cjs`，另跑 Python 和 Apps Script 检查。崩溃或跳过都不能记为通过。合成测试无法验证真实后台当日是否完整导出。
- **账号**　新增账号要求近期身份复核。团队重置通过确认操作，仍检查管理权限并写入审计。管理员必须绑定验证器。设备恢复依赖单独保存的 Ed25519 私钥，丢失或泄露应立即启动密钥处置流程。[安全操作记录](docs/STAGING_ACCOUNT_SECURITY_CN.md)
- **规划**　先增加自动回归、数据延迟告警与恢复演练，再做口径版本、稳定代理 ID、审批事件和跟进效果。对外提供多组织服务前需单独设计租户隔离、附件权限、数据保留与计费。[早期路线图](docs/PROJECT_ROADMAP_2026-10-29_CN.md) · [历史发布](docs/PRODUCTION_RELEASE_2026-11-26_CN.md) · [旧版完整 README](https://github.com/Karso1/CRM_BD_Ranking_Dashboard/blob/8dd0058/README.md)

[返回知识树](#learn)
