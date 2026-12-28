# UPay 运营看板与用户生命周期

[English](README.en.md) · [正式站](https://upaydashboard.com/) · [测试站](https://staging.upaydashboard.com/) · [日常操作手册](tools/daily-operations/00-先看这里.md)

这套系统帮助运营团队回答三个问题：业绩由谁贡献，哪些用户需要跟进，数据能否追溯到原始记录。UP Business（UPB）和 UPay Wallet（UPW）分别计算业绩。用户生命周期目前仅覆盖 UPW。所有金额用于运营分析，财务结算以财务记录为准。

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
