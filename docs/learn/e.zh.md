# E · 从密码到登录成功

[返回知识树](../../README.md#learn) · [English](e.en.md)

**主程序** [lib/security-account.ts](../../lib/security-account.ts) · **相关测试** [tests/security-account.test.mjs](../../tests/security-account.test.mjs)

- [E1 · 请求到达服务器后发生了什么](#e1)
- [E2 · 密码如何比对](#e2)
- [E3 · 密码正确为什么还进不去](#e3)
- [E4 · 扫码绑定与每 30 秒的动态码](#e4)
- [E5 · 会话、Cookie 和撤销](#e5)

<a name="e1"></a>

## E1 · 请求到达服务器后发生了什么

[lib/security-http.ts](../../lib/security-http.ts) · 搜索 `securityAccess` · [English](e.en.md#e1)

Worker 在业务处理前调用 securityAccess。登录表单经同源检查、内容类型和长度校验，再进入限流、用户名规范化和账号查询。账号对象返回登录阶段，HTTP 层负责重定向和 Cookie。

**风险与边界**　浏览器 Network 面板只能展示浏览器发送和收到的内容。它无法证明服务端有没有保存原文。

**验证与改进**　用合成账号跟读一次请求，区分 HTTP 状态和登录阶段。排查日志时只记录结果与必要元数据，避免记录请求体。

<a name="e2"></a>

## E2 · 密码如何比对

[lib/security-crypto.ts](../../lib/security-crypto.ts) · 搜索 `passwordMatches` · [English](e.en.md#e2)

passwordHash 为每次设置生成 16 字节随机盐，用 scrypt 派生 32 字节结果，保存版本、盐、摘要。登录取原盐重算，再比较固定长度的摘要。账号对象存储这一校验值。旧账号首次迁移还依赖环境中的初始化凭据。

**风险与边界**　不能从账号摘要直接读出密码。初始化配置、临时密码展示页和表单处理仍接触敏感内容，必须分别保护。

**验证与改进**　在测试中给同一合成密码创建两份记录，检查保存值不同且各自能验证。后续清点仍依赖初始化凭据的账号并制定退出计划。

<a name="e3"></a>

## E3 · 密码正确为什么还进不去

[lib/security-account.ts](../../lib/security-account.ts) · 搜索 `afterPassword` · [English](e.en.md#e3)

已有验证器进入 challenge。尚未绑定且角色要求双重验证则进入 enroll。其他需要改密的进入 change，所有条件通过才进入 full。验证器通过后仍检查 mustChange。完整会话才更新 lastLoginAt。

**风险与边界**　把 password-accepted 审计事件当成成功登录会高估成功率。重定向也可能跳到下一道验证。

**验证与改进**　画出新管理员、已绑定管理员、临时密码 BD 三条路径。断言每个中间阶段都不能直接读业务数据。

<a name="e4"></a>

## E4 · 扫码绑定与每 30 秒的动态码

[lib/security-crypto.ts](../../lib/security-crypto.ts) · 搜索 `totpCounter` · [English](e.en.md#e4)

绑定时生成 20 字节随机种子，待确认状态绑定当前会话并限时十分钟。验证器与服务端用相同种子和时间步生成六位 TOTP。服务端接受相邻一步的时钟偏差，并要求命中的计数器大于 lastCounter。种子以 AES-256-GCM 保存，认证附加数据包含账号名。

**风险与边界**　种子需要用于后续验证，因此必须能由受控服务解密。二维码也包含绑定信息。刚用过的同一时间步再次提交会被拒绝。

**验证与改进**　在固定时钟的合成测试中检查首次成功、重复拒绝和过期绑定。后续可评估 Passkey，保留受控恢复路径。

<a name="e5"></a>

## E5 · 会话、Cookie 和撤销

[lib/security-account.ts](../../lib/security-account.ts) · 搜索 `issue` · [English](e.en.md#e5)

登录阶段变更时签发随机令牌，服务端记录摘要、阶段和过期时间。中间阶段 15 分钟，管理员完整会话 8 小时，BD 完整会话 7 天。Cookie 使用 Secure、HttpOnly 和 SameSite=Strict。受保护表单还校验会话关联的 CSRF 值。

**风险与边界**　浏览器还显示旧内容不等于下次请求仍获授权。清除 Cookie 也无法代替服务端撤销其他设备。

**验证与改进**　权限修改后用先前会话重新请求，预期失败。给多设备退出和账号停用保留回归测试。

## 读图 · 哪一步才算成功

图中每个方框都是服务端状态。失败、过期或被撤销的会话不能继续。先读 login，再看 verify、confirmMfa 和 changePassword。

```mermaid
flowchart TD
  P[Password accepted] --> A{Factor enrolled?}
  A -->|Yes| B[challenge]
  A -->|No| C{Factor required?}
  C -->|Yes| D[enroll]
  C -->|No| F{Must change password?}
  B -->|Verified| F
  D -->|Confirmed| F
  F -->|Yes| G[change]
  G -->|Changed| H[full]
  F -->|No| H
```

---

[返回知识树](../../README.md#learn) · [D · 生命周期、画像和运营判断](d.zh.md) · [F · 权限、日志和客户接入](f.zh.md)
